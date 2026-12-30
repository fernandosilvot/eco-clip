import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildClipHtml,
  cutArgs,
  envelopeFrom,
  faceArgs,
  hasSlideImages,
  renderInput,
  withRenders,
  type RenderTalk,
} from "../pipeline/src/clip-project.ts";

const talk = JSON.parse(readFileSync(new URL("../data/charla-agentcore.json", import.meta.url), "utf8")) as RenderTalk;
const settings = { fps: 30, width: 1080, height: 1920, maxParallelChunks: 1 };
const video = { kind: "video", file: "assets/fuente.mp4" } as const;
const build = (t: RenderTalk, id = "c1", source: Parameters<typeof buildClipHtml>[3] = video) =>
  buildClipHtml(t, id, settings, source, "assets/gsap.min.js");

test("cada clip de la charla real sale con sus subtítulos y bullets dentro de la duración", () => {
  for (const clip of talk.clips) {
    const { html, durationS } = build(talk, clip.id);
    assert.ok(Math.abs(durationS - (clip.end - clip.start)) < 0.01);
    const cues = talk.cues.filter((c) => c.at >= clip.start && c.at < clip.end);
    assert.equal(html.match(/class="clip card"/g)?.length ?? 0, cues.length);
    assert.ok(html.includes('class="clip cap"'));
    for (const [, start, length] of html.matchAll(/data-start="([^"]+)" data-duration="([^"]+)"/g)) {
      assert.ok(Number(start) >= 0 && Number(start) + Number(length) <= durationS + 0.05, `${start}+${length}`);
    }
  }
});

test("el tamaño sale de la configuración y no se cargan scripts de internet", () => {
  const { html } = buildClipHtml(talk, "c1", { ...settings, width: 540, height: 960 }, video, "assets/gsap.min.js");
  assert.match(html, /data-width="540" data-height="960"/);
  assert.doesNotMatch(html, /https?:\/\//);
});

test("sin video usa el audio de la charla", () => {
  const { html } = build(talk, "c1", { kind: "audio", file: "assets/fuente.m4a" });
  assert.match(html, /<audio id="fuente" src="assets\/fuente.m4a"/);
  assert.doesNotMatch(html, /<video/);
});

test("los textos se escapan y una marca mal formada se rechaza", () => {
  const { html } = build({ ...talk, title: '</div><script>alert("x")</script>' });
  assert.doesNotMatch(html, /<script>alert/);
  const brand = (over: object) => ({ ...talk, brand: { ...talk.brand, ...over } }) as RenderTalk;
  assert.throws(() => build(brand({ colors: { ...talk.brand.colors, bg: "red}</style>" } })), /brand\.colors\.bg/);
  assert.throws(() => build(brand({ fonts: { ...talk.brand.fonts, body: "x;}</style>" } })), /brand\.fonts\.body/);
  assert.throws(() => build(talk, "no-existe"), /no tiene el clip/);
});

test("más bullets de los que entran pasan a otra página sin superponerse", () => {
  const clip = talk.clips[0];
  const cues = Array.from({ length: 8 }, (_, i) => ({ ...talk.cues[0], text: `b${i}`, at: clip.start + 1 + i }));
  const { html } = build({ ...talk, cues });
  const cards = [...html.matchAll(/class="clip card" style="top:([\d.]+)px" data-start="([\d.]+)" data-duration="([\d.]+)"/g)];
  assert.equal(cards.length, 8);
  assert.equal(cards[3][1], cards[0][1]);
  assert.ok(Number(cards[0][2]) + Number(cards[0][3]) <= Number(cards[3][2]) + 0.001);
});

const imaged = { ...talk, slides: talk.slides!.map((s) => ({ ...s, imageKey: `raw/t/${s.id}.png` })) };
const audio = { kind: "audio", file: "assets/fuente.m4a" } as const;

test("con imagen de cada diapositiva, va entera y quieta en su tramo", () => {
  assert.equal(hasSlideImages(talk, "c1"), false);
  assert.equal(hasSlideImages(imaged, "c1"), true);
  const { html } = buildClipHtml(imaged, "c1", settings, audio, "g.js", { slides: { s1: "assets/slide-s1.png" } });
  assert.match(html, /<img id="slide-0" class="clip frame" src="assets\/slide-s1.png" alt="" data-start="0" data-duration="39.411"/);
  assert.match(html, /\.frame\{[^}]*object-fit:contain/);
  assert.doesNotMatch(html, /<video/);
});

test("los ponentes salen de los datos; sin foto van las iniciales y solo se destaca a quien habla", () => {
  const start = talk.clips[0].start;
  const speakers = [{ name: "Ana Pérez", handle: "@ana" }, { name: "Luz" }];
  const voices = [
    { speaker: 0, start: start - 5, end: start + 10 },
    { speaker: 1, start: start + 10, end: start + 12 },
  ];
  const { html } = build({ ...talk, speakers, voices });
  assert.match(html, /class="clip face ini">AP</);
  assert.match(html, /class="clip face ini">L</);
  assert.ok(html.includes("const active = [[[0,10]],[[10,12]]];"));
  // Con dos personas y sin saber quién habla, no se adivina.
  assert.ok(build({ ...talk, speakers }).html.includes("const active = [];"));
  assert.ok(build({ ...talk, speakers: [speakers[0]] }).html.includes("const active = [[[0,39.411]]];"));
  assert.throws(() => build({ ...talk, speakers: Array(4).fill(speakers[1]) }), /hasta 3 ponentes/);
});

test("el cierre alarga el clip y lleva el texto y los usuarios de la charla", () => {
  const speakers = [{ name: "Ana", handle: "@ana<b>" }];
  const { html, durationS } = build({ ...talk, speakers, outro: { text: "Sígueme para más contenido", seconds: 3 } });
  assert.equal(durationS, 42.411);
  assert.match(html, /id="outro" class="clip outro" data-start="39.411" data-duration="3"/);
  assert.ok(html.includes("Sígueme para más contenido") && html.includes("@ana&lt;b&gt;"));
  assert.doesNotMatch(build(talk).html, /id="outro"/);
});

test("la cara se recorta en el mismo tramo y el volumen queda entre 0 y 1", () => {
  const args = faceArgs("in", "out", { start: 10, end: 25.5 }, 30, { x: 4, y: 8, size: 90 });
  assert.equal(args[args.indexOf("-ss") + 1], "10");
  assert.match(args.join(" "), /crop=90:90:4:8/);
  assert.throws(() => faceArgs("in", "out", { start: 0, end: 1 }, 30, { x: -1, y: 0, size: 9 }), /crop/);
  const pcm = Buffer.alloc(1600 * 2 * 2);
  for (let i = 1600; i < 3200; i++) pcm.writeInt16LE(i % 2 ? 9000 : -9000, i * 2);
  assert.deepEqual(envelopeFrom(pcm, 16000), [0, 1]);
});

test("ffmpeg recorta el tramo; la entrada del render queda toda bajo el mismo prefijo", () => {
  const args = cutArgs({ audio: "in" }, "out", { start: 10, end: 25.5 }, settings);
  assert.deepEqual(args.slice(args.indexOf("-ss"), args.indexOf("-ss") + 4), ["-ss", "10", "-i", "in"]);
  assert.equal(args[args.indexOf("-t") + 1], "15.5");
  assert.ok(!args.includes("libx264"));
  // Con video: la imagen sale del video y el sonido del audio transcrito.
  const both = cutArgs({ audio: "a", video: "v" }, "out", { start: 10, end: 25.5 }, settings).join(" ");
  assert.match(both, /-ss 10 -i a -ss 10 -i v -map 1:v:0 -map 0:a:0/);
  // El mismo MP4 para imagen y sonido se abre una sola vez.
  const same = cutArgs({ audio: "m", video: "m" }, "out", { start: 10, end: 25.5 }, settings);
  assert.equal(same.filter((a) => a === "-i").length, 1);
  assert.match(same.join(" "), /-ss 10 -i m -map 0:v:0 -map 0:a:0/);
  const input = renderInput("bucket-render", "renders/exec/c1/", settings);
  assert.equal(input.ProjectS3Uri, "s3://bucket-render/renders/exec/c1/project.tar.gz");
  assert.equal(input.OutputS3Uri, "s3://bucket-render/renders/exec/c1/output.mp4");
  assert.deepEqual(input.Config, { ...settings, format: "mp4" });
});

test("solo los clips renderizados quedan con su MP4", () => {
  const out = withRenders(talk, [
    { clipId: "c1", outputKey: "renders/t/c1.mp4", status: "SUCCEEDED" },
    { clipId: "c2", status: "FAILED" },
  ]);
  assert.equal(out.clips[0].fileKey, "renders/t/c1.mp4");
  assert.equal(out.clips[1].fileKey, undefined);
});

test("un video vertical va a pantalla completa, y con diapositiva queda debajo de ella", () => {
  const vertical = { ...video, portrait: true };
  const t: RenderTalk = { ...talk, speakers: [{ name: "Ana", handle: "ana" }], outro: { text: "Sígueme" } };
  const { html } = build(t, "c1", vertical);
  assert.match(html, /<video id="fuente" class="clip full"/);
  assert.doesNotMatch(html, /class="clip frame"|class="clip face/);
  assert.match(html, />@ana</); // el usuario sale en el cierre, con @ aunque venga sin él

  const slides = talk.slides.map((s) => ({ ...s, imageKey: `raw/x/${s.id}.png` }));
  const files = Object.fromEntries(slides.map((s) => [s.id, `assets/slide-${s.id}.png`]));
  const split = buildClipHtml({ ...t, slides }, "c1", settings, vertical, "assets/gsap.min.js", { slides: files }).html;
  assert.match(split, /<video id="fuente" class="clip half"/);
  assert.match(split, /assets\/slide-/);
  const rows = new Set([...split.matchAll(/class="clip card" style="top:([\d.]+)px/g)].map((m) => m[1]));
  assert.equal(rows.size, 1); // un bullet a la vez

  assert.match(build(t).html, /class="clip frame"/); // el horizontal sigue igual
});
