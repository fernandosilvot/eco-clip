import { test } from "node:test";
import assert from "node:assert/strict";
import { wordsFromTranscribe, validate, resolveCues, captionGroups, type Bullet } from "../lib/slidesync.ts";

const items = [
  { type: "pronunciation", start_time: "0.0", end_time: "0.4", alternatives: [{ content: "Hola" }] },
  { type: "punctuation", alternatives: [{ content: "," }] },
  { type: "pronunciation", start_time: "0.5", end_time: "0.9", alternatives: [{ content: "mundo" }] },
  { type: "punctuation", alternatives: [{ content: "." }] },
  { type: "pronunciation", start_time: "2.0", end_time: "2.3", alternatives: [{ content: "Primer" }] },
  { type: "pronunciation", start_time: "2.4", end_time: "2.8", alternatives: [{ content: "punto" }] },
];
const bullets: Bullet[] = [
  { slideId: "s1", bulletId: "b1", text: "Saludo" },
  { slideId: "s1", bulletId: "b2", text: "Primer punto" },
];

test("la puntuación se pega a la palabra anterior", () => {
  const w = wordsFromTranscribe(items);
  assert.equal(w.length, 4);
  assert.equal(w[0].text, "Hola,");
  assert.equal(w[1].text, "mundo.");
  assert.equal(w[2].start, 2.0);
});

test("una propuesta válida se respeta", () => {
  const w = wordsFromTranscribe(items);
  const { cues, errors } = resolveCues(bullets, w, [
    { slideId: "s1", bulletId: "b1", wordIndexStart: 0, wordIndexEnd: 1 },
    { slideId: "s1", bulletId: "b2", wordIndexStart: 2, wordIndexEnd: 3 },
  ]);
  assert.deepEqual(errors, []);
  assert.equal(cues[1].at, 2.0);
  assert.equal(cues[1].source, "model");
});

test("validate() sigue rechazando índices no monótonos o fuera de rango", () => {
  const w = wordsFromTranscribe(items);
  assert.ok(validate(bullets, [
    { slideId: "s1", bulletId: "b1", wordIndexStart: 3, wordIndexEnd: 3 },
    { slideId: "s1", bulletId: "b2", wordIndexStart: 1, wordIndexEnd: 1 },
  ], w.length).some((e) => e.includes("monótono")));
  assert.ok(validate(bullets, [
    { slideId: "s1", bulletId: "b1", wordIndexStart: 0, wordIndexEnd: 0 },
    { slideId: "s1", bulletId: "b2", wordIndexStart: 99, wordIndexEnd: 99 },
  ], w.length).some((e) => e.includes("fuera de rango")));
});

// 20 palabras, una por segundo, para probar la reparación bullet por bullet.
const long = Array.from({ length: 20 }, (_, i) => ({ text: `p${i}`, start: i, end: i + 0.5 }));
const five: Bullet[] = ["a", "b", "c", "d", "e"].map((id) => ({ slideId: "s1", bulletId: id, text: id }));
const prop = (...starts: Array<number | undefined>) =>
  five.flatMap((b, i) =>
    starts[i] === undefined ? [] : [{ slideId: b.slideId, bulletId: b.bulletId, wordIndexStart: starts[i]!, wordIndexEnd: starts[i]! + 1 }],
  );

test("un índice fuera de rango solo repara ese bullet y respeta los demás", () => {
  const { cues, errors } = resolveCues(five, long, prop(1, 5, 99, 12, 16));
  assert.deepEqual(cues.map((c) => c.source), ["model", "model", "fallback", "model", "model"]);
  assert.equal(cues[0].wordIndex, 1);
  assert.equal(cues[3].wordIndex, 12);
  // El reparado cae entre sus vecinos: entre 5 y 12.
  assert.ok(cues[2].wordIndex >= 5 && cues[2].wordIndex <= 12);
  assert.ok(errors.some((e) => e.includes("s1/c")));
});

test("un solo bullet descolocado no tira abajo a los que le siguen", () => {
  // El bullet "b" se pasó al final (18) y rompe el orden; a, c, d y e están bien.
  const { cues, errors } = resolveCues(five, long, prop(2, 18, 6, 9, 13));
  assert.deepEqual(cues.map((c) => c.source), ["model", "fallback", "model", "model", "model"]);
  assert.ok(cues[1].wordIndex >= 2 && cues[1].wordIndex <= 6);
  assert.ok(errors.some((e) => e.includes("fuera de orden")));
});

test("un bullet que falta se reparte y la propuesta con ids en otro orden se acepta", () => {
  const faltante = resolveCues(five, long, prop(0, 4, undefined, 10, 15));
  assert.deepEqual(faltante.cues.map((c) => c.source), ["model", "model", "fallback", "model", "model"]);
  assert.ok(faltante.errors.some((e) => e.includes("falta el bullet s1/c")));
  const desordenada = resolveCues(five, long, prop(0, 4, 8, 10, 15).reverse());
  assert.ok(desordenada.cues.every((c) => c.source === "model"));
  assert.deepEqual(desordenada.cues.map((c) => c.wordIndex), [0, 4, 8, 10, 15]);
});

test("los bullets reparados antes del primero y después del último quedan en orden", () => {
  const { cues } = resolveCues(five, long, prop(99, 99, 8, 99, 99));
  assert.deepEqual(cues.map((c) => c.source), ["fallback", "fallback", "model", "fallback", "fallback"]);
  const idx = cues.map((c) => c.wordIndex);
  assert.deepEqual([...idx].sort((x, y) => x - y), idx);
  assert.ok(idx.every((i) => i >= 0 && i < long.length));
});

test("si ningún bullet es válido, todo cae al reparto uniforme", () => {
  const { cues } = resolveCues(five, long, prop(99, 98, 97, 96, 95));
  assert.ok(cues.every((c) => c.source === "fallback"));
  assert.deepEqual(cues.map((c) => c.wordIndex), [0, 4, 8, 12, 16]);
});

test("ids inventados se ignoran y se anotan", () => {
  const { cues, errors } = resolveCues(five, long, [
    ...prop(0, 3, 6, 9, 12),
    { slideId: "s9", bulletId: "zz", wordIndexStart: 1, wordIndexEnd: 2 },
  ]);
  assert.ok(cues.every((c) => c.source === "model"));
  assert.ok(errors.some((e) => e.includes("s9/zz")));
});

test("sin propuesta, se reparte por tiempo", () => {
  const w = wordsFromTranscribe(items);
  const { cues } = resolveCues(bullets, w, null);
  assert.equal(cues[0].wordIndex, 0);
  assert.equal(cues[1].wordIndex, 2);
});

test("los subtítulos cortan por puntuación y pausas", () => {
  const groups = captionGroups(wordsFromTranscribe(items));
  assert.deepEqual(groups.map((g) => g.map((x) => x.text).join(" ")), ["Hola, mundo.", "Primer punto"]);
});
