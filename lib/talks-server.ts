// Lee del bucket las charlas que procesó el pipeline (talks/<talkId>.json, contrato 4) para /t/<slug>.
// Sin bucket (local, o backend pausado) o sin archivo: null, y la página responde 404.
import { GetObjectCommand, S3ServiceException } from "@aws-sdk/client-s3";
import { bucket, s3Client } from "@/lib/jobs-server";
import { TALK_ID } from "@/lib/manifest";
import { asTalk } from "@/lib/talk-shape";
import type { Talk } from "@/lib/demo";

export async function getTalkFromS3(slug: string): Promise<Talk | null> {
  if (!TALK_ID.test(slug)) return null;
  const Bucket = bucket();
  if (!Bucket) return null;
  try {
    const obj = await s3Client().send(new GetObjectCommand({ Bucket, Key: `talks/${slug}.json` }));
    const raw = JSON.parse((await obj.Body?.transformToString()) ?? "null");
    return asTalk(raw, slug);
  } catch (e) {
    const code = e instanceof S3ServiceException ? e.$metadata.httpStatusCode : undefined;
    // 403 también: sin s3:ListBucket, S3 responde 403 a una clave que no existe.
    if (code === 404 || code === 403 || e instanceof SyntaxError) return null;
    // Cualquier otra falla (credenciales, red): 404 en vez de 500, y queda en los logs.
    console.error("talks-server: no se pudo leer la charla", e);
    return null;
  }
}
