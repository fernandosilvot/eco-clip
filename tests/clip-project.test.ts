import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildClipHtml, cutArgs, renderInput, withRenders, type RenderTalk } from "../pipeline/src/clip-project.ts";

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
  assert.equal(cards[5][1], cards[0][1]);
  assert.ok(Number(cards[0][2]) + Number(cards[0][3]) <= Number(cards[5][2]) + 0.001);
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
