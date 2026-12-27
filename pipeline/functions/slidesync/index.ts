// Lambda del paso "SlideSync" de la state machine.
// Lee el manifiesto y la transcripción de S3, pide la propuesta a Bedrock (Converse),
// la valida y escribe talks/<talkId>.json, que es lo que lee la web.

import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { withSlideImages } from "../../src/slide-images.ts";
import { buildTalk, TALK_ID, type Manifest, type ModelReply } from "../../src/talk-builder.ts";

const REGION = "us-east-1";
const MODEL_ID = process.env.MODEL_ID ?? "us.amazon.nova-2-lite-v1:0";
const s3 = new S3Client({ region: REGION });
const bedrock = new BedrockRuntimeClient({ region: REGION, maxAttempts: 8, retryMode: "adaptive" });

interface Event {
  bucket: string;
  manifestKey: string; // jobs/<talkId>/manifest.json
  transcriptKey: string; // transcripts/<talkId>/transcribe.json
  slideImages?: Record<string, string>; // slideId -> imagen sacada del PDF
}

async function getJson<T>(bucket: string, key: string): Promise<T> {
  const r = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  return JSON.parse(await r.Body!.transformToString()) as T;
}

async function putJson(bucket: string, key: string, body: unknown) {
  await s3.send(
    new PutObjectCommand({ Bucket: bucket, Key: key, Body: JSON.stringify(body), ContentType: "application/json" }),
  );
}

async function propose(prompt: string): Promise<ModelReply> {
  const t0 = Date.now();
  const res = await bedrock.send(
    new ConverseCommand({
      modelId: MODEL_ID,
      messages: [{ role: "user", content: [{ text: prompt }] }],
      // Margen amplio: los modelos que razonan gastan tokens antes del texto.
      inferenceConfig: { maxTokens: 8000, temperature: 0 },
    }),
  );
  // Solo los bloques de texto: los de razonamiento no van en content[0] de la respuesta.
  const text = (res.output?.message?.content ?? []).map((b) => ("text" in b && b.text ? b.text : "")).join("");
  return {
    text,
    latencyMs: Date.now() - t0,
    inputTokens: res.usage?.inputTokens ?? 0,
    outputTokens: res.usage?.outputTokens ?? 0,
  };
}

export const handler = async (event: Event) => {
  const { bucket, manifestKey, transcriptKey } = event;
  if (!manifestKey.startsWith("jobs/") || !transcriptKey.startsWith("transcripts/"))
    throw new Error("claves fuera de jobs/ o transcripts/");

  const manifest = await getJson<Manifest>(bucket, manifestKey);
  if (!TALK_ID.test(manifest.talkId) || manifestKey !== `jobs/${manifest.talkId}/manifest.json`)
    throw new Error("el talkId no coincide con la carpeta del manifiesto");

  const transcript = await getJson<{ results: { items: never[] } }>(bucket, transcriptKey);
  const talk = await buildTalk(withSlideImages(manifest, event.slideImages), transcript.results.items, propose, MODEL_ID);

  const talkKey = `talks/${manifest.talkId}.json`;
  await putJson(bucket, talkKey, talk);
  // El estado DONE lo escribe la state machine al final: después viene el render de los clips.

  const s = talk.meta.slidesync;
  return {
    talkId: manifest.talkId,
    talkKey,
    words: talk.words.length,
    cues: talk.cues.length,
    clipIds: talk.clips.map((c) => c.id),
    source: s.source,
    validationErrors: s.validationErrors,
    model: s.model,
    latencyMs: s.latencyMs,
    inputTokens: s.inputTokens,
    outputTokens: s.outputTokens,
  };
};
