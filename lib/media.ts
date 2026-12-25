// Dónde reproducir el MP4 de un clip.
// - `file`: URL pública (los clips de la demo en public/media). Se usa tal cual.
// - `fileKey`: clave del MP4 en nuestro bucket privado (la escribe el pipeline). El navegador no
//   puede leerla directo: pasa por /api/media, que responde con un link firmado de corta duración.
// Sin imports de "@/": se prueba con `node --test` directamente.

// Solo los renders del pipeline: renders/<talkId>/<clipId>.mp4. Nada de raw/ ni talks/.
const RENDER_KEY = /^renders\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.mp4$/;

export function isRenderKey(key: string | null | undefined): key is string {
  return typeof key === "string" && RENDER_KEY.test(key);
}

export function clipSrc(clip: { file?: string; fileKey?: string }): string | undefined {
  if (clip.file) return clip.file;
  if (isRenderKey(clip.fileKey)) return `/api/media?key=${encodeURIComponent(clip.fileKey)}`;
  return undefined;
}

/** Link para descargar: los de /api/media piden a S3 que lo entregue como archivo. */
export function clipDownloadHref(src: string): string {
  return src.startsWith("/api/media?") ? `${src}&download=1` : src;
}
