import { test } from "node:test";
import assert from "node:assert/strict";
import {
  TALK_ID,
  buildManifest,
  checkFile,
  checkStoredObject,
  newTalkId,
  normalizeFileName,
  parseSlidesText,
  planUploads,
  randomSuffix,
  referencedKeys,
  slugify,
  validateManifest,
  type Brand,
  type SubmitInput,
} from "../lib/manifest.ts";
import { TALK_ID as PIPELINE_TALK_ID } from "../pipeline/src/talk-builder.ts";

const BRAND: Brand = {
  name: "AWS AI User Group Argentina",
  colors: { bg: "#0b1320", fg: "#e7e4df", accent: "#fc9c0c", muted: "#61696f" },
  fonts: { heading: "system-ui", body: "system-ui" },
  radius: 10,
};

const ID = "como-construir-un-agente-ab12cd";

const input = (over: Partial<SubmitInput> = {}): SubmitInput => ({
  title: "Cómo construir un agente",
  event: "Meetup #2",
  audioKey: `raw/${ID}/charla.mp4`,
  slidesText: "Qué es AgentCore\n- Runtime\n- Gateway\n\nCómo lo usamos\n- Un agente por API",
  speakers: [{ name: "Matías Santoro", handle: "@matias" }],
  accent: "#3366FF",
  ...over,
});

// ---------- talkId ----------

test("TALK_ID es el mismo que usa el pipeline", () => {
  assert.equal(TALK_ID.source, PIPELINE_TALK_ID.source);
});

test("slugify quita tildes y símbolos y corta en 50", () => {
  assert.equal(slugify("Cómo construir un agente: ¡AgentCore!"), "como-construir-un-agente-agentcore");
  assert.equal(slugify("   "), "");
  assert.ok(slugify("a".repeat(80)).length <= 50);
  assert.equal(slugify(`${"ab-".repeat(30)}`).endsWith("-"), false);
});

test("newTalkId cumple TALK_ID, lleva sufijo aleatorio y tiene respaldo sin título", () => {
  const id = newTalkId("Cómo construir un agente");
  assert.match(id, TALK_ID);
  assert.match(id, /^como-construir-un-agente-[a-z0-9]{6}$/);
  assert.equal(newTalkId("¿?", "abc123"), "charla-abc123");
  assert.match(newTalkId("x".repeat(200)), TALK_ID);
  assert.notEqual(randomSuffix(), randomSuffix());
});

// ---------- nombres de archivo ----------

test("normalizeFileName: sin carpetas, sin tildes, minúsculas, extensión conservada", () => {
  assert.equal(normalizeFileName("Charla Final (v2).MP4"), "charla-final-v2.mp4");
  assert.equal(normalizeFileName("C:\\fakepath\\Presentación ñandú.pdf"), "presentacion-nandu.pdf");
  assert.equal(normalizeFileName("../../etc/passwd"), "passwd");
  assert.equal(normalizeFileName("..mp3"), "archivo.mp3");
  assert.equal(normalizeFileName("foto 😀.JPeG"), "foto.jpeg");
  assert.ok(normalizeFileName(`${"a".repeat(300)}.m4a`).length <= 84);
});

// ---------- archivos ----------

test("checkFile acepta los tipos de cada rol y rechaza el resto con el motivo", () => {
  assert.deepEqual(checkFile({ role: "media", name: "a.m4a", type: "audio/x-m4a", size: 10 }), { contentType: "audio/mp4" });
  assert.deepEqual(checkFile({ role: "media", name: "a.mp3", type: "", size: 10 }), { contentType: "audio/mpeg" });
  assert.deepEqual(checkFile({ role: "speaker-2", name: "f.webp", type: "image/webp", size: 10 }), { contentType: "image/webp" });
  const wav = checkFile({ role: "media", name: "a.wav", type: "audio/wav", size: 10 });
  assert.ok("message" in wav && /MP4, M4A o MP3/.test(wav.message));
  const fake = checkFile({ role: "slidesPdf", name: "s.pdf", type: "image/png", size: 10 });
  assert.ok("message" in fake && /no coincide/.test(fake.message));
  const gif = checkFile({ role: "speaker-0", name: "f.gif", type: "image/gif", size: 10 });
  assert.ok("message" in gif);
  assert.ok("message" in checkFile({ role: "speaker-3", name: "f.png", type: "image/png", size: 10 }));
  assert.ok("message" in checkFile({ role: "media", name: "a.mp4", type: "video/mp4", size: 0 }));
});

test("checkFile limita el tamaño: video 2 GB, PDF 50 MB, foto 10 MB", () => {
  const MB = 1024 * 1024;
  assert.ok(!("message" in checkFile({ role: "media", name: "a.mp4", type: "video/mp4", size: 2048 * MB })));
  assert.ok("message" in checkFile({ role: "media", name: "a.mp4", type: "video/mp4", size: 2048 * MB + 1 }));
  assert.ok("message" in checkFile({ role: "slidesPdf", name: "s.pdf", type: "application/pdf", size: 50 * MB + 1 }));
  assert.ok("message" in checkFile({ role: "speaker-0", name: "f.png", type: "image/png", size: 10 * MB + 1 }));
});

test("planUploads arma claves raw/<talkId>/ sin choques y exige el video o audio", () => {
  const { uploads, errors } = planUploads(ID, [
    { role: "media", name: "Charla.mp4", type: "video/mp4", size: 100 },
    { role: "slidesPdf", name: "slides.pdf", type: "application/pdf", size: 100 },
    { role: "speaker-0", name: "foto.jpg", type: "image/jpeg", size: 100 },
    { role: "speaker-1", name: "Foto.JPG", type: "image/jpeg", size: 100 },
  ]);
  assert.deepEqual(errors, []);
  assert.deepEqual(
    uploads.map((u) => [u.role, u.key, u.contentType]),
    [
      ["media", `raw/${ID}/charla.mp4`, "video/mp4"],
      ["slidesPdf", `raw/${ID}/slides.pdf`, "application/pdf"],
      ["speaker-0", `raw/${ID}/foto.jpg`, "image/jpeg"],
      ["speaker-1", `raw/${ID}/foto-2.jpg`, "image/jpeg"],
    ],
  );

  const noMedia = planUploads(ID, [{ role: "slidesPdf", name: "s.pdf", type: "application/pdf", size: 1 }]);
  assert.ok(noMedia.errors.some((e) => e.field === "media"));
  const dup = planUploads(ID, [
    { role: "media", name: "a.mp4", type: "video/mp4", size: 1 },
    { role: "media", name: "b.mp4", type: "video/mp4", size: 1 },
  ]);
  assert.ok(dup.errors.some((e) => /repetido/.test(e.message)));
  assert.ok(planUploads("Mal ID", []).errors.some((e) => e.field === "talkId"));
  assert.ok(planUploads(ID, undefined as never).errors.some((e) => e.field === "files"));
});

// ---------- textarea de slides ----------

test("parseSlidesText: bloques por línea en blanco, título y bullets con guion", () => {
  const { slides, warnings } = parseSlidesText("Uno\n- a\n- b\n\n\n# Dos\r\n* c\r\n•  d\n");
  assert.deepEqual(slides, [
    { title: "Uno", bullets: ["a", "b"] },
    { title: "Dos", bullets: ["c", "d"] },
  ]);
  assert.deepEqual(warnings, []);
});

test("parseSlidesText avisa las líneas sin guion y la slide sin título", () => {
  const { slides, warnings } = parseSlidesText("Título\nsin guion\n\n- bullet suelto");
  assert.deepEqual(slides, [
    { title: "Título", bullets: ["sin guion"] },
    { title: "", bullets: ["bullet suelto"] },
  ]);
  assert.equal(warnings.length, 2);
  assert.deepEqual(parseSlidesText("  \n\n ").slides, []);
  assert.deepEqual(parseSlidesText("Solo título").slides, [{ title: "Solo título", bullets: [] }]);
});

// ---------- manifiesto ----------

test("buildManifest arma el contrato 2 con ids s1, s1b1 y la marca con el acento elegido", () => {
  const m = buildManifest(ID, input(), BRAND);
  assert.equal(m.talkId, ID);
  assert.equal(m.language, "es-US");
  assert.equal(m.speaker, "Matías Santoro");
  assert.deepEqual(m.slides, [
    { id: "s1", title: "Qué es AgentCore", bullets: [{ id: "s1b1", text: "Runtime" }, { id: "s1b2", text: "Gateway" }] },
    { id: "s2", title: "Cómo lo usamos", bullets: [{ id: "s2b1", text: "Un agente por API" }] },
  ]);
  assert.equal(m.brand.colors.accent, "#3366ff");
  assert.equal(m.brand.colors.bg, BRAND.colors.bg);
  assert.equal(m.brand.name, "Meetup #2");
  assert.equal(BRAND.colors.accent, "#fc9c0c", "no muta la marca base");
  assert.deepEqual(m.speakers, [{ name: "Matías Santoro", handle: "@matias" }]);
  assert.equal("slidesPdfKey" in m, false);
  assert.equal("outro" in m, false);
  assert.deepEqual(validateManifest(m), []);
});

test("buildManifest une ponentes, agrega PDF, fotos y cierre (4 s por defecto)", () => {
  const m = buildManifest(
    ID,
    input({
      slidesPdfKey: `raw/${ID}/slides.pdf`,
      speakers: [
        { name: "Ana", imageKey: `raw/${ID}/ana.png` },
        { name: "Beto", handle: "" },
        { name: "Caro", handle: "@caro" },
      ],
      outro: { text: "Gracias", seconds: "" },
      language: "en-US",
    }),
    BRAND,
  );
  assert.equal(m.speaker, "Ana, Beto y Caro");
  assert.equal(m.slidesPdfKey, `raw/${ID}/slides.pdf`);
  assert.deepEqual(m.speakers, [{ name: "Ana", imageKey: `raw/${ID}/ana.png` }, { name: "Beto" }, { name: "Caro", handle: "@caro" }]);
  assert.deepEqual(m.outro, { text: "Gracias", seconds: 4 });
  assert.equal(m.language, "en-US");
  assert.deepEqual(validateManifest(m), []);
  assert.deepEqual(
    referencedKeys(m).map((r) => [r.field, r.kind]),
    [["audioKey", "media"], ["slidesPdfKey", "pdf"], ["speakers[0].imageKey", "photo"]],
  );
  assert.equal(buildManifest(ID, input({ speakers: [{ name: "A" }, { name: "B" }] }), BRAND).speaker, "A y B");
  assert.equal(buildManifest(ID, input({ outro: { text: "   " } }), BRAND).outro, undefined);
});

const fields = (i: Partial<SubmitInput>, id = ID) => validateManifest(buildManifest(id, input(i), BRAND)).map((e) => e.field);

test("validateManifest: campos obligatorios", () => {
  assert.deepEqual(fields({ title: " ", event: "" }), ["title", "event"]);
  assert.ok(fields({ audioKey: "" }).includes("audioKey"));
  assert.ok(fields({ slidesText: "" }).includes("slides"));
  assert.ok(fields({}, "Mal ID").includes("talkId"));
  assert.ok(fields({ language: "fr-FR" }).includes("language"));
});

test("validateManifest: las claves tienen que estar en raw/<talkId>/ y con el tipo correcto", () => {
  assert.ok(fields({ audioKey: "jobs/x/charla.mp4" }).includes("audioKey"));
  assert.ok(fields({ audioKey: `raw/otro-id/charla.mp4` }).includes("audioKey"));
  assert.ok(fields({ audioKey: `raw/${ID}/../otro/charla.mp4` }).includes("audioKey"));
  assert.ok(fields({ audioKey: `raw/${ID}/charla.wav` }).includes("audioKey"));
  assert.ok(fields({ slidesPdfKey: `raw/${ID}/slides.pptx` }).includes("slidesPdfKey"));
  assert.ok(fields({ slidesPdfKey: `talks/slides.pdf` }).includes("slidesPdfKey"));
});

test("validateManifest: hasta 3 ponentes, con nombre, foto PNG/JPG/WebP y handle sin espacios", () => {
  assert.ok(fields({ speakers: [] }).includes("speakers"));
  assert.ok(fields({ speakers: [{ name: "A" }, { name: "B" }, { name: "C" }, { name: "D" }] }).includes("speakers"));
  assert.deepEqual(fields({ speakers: [{ name: "A" }, { name: " ", handle: "@b" }] }), ["speakers[1].name"]);
  assert.deepEqual(fields({ speakers: [{ name: "A", imageKey: `raw/${ID}/a.gif` }] }), ["speakers[0].imageKey"]);
  assert.deepEqual(fields({ speakers: [{ name: "A", imageKey: `raw/otro/a.png` }] }), ["speakers[0].imageKey"]);
  assert.deepEqual(fields({ speakers: [{ name: "A", handle: "con espacio" }] }), ["speakers[0].handle"]);
  assert.deepEqual(fields({ speakers: [{ name: "A", handle: "sin_arroba.ok" }] }), []);
});

test("validateManifest: cada slide con título y al menos un bullet", () => {
  assert.deepEqual(fields({ slidesText: "Uno\n- a\n\nDos" }), ["slides[1].bullets"]);
  assert.deepEqual(fields({ slidesText: "- sin título" }), ["slides[0].title"]);
  assert.deepEqual(fields({ slidesText: `Uno\n- ${"x".repeat(301)}` }), ["slides[0].bullets[0]"]);
});

test("validateManifest: cierre con segundos > 0 (máximo 30) y acento hex", () => {
  assert.deepEqual(fields({ outro: { text: "Chau", seconds: 0 } }), ["outro.seconds"]);
  assert.deepEqual(fields({ outro: { text: "Chau", seconds: -2 } }), ["outro.seconds"]);
  assert.deepEqual(fields({ outro: { text: "Chau", seconds: "abc" } }), ["outro.seconds"]);
  assert.deepEqual(fields({ outro: { text: "Chau", seconds: 31 } }), ["outro.seconds"]);
  assert.deepEqual(fields({ outro: { text: "Chau", seconds: "2.5" } }), []);
  assert.deepEqual(fields({ accent: "naranja" }), ["brand.colors.accent"]);
  assert.deepEqual(fields({ accent: "" }), [], "sin acento usa el de la marca base");
});

test("checkStoredObject revisa el tamaño real que devolvió HeadObject", () => {
  assert.equal(checkStoredObject("photo", 1000, "x"), null);
  assert.equal(checkStoredObject("photo", 0, "x")?.field, "x");
  assert.match(checkStoredObject("pdf", 60 * 1024 * 1024, "slidesPdfKey")!.message, /máximo/);
});

test("buildManifest usa el MP4 también como videoKey (fondo de los clips); un M4A no lleva videoKey", () => {
  const mp4 = buildManifest(ID, input({ audioKey: `raw/${ID}/charla.mp4` }), BRAND);
  assert.equal(mp4.videoKey, `raw/${ID}/charla.mp4`);
  assert.deepEqual(validateManifest(mp4), []);
  const m4a = buildManifest(ID, input({ audioKey: `raw/${ID}/charla.m4a` }), BRAND);
  assert.equal("videoKey" in m4a, false);
  const fuera = { ...mp4, videoKey: "raw/otra-charla/charla.mp4" };
  assert.equal(validateManifest(fuera)[0]?.field, "videoKey");
});

test("parseSlidesText lee la página del PDF con [p. N] al final del título", () => {
  const { slides } = parseSlidesText("Intro [p. 2]\n- uno\n\nCierre [pág. 7]\n- dos\n\nSin marca\n- tres");
  assert.deepEqual(slides.map((s) => [s.title, s.page]), [["Intro", 2], ["Cierre", 7], ["Sin marca", undefined]]);
});

test("buildManifest pone slides[].page solo con PDF: marcas si hay, si no el orden", () => {
  const pdfKey = `raw/${ID}/slides.pdf`;
  const conMarcas = buildManifest(ID, input({ slidesPdfKey: pdfKey, slidesText: "A [p. 3]\n- x\n\nB [p. 5]\n- y" }), BRAND);
  assert.deepEqual(conMarcas.slides.map((s) => s.page), [3, 5]);
  assert.deepEqual(validateManifest(conMarcas), []);
  const sinMarcas = buildManifest(ID, input({ slidesPdfKey: pdfKey, slidesText: "A\n- x\n\nB\n- y" }), BRAND);
  assert.deepEqual(sinMarcas.slides.map((s) => s.page), [1, 2]);
  const sinPdf = buildManifest(ID, input({ slidesText: "A [p. 3]\n- x" }), BRAND);
  assert.equal("page" in sinPdf.slides[0], false);
  const mala = { ...conMarcas, slides: [{ ...conMarcas.slides[0], page: 0 }] };
  assert.equal(validateManifest(mala)[0]?.field, "slides[0].page");
  const sinPdfConPagina = { ...sinPdf, slides: [{ ...sinPdf.slides[0], page: 2 }] };
  assert.equal(validateManifest(sinPdfConPagina)[0]?.field, "slides[0].page");
});
