// Clave del equipo para la pantalla de carga (/nueva y /api/jobs).
// Subir archivos y escribir el manifiesto inicia el pipeline (Transcribe + Bedrock), que paga la cuenta:
// solo se permite con la clave del secreto UPLOAD_KEY (`aws amplifygen3 var set UPLOAD_KEY --secret`).
// Mismo patrón que deepCheckAllowed (lib/health.ts). Sin imports de "@/": se prueba con `node --test`.

import { timingSafeEqual } from "node:crypto";

export const UPLOAD_KEY_HEADER = "x-upload-key";

/** true solo si hay secreto configurado y la clave del pedido coincide (comparación de tiempo constante). */
export function uploadAllowed(provided: string | null | undefined, secret: string | undefined): boolean {
  if (!secret || !provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(secret, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}
