// Arma el proyecto HyperFrames (un index.html) de un clip a partir de talks/<talkId>.json.
// Sale de render/build-clip-project.mjs, la plantilla que Carli usó para medir (PR #7).
// No toca archivos ni AWS: recibe datos y devuelve texto, así se prueba sin red.

import type { Cue, Word } from "../../lib/slidesync.ts";

export interface RenderSettings {
  fps: number;
  width: number;
  height: number;
  maxParallelChunks: number;
}

export interface ClipSource {
  kind: "video" | "audio";
  file: string; // ruta dentro del proyecto, ya recortada al tramo del clip
}

export interface RenderTalk {
  title: string;
  speaker?: string;
  brand: {
    name: string;
    colors: { bg: string; fg: string; accent: string; muted: string };
    fonts: { heading: string; body: string };
    radius: number;
  };
  words: Word[];
  cues: Cue[];
  clips: Array<{ id: string; title: string; hook: string; start: number; end: number; fileKey?: string }>;
}

const WORDS_PER_CAPTION = 4;
const CARDS_PER_PAGE = 5;
const CARD_ROW = 200; // alcanza para dos líneas, el máximo que muestra .card span
const HOOK_S = 4;

// Medidas de la plantilla, pensadas sobre un lienzo de 1080 de ancho. El resto escala.
const DESIGN_WIDTH = 1080;

const round = (n: number) => +n.toFixed(3);

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** La marca viene del manifiesto y termina dentro de <style>: solo pasan colores y fuentes bien formados. */
function color(value: unknown, field: string): string {
  if (typeof value === "string" && /^#[0-9a-f]{3,8}$/i.test(value)) return value;
  throw new Error(`brand.colors.${field} no es un color hexadecimal`);
}

function font(value: unknown, field: string): string {
  if (typeof value === "string" && /^[\p{L}\p{N}\s,'"_-]+$/u.test(value)) return value;
  throw new Error(`brand.fonts.${field} no es una lista de fuentes válida`);
}

export function buildClipHtml(
  talk: RenderTalk,
  clipId: string,
  settings: RenderSettings,
  source: ClipSource,
  gsapFile: string,
): { html: string; durationS: number } {
  const clip = talk.clips.find((c) => c.id === clipId);
  if (!clip) throw new Error(`la charla no tiene el clip ${clipId}`);
  const dur = round(clip.end - clip.start);
  if (!(dur > 0)) throw new Error(`el clip ${clipId} no tiene duración`);
  const at = (s: number) => round(s - clip.start);

  const { brand } = talk;
  const bg = color(brand.colors.bg, "bg");
  const fg = color(brand.colors.fg, "fg");
  const accent = color(brand.colors.accent, "accent");
  const muted = color(brand.colors.muted, "muted");
  const heading = font(brand.fonts.heading, "heading");
  const body = font(brand.fonts.body, "body");
  const radius = Number(brand.radius) || 0;
  const px = (n: number) => `${round((n * settings.width) / DESIGN_WIDTH)}px`;

  // Subtítulos: grupos de palabras con el tiempo real de cada una.
  const words = talk.words.filter((w) => w.start >= clip.start && w.end <= clip.end);
  const captions: Array<{ start: number; end: number; text: string }> = [];
  for (let i = 0; i < words.length; i += WORDS_PER_CAPTION) {
    const group = words.slice(i, i + WORDS_PER_CAPTION);
    const next = words[i + WORDS_PER_CAPTION];
    captions.push({
      start: at(group[0].start),
      end: at(next ? next.start : group[group.length - 1].end),
      text: group.map((w) => w.text).join(" "),
    });
  }

  // Slide-sync: cada bullet entra en su palabra. Si no entran todos, empieza una página nueva.
  const cues = talk.cues.filter((c) => c.at >= clip.start && c.at < clip.end);
  const cards = cues.map((c, i) => {
    const nextPage = cues[(Math.floor(i / CARDS_PER_PAGE) + 1) * CARDS_PER_PAGE];
    return { start: at(c.at), end: nextPage ? at(nextPage.at) : dur, row: i % CARDS_PER_PAGE, text: c.text };
  });

  const timing = (start: number, end: number, track: number) =>
    `data-start="${start}" data-duration="${Math.max(round(1 / settings.fps), round(end - start))}" data-track-index="${track}"`;

  const media =
    source.kind === "video"
      ? `<video id="fuente" class="clip bg" src="${esc(source.file)}" ${timing(0, dur, 0)} data-has-audio="true" playsinline></video>
  <div id="shade" class="clip shade" ${timing(0, dur, 1)}></div>`
      : `<audio id="fuente" src="${esc(source.file)}" ${timing(0, dur, 0)}></audio>`;

  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>${esc(clip.title)}</title>
<script src="${esc(gsapFile)}"></script>
<style>
  html,body{margin:0;background:${bg}}
  #root{position:relative;width:${settings.width}px;height:${settings.height}px;overflow:hidden;background:${bg};font-family:${body};color:${fg}}
  .bg{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover}
  .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(0,0,0,.8) 0%,rgba(0,0,0,.15) 40%,rgba(0,0,0,.75) 100%)}
  .brand{position:absolute;left:${px(60)};top:${px(70)};font:700 ${px(34)} ${heading};letter-spacing:.06em;color:${accent};text-transform:uppercase}
  .hook{position:absolute;left:${px(60)};right:${px(60)};top:${px(140)};font:800 ${px(68)}/1.1 ${heading}}
  .card{position:absolute;left:${px(60)};right:${px(60)};padding:${px(30)} ${px(36)};border-radius:${px(radius * 2)};background:${bg};border-left:${px(10)} solid ${accent};font:700 ${px(50)}/1.2 ${heading}}
  .card span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
  .cap{position:absolute;left:${px(60)};right:${px(60)};bottom:${px(260)};text-align:center;font:800 ${px(76)}/1.15 ${heading};color:#fff;text-shadow:0 ${px(4)} ${px(18)} rgba(0,0,0,.8)}
  .foot{position:absolute;left:0;right:0;bottom:${px(90)};text-align:center;font:600 ${px(32)} ${body};color:${muted}}
</style></head>
<body>
<div id="root" data-composition-id="root" data-start="0" data-duration="${dur}" data-width="${settings.width}" data-height="${settings.height}">
  ${media}
  <div id="brand" class="clip brand" ${timing(0, dur, 4)}>${esc(brand.name)}</div>
  <div id="hook" class="clip hook" ${timing(0, Math.min(HOOK_S, dur), 5)}>${esc(clip.hook)}</div>
  ${cards.map((c, i) => `<div id="card-${i}" class="clip card" style="top:${px(330 + c.row * CARD_ROW)}" ${timing(c.start, c.end, 10 + c.row)}><span>${esc(c.text)}</span></div>`).join("\n  ")}
  ${captions.map((c, i) => `<div id="cap-${i}" class="clip cap" ${timing(c.start, c.end, 2)}>${esc(c.text)}</div>`).join("\n  ")}
  <div id="foot" class="clip foot" ${timing(0, dur, 6)}>${esc([talk.title, talk.speaker].filter(Boolean).join(" · "))}</div>
</div>
<script>
  const tl = gsap.timeline({ paused: true });
  ${cards.map((c, i) => `tl.from("#card-${i}", { opacity: 0, x: -60, duration: 0.35, ease: "power2.out" }, ${c.start});`).join("\n  ")}
  ${captions.map((c, i) => `tl.from("#cap-${i}", { opacity: 0, scale: 0.92, duration: 0.15 }, ${c.start});`).join("\n  ")}
  window.__timelines = window.__timelines || {};
  window.__timelines["root"] = tl;
</script>
</body></html>
`;
  return { html, durationS: dur };
}

/**
 * Argumentos de ffmpeg para dejar solo el tramo del clip. Lee por rangos: no baja la charla entera.
 * El sonido sale siempre del audio que se transcribió; el video, si hay, solo pone la imagen.
 */
export function cutArgs(
  inputs: { audio: string; video?: string },
  output: string,
  clip: { start: number; end: number },
  settings: RenderSettings,
): string[] {
  const input = (url: string) => ["-ss", String(clip.start), "-i", url];
  const base = ["-nostdin", "-loglevel", "error", "-y"];
  const audio = ["-t", String(round(clip.end - clip.start)), "-c:a", "aac", "-movflags", "+faststart"];
  if (!inputs.video) return [...base, ...input(inputs.audio), "-map", "0:a:0", ...audio, output];
  // Mismo archivo para imagen y sonido: una sola entrada. Con dos lecturas HTTP del mismo MP4,
  // el ffmpeg de la Lambda cortaba el audio a ~1 s sin dar error (prueba del 27-12-2026).
  const same = inputs.video === inputs.audio;
  return [
    ...base,
    ...input(inputs.audio),
    ...(same ? [] : input(inputs.video)),
    ...["-map", same ? "0:v:0" : "1:v:0", "-map", "0:a:0"],
    ...["-vf", `scale=-2:'min(ih,${settings.height})'`, "-r", String(settings.fps)],
    ...["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p"],
    ...audio,
    output,
  ];
}

/** Lo que espera la state machine de HyperFrames (la misma entrada que arma su `renderToLambda`). */
export function renderInput(bucket: string, prefix: string, settings: RenderSettings) {
  const uri = (name: string) => `s3://${bucket}/${prefix}${name}`;
  return {
    ProjectS3Uri: uri("project.tar.gz"),
    PlanOutputS3Prefix: uri(""),
    OutputS3Uri: uri("output.mp4"),
    Config: { ...settings, format: "mp4" },
    PlanProtocol: "v2",
  };
}

/** Los clips renderizados quedan con la clave de su MP4; el resto sigue como estaba. */
export function withRenders<T extends { clips: Array<{ id: string; fileKey?: string }> }>(
  talk: T,
  results: Array<{ clipId: string; outputKey?: string; status: string }>,
): T {
  const keys = new Map(results.filter((r) => r.status === "SUCCEEDED").map((r) => [r.clipId, r.outputKey]));
  return { ...talk, clips: talk.clips.map((c) => (keys.has(c.id) ? { ...c, fileKey: keys.get(c.id) } : c)) };
}
