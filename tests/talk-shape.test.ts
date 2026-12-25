import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { asTalk } from "../lib/talk-shape.ts";

const demo = JSON.parse(readFileSync(new URL("../data/charla-agentcore.json", import.meta.url), "utf8"));
const clone = () => structuredClone(demo);

test("asTalk: la charla demo (contrato 4) pasa tal cual", () => {
  const t = asTalk(clone(), "charla-agentcore");
  assert.ok(t);
  assert.equal(t.title, demo.title);
  assert.equal(t.words.length, demo.words.length);
  assert.equal(t.clips[0].file, demo.clips[0].file);
  assert.equal(t.videoUrl, demo.videoUrl);
});

test("asTalk: el slug del archivo tiene que coincidir con el de la URL", () => {
  assert.equal(asTalk(clone(), "otra-charla"), null);
});

test("asTalk: le falta algo que usa el reproductor → null", () => {
  for (const mutate of [
    (d: any) => (d.words = []),
    (d: any) => (d.slides = []),
    (d: any) => (d.clips = []),
    (d: any) => delete d.title,
    (d: any) => (d.brand.colors.accent = "red"),
    (d: any) => (d.brand.fonts.body = "x; background:url(javascript:alert(1))"),
    (d: any) => (d.clips[0].end = d.clips[0].start),
    (d: any) => (d.words[0].start = "0"),
  ]) {
    const d = clone();
    mutate(d);
    assert.equal(asTalk(d, "charla-agentcore"), null);
  }
  assert.equal(asTalk(null, "x"), null);
  assert.equal(asTalk([], "x"), null);
});

test("asTalk: medios solo con rutas propias o https", () => {
  const d = clone();
  d.videoUrl = "javascript:alert(1)";
  d.audioUrl = "https://cdn.example.com/a.mp3";
  d.clips[0].file = "//evil.example.com/x.mp4";
  d.clips[1].fileKey = "renders/charla-agentcore/c2.mp4";
  const t = asTalk(d, "charla-agentcore")!;
  assert.equal(t.videoUrl, undefined);
  assert.equal(t.audioUrl, "https://cdn.example.com/a.mp3");
  assert.equal(t.clips[0].file, undefined);
  assert.equal(t.clips[1].fileKey, "renders/charla-agentcore/c2.mp4");
});
