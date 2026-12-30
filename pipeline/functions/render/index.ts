// Lambda del paso de render. La state machine la llama con dos acciones:
//   "prepare": recorta la fuente al tramo del clip, arma el proyecto HyperFrames y lo sube al
//              bucket de HyperFrames. Devuelve la entrada para su state machine.
//   "publish": anota en talks/<talkId>.json la clave de cada MP4.
// El render en sí lo hace el stack de HyperFrames, no esta función.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import * as tar from "tar";
import {
  buildClipHtml,
  chimeArgs,
  cutArgs,
  envelopeFrom,
  faceArgs,
  findClip,
  frameArgs,
  hasSlideImages,
  pcmArgs,
  renderInput,
  slidesInClip,
  withRenders,
  type ClipAssets,
  type ClipSource,
  type RenderSettings,
  type RenderTalk,
} from "../../src/clip-project.ts";
import { TALK_ID } from "../../src/talk-builder.ts";

const PCM_HZ = 8000; // alcanza para medir el volumen de la voz
const run = promisify(execFile);
const s3 = new S3Client({});
const bundled = (name: string) => fileURLToPath(new URL(name, import.meta.url));

interface PrepareEvent {
  action: "prepare";
  bucket: string;
  talkId: string;
  clipId: string;
  audioKey: string; // raw/...: el audio transcrito
  videoKey?: string; // raw/...: imagen de fondo; arranca en el mismo momento que el audio
  executionName: string;
}

interface PublishEvent {
  action: "publish";
  bucket: string;
  talkId: string;
  results: Array<{ clipId: string; outputKey?: string; status: string }>;
}

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`falta la variable de entorno ${name}`);
  return value;
}

function positiveInt(name: string): number {
  const n = Number(env(name));
  if (!Number.isInteger(n) || n <= 0) throw new Error(`${name} tiene que ser un entero positivo`);
  return n;
}

const settingsFromEnv = (): RenderSettings => ({
  fps: positiveInt("RENDER_FPS"),
  width: positiveInt("RENDER_WIDTH"),
  height: positiveInt("RENDER_HEIGHT"),
  maxParallelChunks: positiveInt("RENDER_MAX_PARALLEL_CHUNKS"),
});

async function getTalk(bucket: string, talkId: string): Promise<RenderTalk> {
  if (!TALK_ID.test(talkId)) throw new Error("talkId inválido");
  const r = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: `talks/${talkId}.json` }));
  return JSON.parse(await r.Body!.transformToString()) as RenderTalk;
}

/** Huella del MP4 ya publicado, o null si no hay. Sin permiso de listar, S3 responde 403 cuando el objeto no existe. */
async function publishedFingerprint(bucket: string, key: string): Promise<string | null> {
  try {
    const r = await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return r.Metadata?.fingerprint ?? null;
  } catch (e) {
    const status = (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404 || status === 403) return null;
    throw e;
  }
}

async function sourceETag(bucket: string, key: string): Promise<string | undefined> {
  try {
    return (await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }))).ETag;
  } catch (e) {
    throw new Error(`no se pudo leer ${key}`, { cause: e });
  }
}

async function ffmpeg(args: string[], inputs: Record<string, string> = {}) {
  try {
    await run(bundled("ffmpeg"), args);
  } catch (e) {
    // El error de execFile trae el comando entero, con las URLs firmadas: no pueden llegar a los logs.
    let detail = String((e as { stderr?: string }).stderr ?? "").trim();
    for (const [name, url] of Object.entries(inputs)) if (url) detail = detail.replaceAll(url, `<${name}>`);
    throw new Error(`ffmpeg no pudo preparar la fuente: ${detail.slice(-500) || "sin detalle"}`);
  }
}

/** Orientación con que se ve el video. La da un fotograma ya decodificado: los celulares guardan el giro aparte. */
async function isPortrait(bucket: string, key: string, at: number): Promise<boolean> {
  if (!key.startsWith("raw/")) throw new Error("las fuentes tienen que estar en raw/");
  const video = await getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: 900 });
  const work = await mkdtemp(join(tmpdir(), "frame-"));
  try {
    const frame = join(work, "frame.png");
    await ffmpeg(frameArgs(video, frame, at), { video });
    const png = await readFile(frame); // ancho y alto están en la cabecera del PNG
    return png.readUInt32BE(20) > png.readUInt32BE(16);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

const IMAGE = /\.(png|jpe?g|webp)$/i;

/** Las imágenes viajan dentro del proyecto: devuelve la ruta local según la extensión de la clave. */
function imageFile(key: string, name: string): string {
  const ext = key.match(IMAGE)?.[0].toLowerCase();
  if (!ext) throw new Error(`${key} tiene que ser PNG, JPG o WebP`);
  return `assets/${name}${ext}`;
}

async function prepare(event: PrepareEvent) {
  const { bucket, talkId, clipId, audioKey, executionName } = event;
  const renderBucket = env("RENDER_BUCKET");
  const settings = settingsFromEnv();

  const talk = await getTalk(bucket, talkId);
  const clip = findClip(talk, clipId);
  const withImages = hasSlideImages(talk, clipId);
  const portrait = event.videoKey ? await isPortrait(bucket, event.videoKey, clip.start) : false;
  // Un video horizontal muestra las slides: si ya están en imagen, sobra y el render es más liviano.
  // Uno vertical muestra a quien habla, así que se usa siempre.
  const videoKey = withImages && !portrait ? undefined : event.videoKey;
  const slides = withImages ? slidesInClip(talk, clipId).map((s) => ({ id: s.id, key: s.imageKey!, file: imageFile(s.imageKey!, `slide-${s.id}`) })) : [];
  // Con video vertical la persona ya se ve: no se recortan caras.
  const faces = (portrait ? [] : (talk.speakers ?? [])).map((s, i) => {
    if (s.videoKey) return { kind: "video" as const, key: s.videoKey, crop: s.crop, file: `assets/cara-${i}.mp4`, still: `assets/cara-${i}.png` };
    if (s.imageKey) return { kind: "image" as const, key: s.imageKey, file: imageFile(s.imageKey, `cara-${i}`) };
    return undefined;
  });
  const images = [...slides, ...faces.filter((f) => f?.kind === "image")] as Array<{ key: string; file: string }>;
  const sourceKeys = [audioKey, ...(videoKey ? [videoKey] : []), ...slides.map((s) => s.key), ...faces.flatMap((f) => (f ? [f.key] : []))];
  if (!sourceKeys.every((key) => key.startsWith("raw/"))) throw new Error("las fuentes tienen que estar en raw/");
  const source: ClipSource = videoKey
    ? { kind: "video", file: "assets/fuente.mp4", portrait }
    : { kind: "audio", file: "assets/fuente.m4a" };
  const gsapFile = "assets/gsap.min.js";
  const assets: ClipAssets = {
    slides: Object.fromEntries(slides.map((s) => [s.id, s.file])),
    faces: faces.map((f) => (f?.kind === "video" ? { kind: f.kind, file: f.file, still: f.still } : f && { kind: f.kind, file: f.file })),
    ...(talk.outro ? { chime: "assets/cierre.m4a" } : {}),
  };
  // Sin el volumen de la voz: se mide después de recortar y depende solo de las fuentes, que ya entran en la huella.
  const { html, durationS } = buildClipHtml(talk, clipId, settings, source, gsapFile, assets);

  // Mismo contenido, misma fuente y misma configuración: el MP4 publicado sirve y no se vuelve a renderizar.
  const etags = await Promise.all(sourceKeys.map((key) => sourceETag(bucket, key)));
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([html, settings, sourceKeys, etags, clip.start, clip.end, faces]))
    .digest("hex");
  const outputKey = `renders/${talkId}/${clipId}.mp4`;
  const result = { clipId, outputKey, durationS, fingerprint };
  if ((await publishedFingerprint(bucket, outputKey)) === fingerprint) return { ...result, upToDate: true };

  // Todo lo temporal va bajo renders/ del bucket de HyperFrames, el prefijo que ese stack vence solo.
  const prefix = `renders/${executionName}/${clipId}/`;
  const work = await mkdtemp(join(tmpdir(), "clip-"));
  try {
    const project = join(work, "project");
    await mkdir(join(project, "assets"), { recursive: true });
    await copyFile(bundled("gsap.min.js"), join(project, gsapFile));
    const sign = (Key: string) => getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key }), { expiresIn: 900 });
    // Si el video es el mismo archivo que el audio (un MP4 de la carga), va la misma URL: ffmpeg lo abre una sola vez.
    const audioUrl = await sign(audioKey);
    const inputs = { audio: audioUrl, ...(videoKey ? { video: videoKey === audioKey ? audioUrl : await sign(videoKey) } : {}) };
    await ffmpeg(cutArgs(inputs, join(project, source.file), clip, settings), inputs);
    for (const { key, file } of images) {
      const r = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      await writeFile(join(project, file), await r.Body!.transformToByteArray());
    }
    for (const f of faces) {
      if (f?.kind !== "video") continue;
      const cara = await sign(f.key);
      await ffmpeg(faceArgs(cara, join(project, f.file), clip, settings.fps, f.crop), { cara });
      await ffmpeg(frameArgs(join(project, f.file), join(project, f.still), 1));
    }
    if (assets.chime) await ffmpeg(chimeArgs(join(project, assets.chime)));
    if (faces.length) {
      const pcm = join(work, "voz.pcm");
      await ffmpeg(pcmArgs(join(project, source.file), pcm, PCM_HZ));
      assets.envelope = envelopeFrom(await readFile(pcm), PCM_HZ);
    }
    await writeFile(join(project, "index.html"), buildClipHtml(talk, clipId, settings, source, gsapFile, assets).html);

    const archive = join(work, "project.tar.gz");
    await tar.create({ gzip: true, cwd: project, file: archive }, ["."]);
    await s3.send(
      new PutObjectCommand({
        Bucket: renderBucket,
        Key: `${prefix}project.tar.gz`,
        Body: createReadStream(archive),
        ContentLength: (await stat(archive)).size,
        ContentType: "application/gzip",
      }),
    );
  } finally {
    await rm(work, { recursive: true, force: true });
  }

  return {
    ...result,
    upToDate: false,
    copySource: `${renderBucket}/${prefix}output.mp4`,
    renderInput: renderInput(renderBucket, prefix, settings),
  };
}

async function publish(event: PublishEvent) {
  const { bucket, talkId, results } = event;
  const talk = withRenders(await getTalk(bucket, talkId), results);
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: `talks/${talkId}.json`,
      Body: JSON.stringify(talk),
      ContentType: "application/json",
    }),
  );
  return { published: talk.clips.filter((c) => c.fileKey).length };
}

export const handler = async (event: PrepareEvent | PublishEvent) => {
  switch (event.action) {
    case "prepare":
      return prepare(event);
    case "publish":
      return publish(event);
    default:
      throw new Error("acción desconocida");
  }
};
