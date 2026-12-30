import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTalk, applyCorrections, trimStart, parseProposal, voicesFrom, type Manifest } from "../pipeline/src/talk-builder.ts";

const item = (content: string, start: number) => ({
  type: "pronunciation",
  start_time: String(start),
  end_time: String(start + 0.4),
  alternatives: [{ content }],
});

// "bueno arrancar. hablamos de asian core y después pasa una más con las apis"
const ITEMS = [
  item("bueno", 0),
  item("arrancar", 0.5),
  { type: "punctuation", alternatives: [{ content: "." }] },
  ...["hablamos", "de", "asian", "core", "y", "después", "pasa", "una", "más", "con", "las", "apis"].map((w, i) =>
    item(w, 1 + i * 2),
  ),
];

const MANIFEST: Manifest = {
  talkId: "prueba-1",
  title: "Prueba",
  speaker: "Ana",
  event: "Meetup",
  audioKey: "raw/prueba-1/audio.m4a",
  startAfter: "arrancar",
  corrections: [[["asian", "core"], "AgentCore"]],
  brand: { colors: {} },
  slides: [
    { id: "s1", title: "AgentCore", bullets: [{ id: "b1", text: "Qué es AgentCore" }] },
    { id: "s2", title: "Las APIs", bullets: [{ id: "b2", text: "Las APIs" }] },
  ],
};

const reply = (text: string) => async () => ({ text, latencyMs: 5, inputTokens: 10, outputTokens: 5 });

test("las voces de Transcribe se asignan a los ponentes", async () => {
  const labeled = [["spk_0", 0], ["spk_0", 0.5], ["spk_1", 1], ["spk_1", 5], ["spk_0", 6]].map(([speaker_label, t]) => ({
    ...item("x", t as number),
    speaker_label: speaker_label as string,
  }));
  const people = [{ name: "Ana" }, { name: "Luz" }];
  assert.deepEqual(voicesFrom(labeled, people).map((v) => [v.speaker, v.start, v.end]), [[0, 0, 0.9], [1, 1, 1.4], [1, 5, 5.4], [0, 6, 6.4]]);
  // El manifiesto puede corregir quién es cada voz.
  assert.equal(voicesFrom(labeled, [{ name: "Ana", voice: "spk_1" }, { name: "Luz" }])[0].speaker, 1);

  const talk = await buildTalk(
    { ...MANIFEST, speakers: [{ name: "Ana", voice: "spk_0" }], outro: { text: "Seguime" } },
    ITEMS.map((i) => ({ ...i, speaker_label: "spk_0" })),
    reply("nada"),
    "m",
  );
  assert.deepEqual(talk.speakers, [{ name: "Ana" }]);
  assert.equal(talk.voices?.[0].speaker, 0);
  assert.equal(talk.outro?.text, "Seguime");
  // Sin los campos nuevos, la charla sale como antes.
  const before = await buildTalk(MANIFEST, ITEMS, reply("nada"), "m");
  assert.ok(!("speakers" in before) && !("voices" in before) && !("outro" in before));
});

test("corrige términos y recorta la transición", () => {
  const words = ITEMS.filter((i) => i.type === "pronunciation").map((i) => ({
    text: i.alternatives[0].content,
    start: Number(i.start_time),
    end: Number(i.end_time),
  }));
  const { words: fixed, applied } = applyCorrections(words, MANIFEST.corrections);
  assert.equal(applied, 1);
  assert.ok(fixed.some((w) => w.text === "AgentCore"));
  assert.equal(trimStart(fixed, "arrancar")[0].text, "hablamos");
});

test("usa la propuesta del modelo cuando es válida", async () => {
  const talk = await buildTalk(
    MANIFEST,
    ITEMS,
    reply('Claro: [{"slideId":"s1","bulletId":"b1","wordIndexStart":2,"wordIndexEnd":3},{"slideId":"s2","bulletId":"b2","wordIndexStart":9,"wordIndexEnd":10}]'),
    "modelo-prueba",
  );
  assert.equal(talk.meta.slidesync.source, "model");
  assert.equal(talk.words[0].text, "hablamos");
  assert.equal(talk.cues[1].at, talk.words[9].start);
  assert.deepEqual(talk.slideStarts.map((s) => s.slideId), ["s1", "s2"]);
  // El tramo de s2 dura menos de 8 s: no sale clip.
  assert.equal(talk.clips.length, 1);
  assert.equal(talk.clips[0].end, talk.words[9].start);
});

test("si el modelo falla o responde mal, decide el fallback", async () => {
  const roto = await buildTalk(MANIFEST, ITEMS, reply("no sé"), "m");
  assert.equal(roto.meta.slidesync.source, "fallback");
  const caido = await buildTalk(MANIFEST, ITEMS, async () => { throw new Error("throttled"); }, "m");
  assert.equal(caido.meta.slidesync.source, "fallback");
  assert.match(caido.meta.slidesync.validationErrors[0], /throttled/);
});

test("si el modelo acierta un bullet y falla otro, source sigue siendo model y el error queda anotado", async () => {
  const talk = await buildTalk(
    MANIFEST,
    ITEMS,
    reply('[{"slideId":"s1","bulletId":"b1","wordIndexStart":2,"wordIndexEnd":3},{"slideId":"s2","bulletId":"b2","wordIndexStart":999,"wordIndexEnd":999}]'),
    "m",
  );
  assert.equal(talk.meta.slidesync.source, "model");
  assert.deepEqual(talk.cues.map((c) => c.source), ["model", "fallback"]);
  assert.ok(talk.meta.slidesync.validationErrors.some((e) => e.includes("s2/b2")));
});

test("rechaza talkId inseguro y JSON sin arreglo", async () => {
  await assert.rejects(buildTalk({ ...MANIFEST, talkId: "../x" }, ITEMS, reply("[]"), "m"));
  assert.equal(parseProposal("sin json"), null);
});
