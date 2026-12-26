import { MODELS, costUSD } from "./models";

// Supuesto: charla de 45 min, PDF de 25 slides, 8 clips de 30 s, reel de 60 s,
// carrusel de 10 slides y mini-sitio. Precios consultados el 14-12-2026; render de clips medido el 21-12-2026.
export const ASSUMPTIONS = {
  minutes: 45,
  script: { input: 70_000, output: 12_000 }, // guion + slide-sync (output incluye razonamiento)
  cheap: { input: 20_000, output: 4_000 }, // títulos, alt text, clasificación
};

const FIXED = [
  { item: "Amplify Gen 3, plan Basic (hosting y funciones de servidor)", usd: 0, note: "Plan gratuito" },
  { item: "Amazon Transcribe batch", usd: ASSUMPTIONS.minutes * 0.006, note: "45 min × 0,006 USD" },
  // 8 clips medidos por Carli el 21-12 (Lambda x86, 2 GB, con video fuente y audio): docs/medicion-render.md.
  // El reel sigue siendo estimación: no se midió.
  { item: "HyperFrames en Lambda", usd: 0.083 + 0.08, note: "8 clips con video: 0,083 medido (x86, 2 GB) + reel de 1.800 frames ~0,08 estimado" },
  { item: "Step Functions standard", usd: 0.001, note: "~40 transiciones" },
  { item: "S3", usd: 0.02, note: "~600 MB más requests" },
];

export function scenario(scriptModel: string, cheapModel: string) {
  const s = costUSD(scriptModel, ASSUMPTIONS.script.input, ASSUMPTIONS.script.output);
  const c = costUSD(cheapModel, ASSUMPTIONS.cheap.input, ASSUMPTIONS.cheap.output);
  const rows = [
    ...FIXED,
    { item: `Bedrock guion: ${MODELS[scriptModel]?.label ?? scriptModel}`, usd: s, note: "70k in + 12k out" },
    { item: `Bedrock tareas baratas: ${MODELS[cheapModel]?.label ?? cheapModel}`, usd: c, note: "20k in + 4k out" },
  ];
  const known = rows.every((r) => r.usd != null);
  const total = rows.reduce((a, r) => a + (r.usd ?? 0), 0);
  return { rows, total, known };
}

export const SCENARIOS = [
  { name: "Por defecto: Nova 2 Lite (guion y tareas baratas)", script: "us.amazon.nova-2-lite-v1:0", cheap: "us.amazon.nova-2-lite-v1:0" },
  { name: "Solo Amazon: Ergo 1.0", script: "us.amazon.ergo-1.0", cheap: "us.amazon.ergo-1.0" },
  { name: "Claude: Sonnet 5.5 + Haiku 5.5 (bloqueado en la cuenta)", script: "us.anthropic.claude-sonnet-5-5", cheap: "us.anthropic.claude-haiku-5-5" },
  { name: "Mixto: Ergo 1.0 + Haiku 5.5 (Haiku bloqueado en la cuenta)", script: "us.amazon.ergo-1.0", cheap: "us.anthropic.claude-haiku-5-5" },
];
