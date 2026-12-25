// Valida talks/<talkId>.json (contrato 4) antes de mostrarlo en /t/<slug>. El JSON viene de S3 y lo escribe el
// pipeline: si le falta algo que el reproductor necesita, la página da 404 en vez de romperse.
// Sin imports de "@/": se prueba con `node --test` directamente.
import type { Talk } from "./demo.ts";

const HEX = /^#[0-9a-fA-F]{6}$/;
// Fuentes: solo nombres de familia, comas, comillas simples, guiones y espacios (van en un atributo style).
const FONT = /^[\p{L}\p{N} ,'_-]{1,200}$/u;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Medios: rutas propias ("/media/...") o https. Cualquier otra cosa se descarta. */
function safeUrl(v: unknown): string | undefined {
  if (!isStr(v)) return undefined;
  if (/^\/(?!\/)[\w\-./%?=&]*$/.test(v)) return v;
  if (/^https:\/\/[^\s"'<>]+$/.test(v)) return v;
  return undefined;
}

/**
 * Devuelve la charla si tiene todo lo que usan el mini-sitio y el reproductor; si no, null.
 * `slug` es el de la URL: tiene que coincidir con el del archivo.
 */
export function asTalk(raw: unknown, slug: string): Talk | null {
  if (!isObj(raw) || raw.slug !== slug) return null;
  const { title, speaker, event, brand, slides, words, cues, clips, carousel } = raw;
  if (!isStr(title) || !title.trim() || !isStr(speaker) || !isStr(event)) return null;

  if (!isObj(brand) || !isObj(brand.colors) || !isObj(brand.fonts)) return null;
  const c = brand.colors;
  if (![c.bg, c.fg, c.accent, c.muted].every((x) => isStr(x) && HEX.test(x))) return null;
  if (![brand.fonts.heading, brand.fonts.body].every((x) => isStr(x) && FONT.test(x))) return null;
  const radius = isNum(brand.radius) ? Math.max(0, Math.min(40, brand.radius)) : 10;

  if (!Array.isArray(slides) || slides.length === 0) return null;
  for (const s of slides) {
    if (!isObj(s) || !isStr(s.id) || !isStr(s.title) || !Array.isArray(s.bullets)) return null;
    if (!s.bullets.every((b) => isObj(b) && isStr(b.bulletId) && isStr(b.text))) return null;
  }
  if (!Array.isArray(words) || words.length === 0) return null;
  if (!words.every((w) => isObj(w) && isStr(w.text) && isNum(w.start) && isNum(w.end))) return null;
  if (!Array.isArray(cues) || !cues.every((q) => isObj(q) && isStr(q.bulletId) && isStr(q.slideId) && isNum(q.at))) return null;
  if (!Array.isArray(clips) || clips.length === 0) return null;
  if (!clips.every((k) => isObj(k) && isStr(k.id) && isStr(k.title) && isStr(k.hook) && isNum(k.start) && isNum(k.end) && k.end > k.start))
    return null;
  if (!Array.isArray(carousel) || !carousel.every(isStr)) return null;

  const talk = {
    ...(raw as unknown as Talk),
    brand: {
      name: isStr(brand.name) ? brand.name : event,
      colors: { bg: c.bg, fg: c.fg, accent: c.accent, muted: c.muted } as Talk["brand"]["colors"],
      fonts: { heading: brand.fonts.heading as string, body: brand.fonts.body as string },
      radius,
    },
    clips: (clips as Talk["clips"]).map((k) => ({ ...k, file: safeUrl(k.file) })),
    videoUrl: safeUrl(raw.videoUrl),
    audioUrl: safeUrl(raw.audioUrl),
  };
  return talk;
}
