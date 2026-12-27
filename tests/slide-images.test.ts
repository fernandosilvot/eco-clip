import { test } from "node:test";
import assert from "node:assert/strict";
import { pagesFor, scaleFor, slideImageKey, withSlideImages } from "../pipeline/src/slide-images.ts";
import type { Manifest } from "../pipeline/src/talk-builder.ts";

test("sin page, cada diapositiva es la página de su orden", () => {
  assert.deepEqual(pagesFor([{ id: "s1" }, { id: "s2" }], 2), [{ slideId: "s1", page: 1 }, { slideId: "s2", page: 2 }]);
});

test("page elige la página cuando el PDF tiene otras", () => {
  assert.deepEqual(pagesFor([{ id: "s1", page: 1 }, { id: "s3", page: 3 }], 10), [{ slideId: "s1", page: 1 }, { slideId: "s3", page: 3 }]);
});

test("si no se sabe qué página es, falla en vez de adivinar", () => {
  assert.throws(() => pagesFor([{ id: "s1", page: 1 }, { id: "s3" }], 10), /slides\[\]\.page en s3/);
  for (const page of [0, 11, 1.5]) assert.throws(() => pagesFor([{ id: "s1", page }], 10), /pide la página/);
});

test("la imagen que ya viene en el manifiesto manda", () => {
  assert.deepEqual(pagesFor([{ id: "s1", imageKey: "raw/x/a.png" }, { id: "s2", page: 2 }], 5), [{ slideId: "s2", page: 2 }]);
  const manifest = { slides: [{ id: "s1", title: "", bullets: [], imageKey: "raw/x/a.png" }, { id: "s2", title: "", bullets: [] }] } as unknown as Manifest;
  const out = withSlideImages(manifest, { s1: "raw/x/otra.png", s2: slideImageKey("x", 2) });
  assert.deepEqual(out.slides.map((s) => s.imageKey), ["raw/x/a.png", "raw/x/slides/page-002.png"]);
  assert.deepEqual(withSlideImages(manifest), manifest);
});

test("la página entra entera en el lado máximo", () => {
  assert.equal(scaleFor({ originalWidth: 960, originalHeight: 540 }, 1920), 2);
  assert.equal(scaleFor({ originalWidth: 540, originalHeight: 960 }, 1920), 2);
});
