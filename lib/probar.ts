// Clip de prueba de /probar: arma en el navegador una línea de tiempo 9:16 con las slides que pega
// el visitante y calcula qué se ve en cada instante. No llama a AWS: es la vista previa sin clave.
// En la versión completa los tiempos salen de la voz (Transcribe + slide-sync de Bedrock); acá salen
// de un reloj, con subtítulos de ejemplo armados con el texto de cada bullet.
// Sin imports de "@/": se prueba con `node --test` directamente.

import { parseSlidesText, type SlideDraft } from "./manifest.ts";

export const MAX_TRIAL_SLIDES = 6;
export const MAX_TRIAL_BULLETS = 5;
export const MAX_TRIAL_CHARS = 4000;

/** Ritmo del reloj (segundos). Una persona habla ~2,6 palabras por segundo. */
export const PACE = {
  intro: 2.4, // título de la charla antes de la primera slide
  slideTitle: 1.2, // la slide se ve sola antes del primer bullet
  perWord: 0.38, // lo que "dura decir" cada palabra del bullet
  minBullet: 1.6, // ningún bullet dura menos que esto
  slideTail: 1.0, // pausa después del último bullet de la slide
  outro: 3.2, // cierre
};

export interface TrialWord {
  text: string;
  start: number;
  end: number;
}

export interface TrialBullet {
  text: string;
  at: number; // segundo en que aparece
}

export interface TrialSlide {
  title: string;
  start: number;
  end: number;
  bullets: TrialBullet[];
}

export interface TrialClip {
  title: string;
  accent: string;
  slides: TrialSlide[];
  /** Subtítulos de ejemplo: cada palabra de cada bullet, repartida en el tiempo del bullet. */
  words: TrialWord[];
  /** Grupos de 1 a 4 palabras (índices en `words`) que se muestran juntos. */
  captions: Array<{ from: number; to: number }>;
  introEnd: number;
  outroStart: number;
  duration: number;
  warnings: string[];
}

export interface TrialOptions {
  title?: string;
  accent?: string;
}

const HEX = /^#[0-9a-fA-F]{6}$/;
export const DEFAULT_ACCENT = "#ff7a45";

const round = (n: number) => Math.round(n * 1000) / 1000;
const wordsOf = (text: string) => text.split(/\s+/).filter(Boolean);

/**
 * Arma el clip de prueba desde el texto del textarea (mismo formato que /nueva).
 * Recorta a MAX_TRIAL_SLIDES slides y MAX_TRIAL_BULLETS bullets por slide, y lo avisa.
 * Las slides sin bullets se muestran igual, solo con el título.
 */
export function buildTrialClip(slidesText: string, opts: TrialOptions = {}): TrialClip {
  const warnings: string[] = [];
  let text = slidesText ?? "";
  if (text.length > MAX_TRIAL_CHARS) {
    text = text.slice(0, MAX_TRIAL_CHARS);
    warnings.push(`La vista previa usa los primeros ${MAX_TRIAL_CHARS} caracteres`);
  }
  const parsed = parseSlidesText(text);
  warnings.push(...parsed.warnings);

  let drafts: SlideDraft[] = parsed.slides.filter((s) => s.title || s.bullets.length);
  if (drafts.length > MAX_TRIAL_SLIDES) {
    warnings.push(`La vista previa muestra las primeras ${MAX_TRIAL_SLIDES} slides de ${drafts.length}`);
    drafts = drafts.slice(0, MAX_TRIAL_SLIDES);
  }

  const accent = opts.accent && HEX.test(opts.accent) ? opts.accent.toLowerCase() : DEFAULT_ACCENT;
  const title = (opts.title ?? "").trim() || drafts[0]?.title || "Tu charla";

  const slides: TrialSlide[] = [];
  const words: TrialWord[] = [];
  const captions: Array<{ from: number; to: number }> = [];
  let t = PACE.intro;

  drafts.forEach((d, i) => {
    let bullets = d.bullets;
    if (bullets.length > MAX_TRIAL_BULLETS) {
      warnings.push(`Slide ${i + 1}: la vista previa muestra ${MAX_TRIAL_BULLETS} bullets de ${bullets.length}`);
      bullets = bullets.slice(0, MAX_TRIAL_BULLETS);
    }
    const start = t;
    t += PACE.slideTitle;
    const timed: TrialBullet[] = bullets.map((b) => {
      const at = t;
      const ws = wordsOf(b);
      const dur = Math.max(PACE.minBullet, ws.length * PACE.perWord);
      const step = dur / Math.max(ws.length, 1);
      // Subtítulos de a 4 palabras como máximo, igual que captionGroups de lib/slidesync.ts.
      ws.forEach((w, k) => {
        if (k % 4 === 0) captions.push({ from: words.length, to: words.length });
        words.push({ text: w, start: round(at + k * step), end: round(at + (k + 1) * step - 0.04) });
        captions[captions.length - 1].to = words.length - 1;
      });
      t += dur;
      return { text: b, at: round(at) };
    });
    t += bullets.length ? PACE.slideTail : PACE.minBullet;
    slides.push({ title: d.title, start: round(start), end: round(t), bullets: timed });
  });

  const outroStart = round(t);
  return {
    title,
    accent,
    slides,
    words,
    captions,
    introEnd: round(PACE.intro),
    outroStart,
    duration: round(t + PACE.outro),
    warnings,
  };
}

export type TrialPhase = "intro" | "slide" | "outro" | "end";

export interface TrialFrame {
  phase: TrialPhase;
  slideIndex: number; // -1 en intro; la última slide en outro/end
  visibleBullets: number; // cuántos bullets de la slide actual ya aparecieron
  caption: TrialWord[]; // grupo de subtítulos que se ve ahora (vacío si no hay)
  activeWord: number; // índice dentro de `caption` de la palabra que "se está diciendo"; -1 si ninguna
  progress: number; // 0..1
}

/** Qué se ve en el segundo `t`. Pura: la usa el reproductor en cada cuadro y los tests. */
export function frameAt(clip: TrialClip, t: number): TrialFrame {
  const time = Number.isFinite(t) ? Math.max(0, t) : 0;
  const progress = clip.duration > 0 ? Math.min(1, time / clip.duration) : 1;
  const last = clip.slides.length - 1;

  if (time >= clip.duration) return { phase: "end", slideIndex: last, visibleBullets: 0, caption: [], activeWord: -1, progress: 1 };
  if (time >= clip.outroStart) return { phase: "outro", slideIndex: last, visibleBullets: 0, caption: [], activeWord: -1, progress };
  if (time < clip.introEnd || clip.slides.length === 0)
    return { phase: "intro", slideIndex: -1, visibleBullets: 0, caption: [], activeWord: -1, progress };

  let slideIndex = clip.slides.findIndex((s) => time >= s.start && time < s.end);
  if (slideIndex < 0) slideIndex = last;
  const slide = clip.slides[slideIndex];
  const visibleBullets = slide.bullets.filter((b) => b.at <= time).length;

  // El subtítulo se queda en pantalla hasta 0,35 s después de su última palabra (como ClipPlayer).
  const group = clip.captions.find((g) => time >= clip.words[g.from].start - 0.05 && time <= clip.words[g.to].end + 0.35);
  const caption = group ? clip.words.slice(group.from, group.to + 1) : [];
  const activeWord = caption.findIndex((w) => time >= w.start && time <= w.end + 0.04);
  return { phase: "slide", slideIndex, visibleBullets, caption, activeWord, progress };
}

// ---------- PDF: del texto de cada página a slides ----------

export interface PdfLine {
  text: string;
  size: number; // alto de la letra
}

/**
 * Convierte las líneas de texto de cada página de un PDF al formato del textarea.
 * La línea con la letra más grande es el título; las demás, bullets (máximo MAX_TRIAL_BULLETS, de 120 caracteres).
 * Las páginas sin texto (slides que son imagen) se saltan y se cuentan.
 */
/** Con `pageMarks`, cada título termina en " [p. N]" (página del PDF), para que la carga sepa qué página es cada slide. */
export function slidesTextFromPdf(pages: PdfLine[][], opts: { pageMarks?: boolean } = {}): { text: string; pagesWithoutText: number } {
  let pagesWithoutText = 0;
  const blocks: string[] = [];
  for (const [index, page] of pages.entries()) {
    const lines = page
      .map((l) => ({ text: l.text.replace(/\s+/g, " ").trim(), size: l.size }))
      .filter((l) => l.text.length > 1 && !/^\d+$/.test(l.text)); // fuera números de página sueltos
    if (lines.length === 0) {
      pagesWithoutText++;
      continue;
    }
    let ti = 0;
    lines.forEach((l, i) => {
      if (l.size > lines[ti].size) ti = i;
    });
    const title = lines[ti].text.replace(/^[-*•]\s*/, "").slice(0, 120);
    const bullets = lines
      .filter((_, i) => i !== ti)
      .slice(0, MAX_TRIAL_BULLETS)
      .map((l) => `- ${l.text.replace(/^[-*•]\s*/, "").slice(0, 120)}`);
    blocks.push([opts.pageMarks ? `${title} [p. ${index + 1}]` : title, ...bullets].join("\n"));
  }
  return { text: blocks.join("\n\n"), pagesWithoutText };
}
