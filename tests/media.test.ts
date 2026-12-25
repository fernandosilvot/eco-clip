import { test } from "node:test";
import assert from "node:assert/strict";
import { clipDownloadHref, clipSrc, isRenderKey } from "../lib/media.ts";

test("acepta solo claves de renders del pipeline", () => {
  assert.equal(isRenderKey("renders/charla-agentcore/c1.mp4"), true);
  assert.equal(isRenderKey("raw/charla-agentcore/muestra-2min.m4a"), false);
  assert.equal(isRenderKey("talks/charla-agentcore.json"), false);
  assert.equal(isRenderKey("renders/../raw/x.mp4"), false);
  assert.equal(isRenderKey("renders/a/b/c.mp4"), false);
  assert.equal(isRenderKey("renders/a/c1.mov"), false);
  assert.equal(isRenderKey(undefined), false);
});

test("file (URL) tiene prioridad sobre fileKey", () => {
  assert.equal(clipSrc({ file: "/media/clips/c1.mp4", fileKey: "renders/t/c1.mp4" }), "/media/clips/c1.mp4");
});

test("fileKey válido va por /api/media", () => {
  assert.equal(clipSrc({ fileKey: "renders/t/c1.mp4" }), "/api/media?key=renders%2Ft%2Fc1.mp4");
});

test("sin file ni fileKey válido, no hay MP4 (se muestra la vista previa)", () => {
  assert.equal(clipSrc({}), undefined);
  assert.equal(clipSrc({ fileKey: "raw/t/fuente.mp4" }), undefined);
});

test("la descarga de /api/media pide attachment; una URL pública queda igual", () => {
  assert.equal(clipDownloadHref("/api/media?key=renders%2Ft%2Fc1.mp4"), "/api/media?key=renders%2Ft%2Fc1.mp4&download=1");
  assert.equal(clipDownloadHref("/media/clips/c1.mp4"), "/media/clips/c1.mp4");
});
