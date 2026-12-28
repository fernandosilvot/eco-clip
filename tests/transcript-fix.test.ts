import { test } from "node:test";
import assert from "node:assert/strict";
import { applyEdits, batches, fixTranscript, type Transcript } from "../pipeline/src/transcript-fix.ts";
import { buildTalk, type Manifest } from "../pipeline/src/talk-builder.ts";

const word = (content: string, i: number) => ({
  id: i,
  type: "pronunciation",
  start_time: (i * 0.5).toFixed(3),
  end_time: (i * 0.5 + 0.4).toFixed(3),
  speaker_label: "spk_0",
  alternatives: [{ confidence: "0.9", content }],
});
const punct = (content: string) => ({ type: "punctuation", alternatives: [{ confidence: "0.0", content }] });

// 0:hoy 1:vemos 2:agent 3:cor, 4:bedroc 5:y 6:ese 7:tres 8:con 9:15 10:clientes.
const WORDS = ["hoy", "vemos", "agent", "cor", "bedroc", "y", "ese", "tres", "con", "15", "clientes"].map(word);
const ITEMS = [...WORDS.slice(0, 4), punct(","), ...WORDS.slice(4), punct(".")];
const transcript = (): Transcript => ({
  jobName: "prueba",
  results: { items: structuredClone(ITEMS), transcripts: [{ transcript: "" }], audio_segments: [{ id: 0 }] },
});

const MANIFEST: Manifest = {
  talkId: "prueba-1",
  title: "Agentes",
  speaker: "Ana",
  event: "Meetup",
  audioKey: "raw/prueba-1/audio.m4a",
  brand: {},
  slides: [{ id: "s1", title: "AgentCore", bullets: [{ id: "b1", text: "Amazon Bedrock y S3" }] }],
};

const reply = (v: unknown) => async () => ({
  text: typeof v === "string" ? v : JSON.stringify(v),
  latencyMs: 5,
  inputTokens: 10,
  outputTokens: 5,
});
const texts = (t: { results: Transcript["results"] }) => t.results.items.map((i) => i.alternatives[0].content);

test("aplica reemplazos y conserva la forma y los tiempos de Transcribe", async () => {
  const input = transcript();
  const out = await fixTranscript(
    MANIFEST,
    input,
    reply([
      { at: 2, count: 2, to: "AgentCore." },
      { at: 4, count: 1, to: "Bedrock" },
      { at: 6, count: 2, to: "S3" },
    ]),
    "m",
  );
  assert.deepEqual(texts(out), ["hoy", "vemos", "AgentCore", ",", "Bedrock", "y", "S3", "con", "15", "clientes", "."]);
  assert.equal(out.results.transcripts![0].transcript, "hoy vemos AgentCore, Bedrock y S3 con 15 clientes.");
  const merged = out.results.items[2];
  assert.equal(merged.start_time, "1.000");
  assert.equal(merged.end_time, "1.900");
  assert.equal(merged.speaker_label, "spk_0");
  assert.equal(out.jobName, "prueba");
  assert.equal(out.results.audio_segments, undefined);
  assert.equal(out.transcriptFix.edits.length, 3);
  assert.deepEqual(input, transcript(), "no modifica la entrada");
});

test("SlideSync acepta la transcripción corregida", async () => {
  const out = await fixTranscript(MANIFEST, transcript(), reply([{ at: 2, count: 2, to: "AgentCore" }]), "m");
  const talk = await buildTalk(MANIFEST, out.results.items, reply([{ slideId: "s1", bulletId: "b1", wordIndexStart: 2, wordIndexEnd: 3 }]), "m");
  assert.equal(talk.words[2].text, "AgentCore,");
  assert.equal(talk.cues[0].at, 1);
  assert.equal(talk.cues[0].source, "model");
});

test("si cambia la cantidad de palabras, reparte el tiempo sin salirse del tramo", () => {
  const out = applyEdits(ITEMS, [{ at: 4, count: 1, from: "bedroc", to: "Amazon Bedrock" }]);
  const [a, b] = out.slice(5, 7);
  assert.deepEqual([a.alternatives[0].content, b.alternatives[0].content], ["Amazon", "Bedrock"]);
  assert.equal(a.start_time, "2.000");
  assert.equal(a.end_time, b.start_time);
  assert.equal(b.end_time, "2.400");
});

test("descarta propuestas inválidas y deja anotado el motivo", async () => {
  const bad = [
    { at: 99, count: 1, to: "x" },
    { at: 0, count: 9, to: "x" },
    { at: 1.5, count: 1, to: "x" },
    null,
    { at: 0, count: 1, to: "  " },
    { at: 1, count: 1, to: "jamás" },
    { at: 9, count: 1, to: "16" },
    { at: 0, count: 1, to: "hoy en día sí" },
    { at: 2, count: 2, to: "AgentCore" },
    { at: 3, count: 2, to: "core Bedrock" },
  ];
  const out = await fixTranscript(MANIFEST, transcript(), reply(bad), "m");
  assert.deepEqual(out.transcriptFix.edits.map((e) => e.to), ["AgentCore"]);
  assert.equal(out.transcriptFix.rejected.length, bad.length - 1);
});

test("no toca las palabras de corrections ni startAfter", async () => {
  const manifest: Manifest = { ...MANIFEST, startAfter: "vemos", corrections: [[["agent", "cor"], "AgentCore"]] };
  const out = await fixTranscript(manifest, transcript(), reply([{ at: 1, count: 1, to: "vemoss" }, { at: 3, count: 1, to: "core" }]), "m");
  assert.equal(out.transcriptFix.edits.length, 0);
  const talk = await buildTalk(manifest, out.results.items, reply("[]"), "m");
  assert.equal(talk.words[0].text, "AgentCore,");
});

test("si el modelo reescribe el tramo entero, no se acepta nada", async () => {
  const items = Array.from({ length: 40 }, (_, i) => word("palabra", i));
  const rewrite = items.slice(0, 13).map((_, at) => ({ at, count: 1, to: "palabras" }));
  const out = await fixTranscript(MANIFEST, { results: { items } }, reply(rewrite), "m");
  assert.deepEqual(out.results.items, items);
  assert.match(out.transcriptFix.rejected.at(-1)!, /quiso cambiar/);
});

test("si el modelo falla o no responde JSON, queda la transcripción original", async () => {
  for (const propose of [async () => { throw new Error("throttled"); }, reply("no sé")]) {
    const out = await fixTranscript(MANIFEST, transcript(), propose, "m");
    assert.deepEqual(out.results.items, ITEMS);
    assert.equal(out.transcriptFix.errors.length, 1);
  }
});

test("una charla larga va por tramos y un tramo que falla no afecta a los demás", async () => {
  const items = Array.from({ length: 1500 }, (_, i) => word(i % 100 === 50 ? "bedroc" : "palabra", i));
  let calls = 0;
  const out = await fixTranscript(
    MANIFEST,
    { results: { items } },
    async (prompt) => {
      calls++;
      const found = [...prompt.matchAll(/(\d+):bedroc/g)].map((m) => ({ at: Number(m[1]), count: 1, to: "Bedrock" }));
      if (found[0].at === 650) throw new Error("throttled");
      return { text: JSON.stringify(found), latencyMs: 1, inputTokens: 100, outputTokens: 10 };
    },
    "m",
  );
  assert.equal(calls, 3);
  assert.equal(out.transcriptFix.edits.length, 9);
  assert.equal(out.transcriptFix.errors.length, 1);
  assert.equal(out.transcriptFix.inputTokens, 200);
  assert.equal(out.results.items.length, 1500);
});

test("los tramos cubren todo y prefieren cortar en un fin de frase", () => {
  const words = Array.from({ length: 25 }, (_, i) => ({ tail: i === 7 ? "." : "" }));
  assert.deepEqual(batches(words, 10, 5), [[0, 8], [8, 18], [18, 25]]);
  assert.deepEqual(batches([], 10, 5), []);
});
