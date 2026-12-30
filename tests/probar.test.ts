import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_ACCENT,
  MAX_TRIAL_BULLETS,
  MAX_TRIAL_SLIDES,
  PACE,
  buildTrialClip,
  frameAt,
  slidesTextFromPdf,
} from "../lib/probar.ts";

const TEXT = `Por qué nadie ve las charlas
- La grabación llega tarde
- Es horizontal y las slides no se leen

Lo que propongo
- Clips verticales con subtítulos`;

test("buildTrialClip: slides, bullets y tiempos en orden", () => {
  const clip = buildTrialClip(TEXT);
  assert.equal(clip.slides.length, 2);
  assert.equal(clip.title, "Por qué nadie ve las charlas");
  assert.equal(clip.accent, DEFAULT_ACCENT);
  assert.equal(clip.introEnd, PACE.intro);
  assert.equal(clip.slides[0].start, PACE.intro);
  assert.equal(clip.slides[0].bullets[0].at, +(PACE.intro + PACE.slideTitle).toFixed(3));
  // cada slide empieza donde termina la anterior y los bullets aparecen dentro de su slide, en orden
  assert.equal(clip.slides[1].start, clip.slides[0].end);
  const ats = clip.slides.flatMap((s) => s.bullets.map((b) => b.at));
  assert.deepEqual([...ats].sort((a, b) => a - b), ats);
  for (const s of clip.slides) for (const b of s.bullets) assert.ok(b.at >= s.start && b.at < s.end);
  assert.equal(clip.outroStart, clip.slides[1].end);
  assert.equal(clip.duration, +(clip.outroStart + PACE.outro).toFixed(3));
  assert.deepEqual(clip.warnings, []);
});

test("buildTrialClip: subtítulos con todas las palabras, de a 4 como máximo y monótonos", () => {
  const clip = buildTrialClip(TEXT);
  const expected = "La grabación llega tarde Es horizontal y las slides no se leen Clips verticales con subtítulos".split(" ");
  assert.deepEqual(clip.words.map((w) => w.text), expected);
  for (let i = 1; i < clip.words.length; i++) assert.ok(clip.words[i].start >= clip.words[i - 1].end);
  for (const w of clip.words) assert.ok(w.end > w.start);
  for (const g of clip.captions) assert.ok(g.to - g.from + 1 <= 4 && g.to >= g.from);
  // los grupos cubren todas las palabras sin huecos
  assert.equal(clip.captions[0].from, 0);
  assert.equal(clip.captions.at(-1)!.to, clip.words.length - 1);
  for (let i = 1; i < clip.captions.length; i++) assert.equal(clip.captions[i].from, clip.captions[i - 1].to + 1);
});

test("buildTrialClip: título y acento opcionales; acento inválido usa el de por defecto", () => {
  assert.equal(buildTrialClip(TEXT, { title: "  Mi charla  ", accent: "#00AAFF" }).title, "Mi charla");
  assert.equal(buildTrialClip(TEXT, { accent: "#00AAFF" }).accent, "#00aaff");
  assert.equal(buildTrialClip(TEXT, { accent: "rojo" }).accent, DEFAULT_ACCENT);
  assert.equal(buildTrialClip(TEXT, { accent: "javascript:alert(1)" }).accent, DEFAULT_ACCENT);
});

test("buildTrialClip: recorta slides y bullets de más y lo avisa", () => {
  const many = Array.from({ length: MAX_TRIAL_SLIDES + 2 }, (_, i) => `Slide ${i + 1}\n- uno`).join("\n\n");
  const a = buildTrialClip(many);
  assert.equal(a.slides.length, MAX_TRIAL_SLIDES);
  assert.ok(a.warnings.some((w) => w.includes(`primeras ${MAX_TRIAL_SLIDES} slides`)));

  const bullets = ["Larga", ...Array.from({ length: MAX_TRIAL_BULLETS + 3 }, (_, i) => `- b${i}`)].join("\n");
  const b = buildTrialClip(bullets);
  assert.equal(b.slides[0].bullets.length, MAX_TRIAL_BULLETS);
  assert.ok(b.warnings.some((w) => w.includes(`${MAX_TRIAL_BULLETS} bullets de ${MAX_TRIAL_BULLETS + 3}`)));
});

test("buildTrialClip: texto vacío no rompe (intro y cierre)", () => {
  const clip = buildTrialClip("");
  assert.equal(clip.slides.length, 0);
  assert.equal(clip.title, "Tu charla");
  assert.equal(frameAt(clip, 1).phase, "intro");
  assert.equal(frameAt(clip, clip.outroStart + 0.1).phase, "outro");
  assert.equal(frameAt(clip, clip.duration).phase, "end");
});

test("frameAt: intro, bullets uno tras otro sincronizados con el reloj, cierre y fin", () => {
  const clip = buildTrialClip(TEXT);
  const [s1, s2] = clip.slides;
  assert.equal(frameAt(clip, 0).phase, "intro");
  assert.equal(frameAt(clip, 0).slideIndex, -1);

  // la slide se ve sola antes del primer bullet
  const f0 = frameAt(clip, s1.start + 0.1);
  assert.equal(f0.phase, "slide");
  assert.equal(f0.slideIndex, 0);
  assert.equal(f0.visibleBullets, 0);

  assert.equal(frameAt(clip, s1.bullets[0].at).visibleBullets, 1);
  assert.equal(frameAt(clip, s1.bullets[1].at - 0.01).visibleBullets, 1);
  assert.equal(frameAt(clip, s1.bullets[1].at).visibleBullets, 2);
  assert.equal(frameAt(clip, s2.start).slideIndex, 1);
  assert.equal(frameAt(clip, s2.start).visibleBullets, 0);

  // subtítulo: la primera palabra del bullet está activa cuando aparece el bullet
  const f1 = frameAt(clip, s1.bullets[0].at + 0.01);
  assert.equal(f1.caption[0].text, "La");
  assert.equal(f1.activeWord, 0);

  assert.equal(frameAt(clip, clip.outroStart).phase, "outro");
  const end = frameAt(clip, clip.duration + 5);
  assert.equal(end.phase, "end");
  assert.equal(end.progress, 1);
  assert.ok(frameAt(clip, clip.duration / 2).progress > 0.49 && frameAt(clip, clip.duration / 2).progress < 0.51);
});

test("frameAt: tiempos raros (negativo, NaN) se tratan como 0", () => {
  const clip = buildTrialClip(TEXT);
  assert.equal(frameAt(clip, -3).phase, "intro");
  assert.equal(frameAt(clip, Number.NaN).phase, "intro");
});

test("slidesTextFromPdf: la letra más grande es el título y el resultado vuelve a parsear igual", () => {
  const { text, pagesWithoutText } = slidesTextFromPdf([
    [
      { text: "Agenda", size: 12 },
      { text: "Cómo construir   un agente", size: 32 },
      { text: "• Bedrock AgentCore", size: 14 },
      { text: "3", size: 10 },
    ],
    [],
    [{ text: "Gracias", size: 40 }],
  ]);
  assert.equal(pagesWithoutText, 1);
  assert.equal(text, "Cómo construir un agente\n- Agenda\n- Bedrock AgentCore\n\nGracias");
  const clip = buildTrialClip(text);
  assert.equal(clip.slides.length, 2);
  assert.deepEqual(clip.slides[0].bullets.map((b) => b.text), ["Agenda", "Bedrock AgentCore"]);
});

test("slidesTextFromPdf: PDF de puras imágenes devuelve texto vacío", () => {
  assert.deepEqual(slidesTextFromPdf([[], [], []]), { text: "", pagesWithoutText: 3 });
});

test("slidesTextFromPdf con pageMarks marca la página real aunque haya páginas sin texto", () => {
  const { text } = slidesTextFromPdf(
    [[{ text: "Uno", size: 30 }, { text: "bullet a", size: 12 }], [], [{ text: "Tres", size: 30 }, { text: "bullet b", size: 12 }]],
    { pageMarks: true },
  );
  assert.match(text, /^Uno \[p\. 1\]/);
  assert.match(text, /Tres \[p\. 3\]/);
});
