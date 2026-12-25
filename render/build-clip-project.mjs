// Genera un proyecto HyperFrames (1080x1920) para un clip de data/<slug>.json
// Uso: node render/build-clip-project.mjs <data.json> <clipId> <outDir> [--video <ruta.mp4>]
import fs from "node:fs";
import path from "node:path";

const [dataPath, clipId, outDir, ...rest] = process.argv.slice(2);
const videoPath = rest[0] === "--video" ? rest[1] : null;
const d = JSON.parse(fs.readFileSync(dataPath, "utf8"));
const clip = d.clips.find((c) => c.id === clipId);
const dur = +(clip.end - clip.start).toFixed(3);
const b = d.brand;
const t = (s) => +(s - clip.start).toFixed(3);

// Subtítulos: grupos de 4 palabras con el tiempo real de cada palabra
const words = d.words.filter((w) => w.start >= clip.start && w.end <= clip.end);
const groups = [];
for (let i = 0; i < words.length; i += 4) groups.push(words.slice(i, i + 4));
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const caps = groups
  .map((g, i) => {
    const start = t(g[0].start);
    const end = i + 1 < groups.length ? t(groups[i + 1][0].start) : t(g[g.length - 1].end);
    return `<div id="cap-${i}" class="clip cap" data-start="${start}" data-duration="${Math.max(0.2, +(end - start).toFixed(3))}" data-track-index="2">${esc(g.map((w) => w.text).join(" "))}</div>`;
  })
  .join("\n    ");

// Slide-sync: cada bullet aparece en la palabra donde se dice y queda hasta el final
const cues = d.cues.filter((c) => c.at >= clip.start && c.at < clip.end);
const cards = cues
  .map((c, i) => {
    const start = t(c.at);
    return `<div id="card-${i}" class="clip card" style="top:${330 + i * 150}px" data-start="${start}" data-duration="${+(dur - start).toFixed(3)}" data-track-index="3">${esc(c.text)}</div>`;
  })
  .join("\n    ");

const media = videoPath
  ? `<video class="clip bg" src="assets/fuente.mp4" data-start="0" data-duration="${dur}" data-playback-start="${clip.start}" data-track-index="0" playsinline></video>
    <div class="clip shade" data-start="0" data-duration="${dur}" data-track-index="1"></div>`
  : "";


const tlJs = `<script>
  const tl = gsap.timeline({ paused: true });
  ${cues.map((c, i) => `tl.from("#card-${i}", { opacity: 0, x: -60, duration: 0.35, ease: "power2.out" }, ${t(c.at)});`).join("\n  ")}
  ${groups.map((g, i) => `tl.from("#cap-${i}", { opacity: 0, scale: 0.92, duration: 0.15 }, ${t(g[0].start)});`).join("\n  ")}
  window.__timelines = window.__timelines || {};
  window.__timelines["root"] = tl;
</script>`;
const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script><title>${esc(clip.title)}</title>
<style>
  html,body{margin:0;background:${b.colors.bg}}
  #root{position:relative;width:1080px;height:1920px;overflow:hidden;background:${b.colors.bg};font-family:${b.fonts.body};color:${b.colors.fg}}
  .bg{position:absolute;left:0;top:0;width:1080px;height:1920px;object-fit:cover}
  .shade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(11,19,32,.85) 0%,rgba(11,19,32,.15) 40%,rgba(11,19,32,.8) 100%)}
  .brand{position:absolute;left:60px;top:70px;font:700 34px ${b.fonts.heading};letter-spacing:.06em;color:${b.colors.accent};text-transform:uppercase}
  .hook{position:absolute;left:60px;right:60px;top:140px;font:800 68px/1.1 ${b.fonts.heading}}
  .card{position:absolute;left:60px;right:60px;padding:30px 36px;border-radius:${b.radius * 2}px;background:rgba(11,19,32,.88);border-left:10px solid ${b.colors.accent};font:700 50px/1.2 ${b.fonts.heading}}
  .cap{position:absolute;left:60px;right:60px;bottom:260px;text-align:center;font:800 76px/1.15 ${b.fonts.heading};color:#fff;text-shadow:0 4px 18px rgba(0,0,0,.8)}
  .foot{position:absolute;left:0;right:0;bottom:90px;text-align:center;font:600 32px ${b.fonts.body};color:${b.colors.muted}}
</style></head>
<body>
<div id="root" data-composition-id="root" data-start="0" data-duration="${dur}" data-width="1080" data-height="1920">
    ${media}
    <div id="brand" class="clip brand" data-start="0" data-duration="${dur}" data-track-index="4">${esc(b.name)}</div>
    <div id="hook" class="clip hook" data-start="0" data-duration="${Math.min(4, dur)}" data-track-index="4">${esc(clip.hook)}</div>
    ${cards}
    ${caps}
    <div id="foot" class="clip foot" data-start="0" data-duration="${dur}" data-track-index="4">${esc(d.title)} · ${esc(d.speaker ?? "")}</div>
</div>
${tlJs}
</body></html>
`;

fs.mkdirSync(path.join(outDir, "assets"), { recursive: true });
fs.writeFileSync(path.join(outDir, "index.html"), html);
if (videoPath) fs.copyFileSync(videoPath, path.join(outDir, "assets", "fuente.mp4"));
console.log(`OK ${outDir}: ${dur}s, ${Math.round(dur * 30)} frames a 30 fps, ${groups.length} subtítulos, ${cues.length} bullets${videoPath ? ", con video fuente" : ", sin video"}`);
