import { NextResponse } from "next/server";
import { HeadObjectCommand, PutObjectCommand, S3ServiceException } from "@aws-sdk/client-s3";
import { bucket, denyWithoutKey, invalid, noBucket, readJson, s3Client } from "@/lib/jobs-server";
import {
  TALK_ID,
  buildManifest,
  checkStoredObject,
  referencedKeys,
  validateManifest,
  type Brand,
  type FieldError,
  type SubmitInput,
} from "@/lib/manifest";
import agentcore from "@/data/charla-agentcore.json";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ talkId: string }> };

const status = (e: unknown) => (e instanceof S3ServiceException ? e.$metadata.httpStatusCode : undefined);

// POST /api/jobs/<talkId>/submit  (header x-upload-key)
// Body: SubmitInput (lib/manifest.ts). Arma el manifiesto (contrato 2), revisa que cada archivo subido exista
// (HeadObject) y lo escribe en jobs/<talkId>/manifest.json. Escribirlo inicia el pipeline, por eso:
// - todo se valida antes con validateManifest (errores por campo);
// - la escritura es condicional (If-None-Match: *): un segundo envío no vuelve a disparar el pipeline.
export async function POST(req: Request, { params }: Props) {
  const denied = denyWithoutKey(req);
  if (denied) return denied;
  const Bucket = bucket();
  if (!Bucket) return noBucket();

  const { talkId } = await params;
  if (!TALK_ID.test(talkId)) return invalid([{ field: "talkId", message: "identificador inválido" }]);

  const input = (await readJson(req)) as SubmitInput | null;
  if (!input || typeof input !== "object") return invalid([{ field: "body", message: "el cuerpo tiene que ser JSON" }]);

  const manifest = buildManifest(talkId, input, agentcore.brand as Brand);
  const errors = validateManifest(manifest);
  if (errors.length) return invalid(errors);

  const s3 = s3Client();
  const missing: FieldError[] = [];
  await Promise.all(
    referencedKeys(manifest).map(async ({ field, key, kind }) => {
      try {
        const head = await s3.send(new HeadObjectCommand({ Bucket, Key: key }));
        const bad = checkStoredObject(kind, head.ContentLength, field);
        if (bad) missing.push(bad);
      } catch (e) {
        if (status(e) === 404 || status(e) === 403) missing.push({ field, message: `no se encontró ${key}: la subida no terminó` });
        else throw e;
      }
    }),
  );
  if (missing.length) return invalid(missing, 409);

  const manifestKey = `jobs/${talkId}/manifest.json`;
  try {
    await s3.send(
      new PutObjectCommand({
        Bucket,
        Key: manifestKey,
        Body: JSON.stringify(manifest, null, 2),
        ContentType: "application/json",
        IfNoneMatch: "*",
      }),
    );
  } catch (e) {
    if (status(e) === 412 || status(e) === 409)
      return invalid([{ field: "talkId", message: "esta charla ya se envió; mira su estado" }], 409);
    throw e;
  }
  return NextResponse.json({ talkId, manifestKey, statusUrl: `/estado/${talkId}` }, { status: 201 });
}
