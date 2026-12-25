// Piezas de servidor compartidas por /api/jobs: cliente S3 y respuestas comunes.
// BUCKET_NAME y BUCKET_REGION los pone la integración S3 de Amplify (`integration connect s3`).
import { NextResponse } from "next/server";
import { S3Client } from "@aws-sdk/client-s3";
import { UPLOAD_KEY_HEADER, uploadAllowed } from "@/lib/upload-key";
import type { FieldError } from "@/lib/manifest";

let s3: S3Client | undefined;

export function bucket(): string | undefined {
  return process.env.BUCKET_NAME || undefined;
}

export function s3Client(): S3Client {
  // WHEN_REQUIRED: si no, el SDK mete en el link firmado el CRC32 de un cuerpo vacío y S3 rechaza el PUT del navegador.
  s3 ??= new S3Client({ region: process.env.BUCKET_REGION ?? "us-east-1", requestChecksumCalculation: "WHEN_REQUIRED" });
  return s3;
}

/** null si la clave sirve; si no, la respuesta 403. Sin secreto UPLOAD_KEY configurado, la carga queda apagada. */
export function denyWithoutKey(req: Request): NextResponse | null {
  if (uploadAllowed(req.headers.get(UPLOAD_KEY_HEADER), process.env.UPLOAD_KEY)) return null;
  const configured = Boolean(process.env.UPLOAD_KEY);
  return NextResponse.json(
    {
      error: configured ? "clave del equipo incorrecta" : "la carga está deshabilitada: falta el secreto UPLOAD_KEY",
      errors: [{ field: "key", message: configured ? "Clave del equipo incorrecta" : "La carga está deshabilitada en este entorno" }],
    },
    { status: 403 },
  );
}

export function noBucket(): NextResponse {
  return NextResponse.json(
    { error: "sin bucket configurado", errors: [{ field: "bucket", message: "Este entorno no tiene bucket de S3 conectado" }] },
    { status: 503 },
  );
}

export function invalid(errors: FieldError[], status = 400): NextResponse {
  return NextResponse.json({ error: errors.map((e) => `${e.field}: ${e.message}`).join("; "), errors }, { status });
}

export async function readJson(req: Request): Promise<unknown> {
  try {
    return await req.json();
  } catch {
    return null;
  }
}
