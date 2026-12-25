import { NextResponse } from "next/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { bucket, denyWithoutKey, invalid, noBucket, readJson, s3Client } from "@/lib/jobs-server";
import { newTalkId, planUploads, type FileSpec } from "@/lib/manifest";

export const dynamic = "force-dynamic";

// Los links firmados valen 15 minutos para empezar la subida (un PUT ya empezado puede terminar después).
const EXPIRES_IN = 15 * 60;

// POST /api/jobs  (header x-upload-key)
// Body: { title, files: [{ role: "media" | "slidesPdf" | "speaker-0..2", name, type, size }] }
// Respuesta: { talkId, expiresIn, uploads: [{ role, key, url, contentType }] }
// El navegador sube cada archivo directo a S3 con su link (PUT con ese Content-Type). Nada pasa por Next:
// Amplify corta las rutas a los 60 s. El manifiesto se escribe después con /api/jobs/<talkId>/submit.
export async function POST(req: Request) {
  const denied = denyWithoutKey(req);
  if (denied) return denied;
  const Bucket = bucket();
  if (!Bucket) return noBucket();

  const body = (await readJson(req)) as { title?: unknown; files?: unknown } | null;
  const title = typeof body?.title === "string" ? body.title.trim() : "";
  if (!title) return invalid([{ field: "title", message: "El título es obligatorio" }]);

  const talkId = newTalkId(title);
  const { uploads, errors } = planUploads(talkId, body?.files as FileSpec[]);
  if (errors.length) return invalid(errors);

  const s3 = s3Client();
  const signed = await Promise.all(
    uploads.map(async (u) => ({
      ...u,
      url: await getSignedUrl(s3, new PutObjectCommand({ Bucket, Key: u.key, ContentType: u.contentType }), {
        expiresIn: EXPIRES_IN,
        // Content-Type firmado: el navegador tiene que subir con el tipo que validamos (un PDF no entra como video).
        signableHeaders: new Set(["content-type"]),
      }),
    })),
  );
  return NextResponse.json({ talkId, expiresIn: EXPIRES_IN, uploads: signed }, { headers: { "Cache-Control": "no-store" } });
}
