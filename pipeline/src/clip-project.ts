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
  portrait?: boolean; // video más alto que ancho: muestra a quien habla y va a pantalla completa
}

/** Quien habla. Sin foto ni video se muestran sus iniciales. */
export interface Speaker {
  name: string;
  handle?: string; // usuario en redes, sale en el cierre
  imageKey?: string; // raw/...: foto
  videoKey?: string; // raw/...: video donde se le ve la cara; arranca en el mismo momento que el audio
  crop?: { x: number; y: number; size: number }; // cuadrado de la cara en videoKey, en píxeles; por defecto, el centro
}

/** Tramo en que habla speakers[speaker]. Sale de las etiquetas de Transcribe. */
export interface Voice {
  speaker: number;
  start: number;
  end: number;
}

export interface Outro {
  text: string;
  seconds?: number;
}

/** Archivos ya copiados al proyecto. Los que faltan se resuelven sin ellos. */
export interface ClipAssets {
  slides?: Record<string, string>; // slideId -> imagen
  // Mismo orden que talk.speakers. still: fotograma del video para el cierre, cuando el video ya terminó.
  faces?: Array<{ kind: "image"; file: string } | { kind: "video"; file: string; still: string } | undefined>;
  chime?: string;
  envelope?: number[]; // volumen de la voz de 0 a 1, ENVELOPE_HZ valores por segundo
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
  slides?: Array<{ id: string; imageKey?: string }>;
  slideStarts?: Array<{ slideId: string; at: number }>;
  speakers?: Speaker[];
  voices?: Voice[];
  outro?: Outro;
  words: Word[];
  cues: Cue[];
  clips: Array<{ id: string; title: string; hook: string; start: number; end: number; fileKey?: string }>;
}

const WORDS_PER_CAPTION = 4;
const CARDS_PER_PAGE = 3;
const CARD_ROW = 138; // alcanza para dos líneas, el máximo que muestra .card span
const MAX_SPEAKERS = 3; // los que entran en el ancho de la pantalla
const OUTRO_S = 4;
const CHIME_S = 1.4;
export const ENVELOPE_HZ = 10;
const FACE_PX = 240;

// Medidas de la plantilla, pensadas sobre un lienzo de 1080 de ancho. El resto escala.
const DESIGN_WIDTH = 1080;
const DESIGN_HEIGHT = 1920;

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

export function findClip(talk: RenderTalk, clipId: string) {
  const clip = talk.clips.find((c) => c.id === clipId);
  if (!clip) throw new Error(`la charla no tiene el clip ${clipId}`);
  return clip;
}

/** Diapositivas que se ven durante el clip, con su tramo en segundos de la charla. */
export function slidesInClip(talk: RenderTalk, clipId: string) {
  const clip = findClip(talk, clipId);
  const starts = talk.slideStarts ?? [];
  return starts
    .map((s, i) => ({
      id: s.slideId,
      imageKey: talk.slides?.find((x) => x.id === s.slideId)?.imageKey,
      start: Math.max(clip.start, s.at),
      end: Math.min(clip.end, starts[i + 1]?.at ?? Infinity),
    }))
    .filter((s) => s.end > s.start);
}

/** Si hay imagen para todas las diapositivas que se ven en el clip. */
export function hasSlideImages(talk: RenderTalk, clipId: string): boolean {
  const slides = slidesInClip(talk, clipId);
  return slides.length > 0 && slides.every((s) => s.imageKey);
}

const initials = (name: string) =>
  name.trim().split(/\s+/).map((w) => [...w][0]).slice(0, 2).join("").toUpperCase();

export function buildClipHtml(
  talk: RenderTalk,
  clipId: string,
  settings: RenderSettings,
  source: ClipSource,
  gsapFile: string,
  assets: ClipAssets = {},
): { html: string; durationS: number } {
  const clip = findClip(talk, clipId);
  const dur = round(clip.end - clip.start);
  if (!(dur > 0)) throw new Error(`el clip ${clipId} no tiene duración`);
  const at = (s: number) => round(s - clip.start);
  const total = round(dur + (talk.outro ? (talk.outro.seconds ?? OUTRO_S) : 0));

  const { brand } = talk;
  const bg = color(brand.colors.bg, "bg");
  const fg = color(brand.colors.fg, "fg");
  const accent = color(brand.colors.accent, "accent");
  const heading = font(brand.fonts.heading, "heading");
  const body = font(brand.fonts.body, "body");
  const radius = Number(brand.radius) || 0;
  const px = (n: number) => `${round((n * settings.width) / DESIGN_WIDTH)}px`;
  const timing = (start: number, end: number, track: number) =>
    `data-start="${start}" data-duration="${Math.max(round(1 / settings.fps), round(end - start))}" data-track-index="${track}"`;

  const speakers = talk.speakers ?? [];
  if (speakers.length > MAX_SPEAKERS) throw new Error(`el clip admite hasta ${MAX_SPEAKERS} ponentes`);

  // Al centro va la diapositiva entera y quieta. Sin imagen, el video entero; sin video, nada.
  // Con video vertical la persona ya se ve: va a pantalla completa, o debajo de la diapositiva si hay imagen.
  const slides = slidesInClip(talk, clipId).filter((s) => assets.slides?.[s.id]);
  const portrait = source.kind === "video" && Boolean(source.portrait);
  const split = portrait && slides.length > 0;
  const hasFrame = slides.length > 0 || (source.kind === "video" && !portrait);
  const chips = speakers.length > 0 && !portrait;
  const top = chips ? 270 : 165; // sin caras, todo sube
  const hookLines = portrait ? 2 : 3;
  const frameTop = top + (portrait ? 145 : 208);
  const cardsTop = hasFrame ? frameTop + (split ? 583 : 602) : frameTop;
  const cardsPerPage = split ? 1 : CARDS_PER_PAGE; // la diapositiva ya muestra los bullets: solo va el actual
  const splitTop = cardsTop + CARD_ROW;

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
    const nextPage = cues[(Math.floor(i / cardsPerPage) + 1) * cardsPerPage];
    return { start: at(c.at), end: nextPage ? at(nextPage.at) : dur, row: i % cardsPerPage, text: c.text };
  });

  // Quién habla. Con un solo ponente es siempre esa persona; con varios y sin voces, no se destaca a nadie.
  const active = speakers.map((_, i): Array<[number, number]> => {
    if (!chips) return [];
    if (!talk.voices) return speakers.length === 1 ? [[0, dur]] : [];
    return talk.voices
      .filter((v) => v.speaker === i && v.end > clip.start && v.start < clip.end)
      .map((v) => [at(Math.max(v.start, clip.start)), at(Math.min(v.end, clip.end))]);
  });
  const highlight = active.some((a) => a.length > 0);

  const media =
    source.kind === "video"
      ? `<video id="fuente" class="clip ${split ? "half" : portrait ? "full" : "frame"}" src="${esc(source.file)}" ${timing(0, dur, 0)} data-has-audio="true" playsinline></video>${portrait ? `\n  <div id="shade" class="clip shade" ${timing(0, dur, 1)}></div>` : ""}`
      : `<audio id="fuente" src="${esc(source.file)}" ${timing(0, dur, 0)}></audio>`;

  const byline = talk.speaker || speakers.map((s) => s.name).join(" · ");
  const slot = 960 / Math.max(2, speakers.length);
  const face = (i: number, attrs: string, cls: string) => {
    const f = assets.faces?.[i];
    if (f?.kind === "video") return `<video ${attrs} class="${cls}" src="${esc(f.file)}" muted playsinline></video>`;
    if (f) return `<img ${attrs} class="${cls}" src="${esc(f.file)}" alt="">`;
    return `<div ${attrs} class="${cls} ini">${esc(initials(speakers[i].name))}</div>`;
  };
  const people = (chips ? speakers : []).map((sp, i) => {
    const left = 60 + i * slot;
    return `<div id="ring-${i}" class="clip ring" style="left:${px(left - 6)}" ${timing(0, dur, 20 + i)}></div>
  ${face(i, `id="face-${i}" style="left:${px(left)}" ${timing(0, dur, 24 + i)}`, "clip face")}
  <div id="name-${i}" class="clip name" style="left:${px(left + 142)};width:${px(slot - 160)}" ${timing(0, dur, 28 + i)}><span>${esc(sp.name)}</span><div class="bars">${"<i></i>".repeat(5)}</div></div>`;
  });

  const outro = talk.outro
    ? `<div id="outro" class="clip outro" ${timing(dur, total, 40)}>
    <div class="o-brand">${esc(brand.name)}</div>
    <div id="o-text" class="o-text"><span>${esc(talk.outro.text)}</span></div>
    <div class="o-row">${speakers
      .map((sp, i) => {
        const f = assets.faces?.[i];
        const pic = f ? `<img class="o-pic" src="${esc(f.kind === "video" ? f.still : f.file)}" alt="">` : `<div class="o-pic ini">${esc(initials(sp.name))}</div>`;
        return `<div class="o-sp">${pic}<b>${esc(sp.name)}</b>${sp.handle ? `<em>${esc(sp.handle.startsWith("@") ? sp.handle : `@${sp.handle}`)}</em>` : ""}</div>`;
      })
      .join("")}</div>
  </div>${assets.chime ? `\n  <audio id="o-chime" src="${esc(assets.chime)}" ${timing(dur, Math.min(total, dur + CHIME_S), 41)}></audio>` : ""}`
    : "";

  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><title>${esc(clip.title)}</title>
<script src="${esc(gsapFile)}"></script>
<style>
  html,body{margin:0;background:${bg}}
  #root{position:relative;width:${settings.width}px;height:${settings.height}px;overflow:hidden;background:${bg};font-family:${body};color:${fg}}
  .frame{position:absolute;left:${px(40)};top:${px(frameTop)};width:${px(1000)};height:${px(563)};box-sizing:border-box;object-fit:contain;background:${bg};border-radius:${px(20)};border:${px(3)} solid ${accent};box-shadow:0 ${px(24)} ${px(60)} rgba(0,0,0,.55)}
  .full{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover}
  .half{position:absolute;left:0;top:${px(splitTop)};width:100%;height:${px(DESIGN_HEIGHT - splitTop)};object-fit:cover;object-position:50% 30%}
  .shade{position:absolute;left:0;right:0;bottom:0;top:${split ? px(splitTop) : 0};background:linear-gradient(180deg,${split ? "rgba(0,0,0,0) 0%" : "rgba(0,0,0,.7) 0%"},rgba(0,0,0,.1) 40%,rgba(0,0,0,.75) 100%)}
  .brand{position:absolute;left:${px(60)};right:${px(60)};top:${px(60)};font:700 ${px(30)} ${heading};letter-spacing:.06em;color:${accent};text-transform:uppercase}
  .by{position:absolute;left:${px(60)};right:${px(60)};top:${px(106)};font:600 ${px(30)} ${body};white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .hook{position:absolute;left:${px(60)};right:${px(60)};top:${px(top)};font:800 ${px(56)}/1.12 ${heading}}
  .hook span,.o-text span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden}
  .hook span{-webkit-line-clamp:${hookLines}}
  .card{position:absolute;left:${px(60)};right:${px(60)};padding:${px(16)} ${px(30)};border-radius:${px(radius * 2)};background:${portrait && !split ? bg : "rgba(128,128,128,.16)"};border-left:${px(10)} solid ${accent};font:700 ${px(38)}/1.2 ${heading}}
  .card span{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}
  .cap{position:absolute;left:${px(60)};right:${px(60)};bottom:${px(230)};text-align:center;font:800 ${px(68)}/1.15 ${heading};color:${portrait ? `#fff;text-shadow:0 ${px(4)} ${px(18)} rgba(0,0,0,.8)` : fg}}
${portrait && !split ? `  .by,.hook{color:#fff}\n` : ""}  .face,.ring{position:absolute;box-sizing:border-box;border-radius:50%}
  .face{top:${px(120)};width:${px(120)};height:${px(120)};object-fit:cover}
  .ini{display:flex;align-items:center;justify-content:center;font:800 ${px(44)} ${heading};background:${accent};color:${bg}}
  .ring{top:${px(114)};width:${px(132)};height:${px(132)};border:${px(5)} solid ${accent};opacity:0}
  .name{position:absolute;top:${px(132)};font:700 ${px(32)}/1.2 ${heading}}
  .name span{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .bars{display:flex;align-items:center;gap:${px(7)};height:${px(46)};margin-top:${px(8)};opacity:0}
  .bars i{display:block;width:${px(8)};height:100%;border-radius:${px(4)};background:${accent};transform:scaleY(.15)}
  .outro{position:absolute;inset:0;background:${bg};text-align:center}
  .o-brand{position:absolute;left:${px(60)};right:${px(60)};top:${px(420)};font:700 ${px(34)} ${heading};letter-spacing:.06em;text-transform:uppercase;color:${accent}}
  .o-text{position:absolute;left:${px(80)};right:${px(80)};top:${px(520)};font:800 ${px(96)}/1.1 ${heading}}
  .o-row{position:absolute;left:${px(40)};right:${px(40)};top:${px(930)};display:flex;justify-content:center}
  .o-sp{flex:0 1 ${px(440)};min-width:0;display:flex;flex-direction:column;align-items:center}
  .o-pic{box-sizing:border-box;width:${px(220)};height:${px(220)};border-radius:50%;border:${px(6)} solid ${accent};object-fit:cover}
  .o-pic.ini{font-size:${px(80)}}
  .o-sp b{margin-top:${px(26)};font:700 ${px(38)}/1.2 ${heading}}
  .o-sp em{margin-top:${px(8)};font:600 ${px(36)} ${body};color:${accent}}
</style></head>
<body>
<div id="root" data-composition-id="root" data-start="0" data-duration="${total}" data-width="${settings.width}" data-height="${settings.height}">
  ${media}
  ${slides.map((s, i) => `<img id="slide-${i}" class="clip frame" src="${esc(assets.slides![s.id])}" alt="" ${timing(at(s.start), at(s.end), 3)}>`).join("\n  ")}
  <div id="brand" class="clip brand" ${timing(0, dur, 4)}>${esc(brand.name)}</div>
  ${people.length ? people.join("\n  ") : byline ? `<div id="by" class="clip by" ${timing(0, dur, 6)}>${esc(byline)}</div>` : ""}
  <div id="hook" class="clip hook" ${timing(0, dur, 5)}><span>${esc(clip.hook)}</span></div>
  ${cards.map((c, i) => `<div id="card-${i}" class="clip card" style="top:${px(cardsTop + c.row * CARD_ROW)}" ${timing(c.start, c.end, 10 + c.row)}><span>${esc(c.text)}</span></div>`).join("\n  ")}
  ${captions.map((c, i) => `<div id="cap-${i}" class="clip cap" ${timing(c.start, c.end, 2)}>${esc(c.text)}</div>`).join("\n  ")}
  ${outro}
</div>
<script>
  const tl = gsap.timeline({ paused: true });
  ${cards.map((c, i) => `tl.from("#card-${i}", { opacity: 0, x: -60, duration: 0.35, ease: "power2.out" }, ${c.start});`).join("\n  ")}
  ${captions.map((c, i) => `tl.from("#cap-${i}", { opacity: 0, scale: 0.92, duration: 0.15 }, ${c.start});`).join("\n  ")}
  // Quien habla se ilumina y sus barras siguen el volumen de la voz.
  const active = ${JSON.stringify(highlight ? active : [])};
  const envelope = ${JSON.stringify((assets.envelope ?? []).map((v) => +v.toFixed(2)))};
  const shape = [0.55, 0.85, 1, 0.8, 0.6];
  active.forEach((spans, i) => {
    const who = ["#face-" + i, "#name-" + i], ring = "#ring-" + i, bars = "#name-" + i + " .bars";
    tl.set(who, { opacity: 0.5 }, 0);
    spans.forEach(([a, b]) => {
      tl.to(who, { opacity: 1, duration: 0.15 }, a).to([ring, bars], { opacity: 1, duration: 0.15 }, a);
      if (b < ${dur} - 0.2) tl.to(who, { opacity: 0.5, duration: 0.15 }, b).to([ring, bars], { opacity: 0, duration: 0.15 }, b);
      for (let k = Math.ceil(a * ${ENVELOPE_HZ}); k < Math.min(b * ${ENVELOPE_HZ}, envelope.length); k++)
        document.querySelectorAll(bars + " i").forEach((bar, n) => {
          const v = envelope[Math.max(0, k - Math.abs(n - 2))] * shape[n];
          tl.to(bar, { scaleY: 0.15 + 0.85 * v, duration: ${1 / ENVELOPE_HZ}, ease: "none" }, k / ${ENVELOPE_HZ});
        });
    });
  });
  ${talk.outro ? `tl.from("#o-text", { opacity: 0, y: 60, duration: 0.5, ease: "power3.out" }, ${dur});
  document.querySelectorAll(".o-sp").forEach((el, i) => tl.from(el, { opacity: 0, scale: 0.6, duration: 0.45, ease: "back.out(1.7)" }, ${dur} + 0.35 + i * 0.15));` : ""}
  window.__timelines = window.__timelines || {};
  window.__timelines["root"] = tl;
</script>
</body></html>
`;
  return { html, durationS: total };
}

/** Volumen de la voz de 0 a 1 a partir de PCM mono de 16 bits. */
export function envelopeFrom(pcm: Buffer, sampleRate: number): number[] {
  const window = Math.floor(sampleRate / ENVELOPE_HZ);
  const rms = Array.from({ length: Math.floor(pcm.length / 2 / window) }, (_, k) => {
    let sum = 0;
    for (let j = 0; j < window; j++) sum += pcm.readInt16LE((k * window + j) * 2) ** 2;
    return Math.sqrt(sum / window);
  });
  // El percentil 95 es "voz fuerte": un golpe aislado no aplasta el resto.
  const loud = [...rms].sort((a, b) => a - b)[Math.floor(rms.length * 0.95)] || 1;
  return rms.map((v) => Math.min(1, v / loud));
}

/** Audio del clip como PCM mono, para medir el volumen. */
export const pcmArgs = (input: string, output: string, sampleRate: number): string[] =>
  ["-nostdin", "-loglevel", "error", "-y", "-i", input, "-vn", "-ac", "1", "-ar", String(sampleRate), "-f", "s16le", output];

/** Dos notas generadas para el cierre: sin archivos ni derechos de terceros. */
export function chimeArgs(output: string): string[] {
  const note = (hz: number, from: number, decay: number) => `0.35*gte(t,${from})*sin(2*PI*${hz}*(t-${from}))*exp(-${decay}*(t-${from}))`;
  const expr = `aevalsrc='${note(659.25, 0, 5)}+${note(987.77, 0.16, 4)}':d=${CHIME_S}:s=48000`;
  return ["-nostdin", "-loglevel", "error", "-y", "-f", "lavfi", "-i", expr, "-c:a", "aac", output];
}

/** Recorta el tramo del clip y el cuadrado de la cara. */
export function faceArgs(input: string, output: string, clip: { start: number; end: number }, fps: number, crop?: Speaker["crop"]): string[] {
  if (crop && ![crop.x, crop.y, crop.size].every((n) => Number.isInteger(n) && n >= 0)) throw new Error("crop tiene que llevar enteros positivos");
  const square = crop ? `crop=${crop.size}:${crop.size}:${crop.x}:${crop.y}` : "crop='min(iw,ih)':'min(iw,ih)'";
  return [
    ...["-nostdin", "-loglevel", "error", "-y", "-ss", String(clip.start), "-i", input, "-t", String(round(clip.end - clip.start)), "-an"],
    ...["-vf", `format=yuv444p,${square},scale=${FACE_PX}:${FACE_PX}:flags=lanczos,format=yuv420p`, "-r", String(fps)],
    ...["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-movflags", "+faststart", output],
  ];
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

/** Un fotograma, tal como se ve al reproducir el video. */
export const frameArgs = (input: string, output: string, at: number): string[] =>
  ["-nostdin", "-loglevel", "error", "-y", "-ss", String(at), "-i", input, "-frames:v", "1", output];

/** Los clips renderizados quedan con la clave de su MP4; el resto sigue como estaba. */
export function withRenders<T extends { clips: Array<{ id: string; fileKey?: string }> }>(
  talk: T,
  results: Array<{ clipId: string; outputKey?: string; status: string }>,
): T {
  const keys = new Map(results.filter((r) => r.status === "SUCCEEDED").map((r) => [r.clipId, r.outputKey]));
  return { ...talk, clips: talk.clips.map((c) => (keys.has(c.id) ? { ...c, fileKey: keys.get(c.id) } : c)) };
}
