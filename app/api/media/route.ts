import { NextResponse } from "next/server";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { isRenderKey } from "@/lib/media";

export const dynamic = "force-dynamic";

// El link firmado vale 15 minutos: alcanza para ver o descargar un clip.
const EXPIRES_IN = 15 * 60;

let s3: S3Client | undefined;

// GET /api/media?key=renders/<talkId>/<clipId>.mp4 -> 302 al MP4 con un link firmado.
// Con &download=1 el link pide a S3 que lo entregue como descarga (el atributo download no sirve entre dominios).
// BUCKET_NAME y BUCKET_REGION los pone la integración S3 de Amplify (`integration connect s3`).
export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get("key");
  if (!isRenderKey(key)) {
    return NextResponse.json({ error: "clave inválida: solo renders/<talkId>/<clipId>.mp4" }, { status: 400 });
  }
  const bucket = process.env.BUCKET_NAME;
  if (!bucket) return NextResponse.json({ error: "sin bucket configurado" }, { status: 404 });

  s3 ??= new S3Client({ region: process.env.BUCKET_REGION ?? "us-east-1" });
  const download = new URL(req.url).searchParams.get("download") === "1";
  const filename = key.split("/").slice(1).join("-"); // <talkId>-<clipId>.mp4
  const command = new GetObjectCommand({
    Bucket: bucket,
    Key: key,
    ...(download ? { ResponseContentDisposition: `attachment; filename="${filename}"` } : {}),
  });
  const url = await getSignedUrl(s3, command, { expiresIn: EXPIRES_IN });
  const res = NextResponse.redirect(url, 302);
  res.headers.set("Cache-Control", "private, max-age=300");
  return res;
}
