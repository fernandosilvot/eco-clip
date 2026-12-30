// Lambda del paso "CorregirTranscripcion" de la state machine.
// Lee el manifiesto y la salida de Transcribe, pide correcciones a Bedrock (Converse), las valida
// y escribe transcripts/<talkId>/corrected.json con la misma forma que transcribe.json.

import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { TALK_ID, type Manifest, type ModelReply } from "../../src/talk-builder.ts";
import { fixTranscript, type Transcript } from "../../src/transcript-fix.ts";
import { REGION, inferenceConfigFor, modelFor } from "../../../lib/models.ts";

const MODEL_ID = modelFor("cheap"); // BEDROCK_MODEL_ID lo pone la plantilla (TranscriptModelId)
const MAX_TOKENS = 4000; // por tramo: solo vuelven los reemplazos, no el texto entero
const SAVE_MARGIN_MS = 15_000; // lo que se reserva para guardar lo corregido si Bedrock tarda
const s3 = new S3Client({ region: REGION });
const bedrock = new BedrockRuntimeClient({ region: REGION, maxAttempts: 8, retryMode: "adaptive" });

interface Event {
  bucket: string;
  manifestKey: string; // jobs/<talkId>/manifest.json
  transcriptKey: string; // transcripts/<talkId>/transcribe.json
}

async function getJson<T>(bucket: string, key: string): Promise<T> {
  const r = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return JSON.parse(await r.Body!.transformToString()) as T;
}

export const handler = async (event: Event, context: { getRemainingTimeInMillis(): number }) => {
  const { bucket, manifestKey, transcriptKey } = event;
  const manifest = await getJson<Manifest>(bucket, manifestKey);
  const { talkId } = manifest;
  if (!TALK_ID.test(talkId) || manifestKey !== `jobs/${talkId}/manifest.json` || transcriptKey !== `transcripts/${talkId}/transcribe.json`)
    throw new Error("el talkId no coincide con la carpeta del manifiesto o de la transcripción");
  const transcript = await getJson<Transcript>(bucket, transcriptKey);

  // Un solo límite para todos los tramos: los que no lleguen quedan sin corregir y el resto se guarda.
  const abortSignal = AbortSignal.timeout(Math.max(context.getRemainingTimeInMillis() - SAVE_MARGIN_MS, 1));
  const propose = async (prompt: string): Promise<ModelReply> => {
    const t0 = Date.now();
    const res = await bedrock.send(
      new ConverseCommand({
        modelId: MODEL_ID,
        messages: [{ role: "user", content: [{ text: prompt }] }],
        inferenceConfig: inferenceConfigFor(MODEL_ID, MAX_TOKENS),
      }),
      { abortSignal },
    );
    if (res.stopReason === "max_tokens") throw new Error(`respuesta cortada por max_tokens (${res.usage?.outputTokens} tokens)`);
    return {
      // Solo los bloques de texto: los modelos que razonan no lo ponen en content[0].
      text: (res.output?.message?.content ?? []).map((b) => ("text" in b && b.text ? b.text : "")).join(""),
      latencyMs: Date.now() - t0,
      inputTokens: res.usage?.inputTokens ?? 0,
      outputTokens: res.usage?.outputTokens ?? 0,
    };
  };

  const fixed = await fixTranscript(manifest, transcript, propose, MODEL_ID);
  const correctedKey = `transcripts/${talkId}/corrected.json`;
  await s3.send(
    new PutObjectCommand({ Bucket: bucket, Key: correctedKey, Body: JSON.stringify(fixed), ContentType: "application/json" }),
  );

  // Solo el resumen: el detalle de cada cambio queda en el archivo.
  const { edits, rejected, errors, ...summary } = fixed.transcriptFix;
  const result = { transcriptKey: correctedKey, ...summary, applied: edits.length, rejected: rejected.length, errors: errors.length };
  console.log(JSON.stringify({ talkId, ...result, firstError: errors[0] }));
  return result;
};
