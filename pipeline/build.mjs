// Compila las Lambdas del pipeline en pipeline/dist/<función>/.
// La de imágenes de diapositivas lleva PDFium en WebAssembly: no depende de la arquitectura.
// La de render lleva además el ffmpeg de Linux x86_64 y GSAP: sus dependencias se instalan
// aparte (functions/render/package.json), sin importar en qué sistema corra el build.
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const fn = (name) => join(here, "functions", name);
const dist = (name) => join(here, "dist", name);
const common = { bundle: true, platform: "node", target: "node24", format: "esm", logLevel: "info" };

// PDFium: las dependencias van aparte (functions/slideimages/package.json).
const slideImagesDir = fn("slideimages");
execFileSync("npm", ["ci", "--no-audit", "--no-fund"], { cwd: slideImagesDir, stdio: "inherit" });

const renderDir = fn("render");
execFileSync("npm", ["ci", "--no-audit", "--no-fund"], {
  cwd: renderDir,
  stdio: "inherit",
  // ffmpeg-static baja el binario de esta plataforma, no el de la máquina que compila.
  env: { ...process.env, npm_config_platform: "linux", npm_config_arch: "x64" },
});

const ffmpeg = join(renderDir, "node_modules", "ffmpeg-static", "ffmpeg");
const expected = JSON.parse(readFileSync(join(renderDir, "package.json"), "utf8")).config.ffmpegSha256;
const actual = createHash("sha256").update(readFileSync(ffmpeg)).digest("hex");
if (actual !== expected) throw new Error(`ffmpeg descargado con sha256 ${actual}; se esperaba ${expected}`);

await build({
  ...common,
  entryPoints: [join(fn("slidesync"), "index.ts")],
  outfile: join(dist("slidesync"), "index.mjs"),
  external: ["@aws-sdk/*"],
});
await build({
  ...common,
  entryPoints: [join(slideImagesDir, "index.ts")],
  outfile: join(dist("slideimages"), "index.mjs"),
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
});
copyFileSync(
  join(slideImagesDir, "node_modules", "@hyzyla", "pdfium", "dist", "pdfium.wasm"),
  join(dist("slideimages"), "pdfium.wasm"),
);
await build({
  ...common,
  entryPoints: [join(renderDir, "index.ts")],
  outfile: join(dist("render"), "index.mjs"),
  // Dependencias en CommonJS dentro de un bundle ESM.
  banner: { js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' },
});

mkdirSync(dist("render"), { recursive: true });
copyFileSync(ffmpeg, join(dist("render"), "ffmpeg"));
chmodSync(join(dist("render"), "ffmpeg"), 0o755);
copyFileSync(join(renderDir, "node_modules", "gsap", "dist", "gsap.min.js"), join(dist("render"), "gsap.min.js"));
