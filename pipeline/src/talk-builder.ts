// Arma el JSON de una charla (el mismo formato que lee la web) a partir de:
//   manifiesto (slides, marca, datos de la charla)
//   + transcripción de Amazon Transcribe
//   + propuesta de slide-sync de un modelo, validada por lib/slidesync.ts
// No llama a AWS: recibe el modelo como función, así se prueba sin red.

import { wordsFromTranscribe, resolveCues, type Bullet, type Proposal, type Word, type Cue } from "../../lib/slidesync.ts";
import type { Outro, Speaker, Voice } from "./clip-project.ts";

export interface Manifest {
  talkId: string; // [a-z0-9-], también es la carpeta jobs/<talkId>/
  title: string;
  speaker: string;
  event: string;
  language?: string; // es-US por defecto
  vocabulary?: string; // vocabulario personalizado de Transcribe
  audioKey: string; // raw/...
  videoKey?: string; // raw/...: video de fondo de los clips; arranca en el mismo momento que audioKey
  videoUrl?: string;
  startAfter?: string; // la charla empieza después de esta palabra ("arrancar")
  corrections?: Array<[string[], string]>; // edición ligera: ["asian","core"] -> "AgentCore"
  brand: unknown;
  slidesPdfKey?: string; // raw/...: de acá salen las imágenes de las diapositivas que no traen imageKey
  // page: página del PDF, desde 1; por defecto, el orden
  slides: Array<{ id: string; title: string; imageKey?: string; page?: number; bullets: Array<{ id: string; text: string }> }>;
  speakers?: Array<Speaker & { voice?: string }>; // voice: etiqueta de Transcribe ("spk_0")
  outro?: Outro;
  carousel?: string[];
}

export interface ModelReply {
  text: string;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
}

export const TALK_ID = /^[a-z0-9-]{1,64}$/;
const MAX_CLIP_S = 90;
const MIN_CLIP_S = 8;

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export function applyCorrections(words: Word[], corrections: Manifest["corrections"] = []): { words: Word[]; applied: number } {
  const rules = corrections.map(([seq, fix]) => [seq.map(norm), fix] as const);
  const out: Word[] = [];
  let applied = 0;
  for (let i = 0; i < words.length; i++) {
    const hit = rules.find(([seq]) => seq.every((s, k) => words[i + k] && norm(words[i + k].text) === s));
    if (!hit) {
      out.push(words[i]);
      continue;
    }
    const [seq, fix] = hit;
    const last = words[i + seq.length - 1];
    const trailing = last.text.match(/[^\p{L}\p{N}]+$/u)?.[0] ?? "";
    out.push({ text: fix + trailing, start: words[i].start, end: last.end });
    i += seq.length - 1;
    applied++;
  }
  return { words: out, applied };
}

export function trimStart(words: Word[], startAfter?: string): Word[] {
  if (!startAfter) return words;
  const i = words.findIndex((w) => norm(w.text).startsWith(norm(startAfter)));
  return i >= 0 && i < words.length - 1 ? words.slice(i + 1) : words;
}

type LabeledItem = Parameters<typeof wordsFromTranscribe>[0][number] & { speaker_label?: string };

/**
 * Tramos en que habla cada ponente, según las etiquetas de Transcribe. Sin "voice" en el
 * manifiesto, la primera voz que aparece es el primer ponente de la lista, y así.
 */
export function voicesFrom(items: LabeledItem[], speakers: NonNullable<Manifest["speakers"]>): Voice[] {
  const spoken = items.filter((it) => it.type === "pronunciation" && it.speaker_label);
  const taken = new Set(speakers.map((s) => s.voice).filter(Boolean));
  const free = [...new Set(spoken.map((it) => it.speaker_label!))].filter((l) => !taken.has(l));
  const labels = speakers.map((s) => s.voice ?? free.shift());
  const out: Voice[] = [];
  for (const it of spoken) {
    const speaker = labels.indexOf(it.speaker_label);
    const start = Number(it.start_time);
    const end = Number(it.end_time);
    if (speaker < 0) continue;
    const last = out[out.length - 1];
    if (last?.speaker === speaker && start - last.end < 1) last.end = end;
    else out.push({ speaker, start, end });
  }
  return out;
}

export function bulletsOf(manifest: Manifest): Bullet[] {
  return manifest.slides.flatMap((s) => s.bullets.map((b) => ({ slideId: s.id, bulletId: b.id, text: b.text })));
}

export function buildPrompt(bullets: Bullet[], words: Word[]): string {
  const numbered = words.map((w, i) => `${i}:${w.text}`).join(" ");
  return `Tienes la transcripción de una charla con cada palabra numerada y la lista de bullets de sus slides, en orden.
Para cada bullet, indica el índice de la palabra donde el speaker empieza a hablar de esa idea (wordIndexStart) y donde termina (wordIndexEnd).
Reglas: respeta el orden de los bullets; los índices deben crecer; usa solo índices que existan (0 a ${words.length - 1}).
Si el speaker dice "siguiente diapositiva" o "pasa una más", es un cambio de slide: úsalo como pista.
Responde SOLO con un arreglo JSON de objetos {"slideId","bulletId","wordIndexStart","wordIndexEnd"}, sin texto adicional.

BULLETS:
${bullets.map((b) => `${b.slideId}/${b.bulletId}: ${b.text}`).join("\n")}

TRANSCRIPCIÓN:
${numbered}`;
}

export function parseProposal(text: string): Proposal[] | null {
  const a = text.indexOf("[");
  const b = text.lastIndexOf("]");
  if (a < 0 || b <= a) return null;
  try {
    const v = JSON.parse(text.slice(a, b + 1));
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

/** Cada slide empieza en su primer bullet; la primera, al inicio. */
export function slideStarts(manifest: Manifest, cues: Cue[]): Array<{ slideId: string; at: number }> {
  const out: Array<{ slideId: string; at: number }> = [];
  manifest.slides.forEach((s, i) => {
    const first = cues.find((c) => c.slideId === s.id);
    if (i === 0) out.push({ slideId: s.id, at: 0 });
    else if (first) out.push({ slideId: s.id, at: first.at });
  });
  return out;
}

/** Un clip por slide (entre 8 y 90 s), con el título de la slide como gancho. */
export function clipsFor(manifest: Manifest, words: Word[], starts: Array<{ slideId: string; at: number }>) {
  const first = words[0]?.start ?? 0;
  const last = (words[words.length - 1]?.end ?? 0) + 0.5;
  const clips: Array<{ id: string; title: string; hook: string; start: number; end: number }> = [];
  starts.forEach((s, i) => {
    const start = i === 0 ? first : s.at;
    const end = Math.min(i + 1 < starts.length ? starts[i + 1].at : last, start + MAX_CLIP_S);
    if (end - start < MIN_CLIP_S) return;
    const slide = manifest.slides.find((x) => x.id === s.slideId)!;
    clips.push({ id: `c${clips.length + 1}`, title: slide.title, hook: slide.title, start, end });
  });
  return clips;
}

export async function buildTalk(
  manifest: Manifest,
  transcribeItems: Parameters<typeof wordsFromTranscribe>[0],
  propose: (prompt: string) => Promise<ModelReply>,
  modelId: string,
) {
  if (!TALK_ID.test(manifest.talkId)) throw new Error(`talkId inválido: ${manifest.talkId}`);
  const raw = wordsFromTranscribe(transcribeItems);
  const { words: corrected, applied } = applyCorrections(raw, manifest.corrections);
  const words = trimStart(corrected, manifest.startAfter);
  if (!words.length) throw new Error("la transcripción no tiene palabras");

  const bullets = bulletsOf(manifest);
  let reply: ModelReply = { text: "", latencyMs: 0, inputTokens: 0, outputTokens: 0 };
  let modelError: string | null = null;
  try {
    reply = await propose(buildPrompt(bullets, words));
  } catch (e) {
    // El modelo es una propuesta: si falla, el código decide con el fallback.
    modelError = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
  }
  const { cues, errors } = resolveCues(bullets, words, modelError ? null : parseProposal(reply.text));
  const starts = slideStarts(manifest, cues);
  const voices = manifest.speakers?.length ? voicesFrom(transcribeItems, manifest.speakers) : [];

  return {
    slug: manifest.talkId,
    title: manifest.title,
    speaker: manifest.speaker,
    event: manifest.event,
    brand: manifest.brand,
    ...(manifest.videoUrl ? { videoUrl: manifest.videoUrl } : {}),
    slides: manifest.slides.map((s) => ({
      id: s.id,
      title: s.title,
      ...(s.imageKey ? { imageKey: s.imageKey } : {}),
      bullets: s.bullets.map((b) => ({ slideId: s.id, bulletId: b.id, text: b.text })),
    })),
    slideStarts: starts,
    ...(manifest.speakers?.length ? { speakers: manifest.speakers.map(({ voice: _voice, ...s }) => s) } : {}),
    ...(voices.length ? { voices } : {}),
    ...(manifest.outro ? { outro: manifest.outro } : {}),
    words,
    cues,
    clips: clipsFor(manifest, words, starts),
    carousel: manifest.carousel ?? manifest.slides.map((s) => s.title),
    meta: {
      source: "Pipeline Eco-clip (Step Functions)",
      transcribe: { language: manifest.language ?? "es-US", vocabulary: manifest.vocabulary ?? null, corrections: applied },
      slidesync: {
        model: modelId,
        latencyMs: reply.latencyMs,
        inputTokens: reply.inputTokens,
        outputTokens: reply.outputTokens,
        validationErrors: modelError ? [modelError, ...errors] : errors,
        source: errors.length ? "fallback" : "model",
      },
      builtAt: new Date().toISOString(),
    },
  };
}
