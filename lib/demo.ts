// Charla semilla para el modo demo. Todo es estático: funciona aunque
// Amplify pause el backend durante la evaluación (16 ene a 12 feb).
// En producción este JSON se lee desde S3 con la misma forma.

import { resolveCues, type Bullet, type Proposal, type Word, type Cue } from "./slidesync";
import agentcore from "../data/charla-agentcore.json";

export interface Brand {
  name: string;
  colors: { bg: string; fg: string; accent: string; muted: string };
  fonts: { heading: string; body: string };
  radius: number;
}

export interface Slide {
  id: string;
  title: string;
  bullets: Bullet[];
}

export interface Talk {
  slug: string;
  title: string;
  speaker: string;
  event: string;
  brand: Brand;
  slides: Slide[];
  slideStarts?: Array<{ slideId: string; at: number }>;
  videoUrl?: string; // video original (16:9): se muestra arriba del clip vertical
  audioUrl?: string; // si existe, el audio marca el tiempo y los subtítulos lo siguen
  words: Word[];
  cues: Cue[];
  clips: Array<{ id: string; title: string; hook: string; start: number; end: number; file?: string; fileKey?: string }>; // file: URL; fileKey: clave del MP4 en S3
  carousel: string[];
  meta?: {
    source: string;
    transcribe: { language: string; vocabulary: string; corrections: number };
    slidesync: {
      model: string;
      latencyMs: number;
      inputTokens: number;
      outputTokens: number;
      validationErrors: string[];
      source: string;
    };
    builtAt: string;
  };
}

const brand: Brand = {
  name: "Meetup Serverless Santiago",
  colors: { bg: "#0f1b2d", fg: "#f4f1ea", accent: "#ff7a45", muted: "#8aa0b8" },
  fonts: { heading: "Georgia, 'Times New Roman', serif", body: "system-ui, -apple-system, 'Segoe UI', sans-serif" },
  radius: 14,
};

// Transcripción de ejemplo. Los tiempos imitan la salida de Amazon Transcribe:
// ~2,6 palabras por segundo, con pausas más largas al cerrar cada frase.
const SCRIPT = `Hoy les cuento por qué casi nadie ve las charlas que damos.
La grabación oficial llega tarde, si es que llega.
Y cuando llega, es horizontal, con las slides ilegibles en un teléfono.
Lo que sí tenemos es el PDF y el audio del celular.
Con eso basta para hacer clips verticales con subtítulos.
Cada bullet aparece justo cuando lo dices, no antes ni después.
Los colores y las fuentes salen de tus propias slides.
Y todo termina en un mini sitio que puedes compartir en un enlace.`;

function buildWords(text: string): Word[] {
  const words: Word[] = [];
  let t = 0.4;
  for (const line of text.split("\n")) {
    for (const token of line.trim().split(/\s+/)) {
      const dur = 0.18 + Math.min(token.length, 12) * 0.028;
      words.push({ text: token, start: +t.toFixed(2), end: +(t + dur).toFixed(2) });
      t += dur + 0.09;
    }
    t += 0.55;
  }
  return words;
}

const slides: Slide[] = [
  {
    id: "s1",
    title: "Nadie ve tu charla",
    bullets: [
      { slideId: "s1", bulletId: "b1", text: "La grabación llega tarde" },
      { slideId: "s1", bulletId: "b2", text: "Formato horizontal, slides ilegibles" },
    ],
  },
  {
    id: "s2",
    title: "Ya tienes lo necesario",
    bullets: [
      { slideId: "s2", bulletId: "b3", text: "PDF + audio del celular" },
      { slideId: "s2", bulletId: "b4", text: "Clips 9:16 con subtítulos" },
    ],
  },
  {
    id: "s3",
    title: "Lo que nos diferencia",
    bullets: [
      { slideId: "s3", bulletId: "b5", text: "Slide-sync palabra a palabra" },
      { slideId: "s3", bulletId: "b6", text: "Tu marca, extraída de tus slides" },
      { slideId: "s3", bulletId: "b7", text: "Mini-sitio para compartir" },
    ],
  },
];

const words = buildWords(SCRIPT);
const idx = (needle: string) => words.findIndex((w) => w.text.toLowerCase().startsWith(needle));

// Lo que propondría el modelo: la palabra donde empieza cada idea.
const proposal: Proposal[] = [
  ["s1", "b1", "grabación"],
  ["s1", "b2", "horizontal"],
  ["s2", "b3", "pdf"],
  ["s2", "b4", "clips"],
  ["s3", "b5", "bullet"],
  ["s3", "b6", "colores"],
  ["s3", "b7", "mini"],
].map(([slideId, bulletId, w]) => {
  const i = idx(w);
  return { slideId, bulletId, wordIndexStart: i, wordIndexEnd: i };
});

const bullets = slides.flatMap((s) => s.bullets);
const { cues } = resolveCues(bullets, words, proposal);

const at = (needle: string) => words[idx(needle)].start;

export const DEMO_TALK: Talk = {
  slug: "charla-demo",
  title: "Tu charla sigue sonando",
  speaker: "Ana, speaker de un meetup",
  event: brand.name,
  brand,
  slides,
  words,
  cues,
  clips: [
    { id: "c1", title: "Nadie ve tu charla", hook: "¿Por qué casi nadie ve las charlas que damos?", start: 0, end: at("lo") - 0.2 },
    { id: "c2", title: "Ya tienes lo necesario", hook: "Con el PDF y el audio del celular basta", start: at("lo") - 0.2, end: at("cada") - 0.2 },
    { id: "c3", title: "Cada bullet a tiempo", hook: "Cada bullet aparece justo cuando lo dices", start: at("cada") - 0.2, end: words[words.length - 1].end + 0.6 },
  ],
  carousel: [
    "Tu charla sigue sonando",
    "La grabación llega tarde (o nunca)",
    "Ya tienes el PDF y el audio",
    "Clips verticales con subtítulos",
    "Cada bullet, en su palabra",
    "Tu marca en todo",
    "Un enlace para compartir",
  ],
};

// Charla real: transcripción de Amazon Transcribe + slide-sync propuesto por Bedrock
// y validado por el código. Se genera con scripts/build-demo-talk.ts.
export const AGENTCORE_TALK = agentcore as unknown as Talk;

export const TALKS: Talk[] = [AGENTCORE_TALK, DEMO_TALK];

export function getTalk(slug: string): Talk | null {
  return TALKS.find((t) => t.slug === slug) ?? null;
}
