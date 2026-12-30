// Lambda del paso de render. La state machine la llama con dos acciones:
//   "prepare": recorta la fuente al tramo del clip, arma el proyecto HyperFrames y lo sube al
//              bucket de HyperFrames. Devuelve la entrada para su state machine.
//   "publish": anota en talks/<talkId>.json la clave de cada MP4.
// El render en sí lo hace el stack de HyperFrames, no esta función.

import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { copyFile, mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import * as tar from "tar";
import {
  buildClipHtml,
  cutArgs,
  renderInput,
  withRenders,
  type ClipSource,
  type RenderSettings,
  type RenderTalk,
} from "../../src/clip-project.ts";
import { TALK_ID } from "../../src/talk-builder.ts";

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

async function cut(inputs: { audio: string; video?: string }, output: string, clip: { start: number; end: number }, settings: RenderSettings) {
  try {
    await run(bundled("ffmpeg"), cutArgs(inputs, output, clip, settings));
  } catch (e) {
    // El error de execFile trae el comando entero, con las URLs firmadas: no pueden llegar a los logs.
    let detail = String((e as { stderr?: string }).stderr ?? "").trim();
    for (const [name, url] of Object.entries(inputs)) if (url) detail = detail.replaceAll(url, `<${name}>`);
    throw new Error(`ffmpeg no pudo recortar la fuente: ${detail.slice(-500) || "sin detalle"}`);
  }
}

async function prepare(event: PrepareEvent) {
  const { bucket, talkId, clipId, audioKey, videoKey, executionName } = event;
  const sourceKeys = videoKey ? [audioKey, videoKey] : [audioKey];
  if (!sourceKeys.every((key) => key.startsWith("raw/"))) throw new Error("las fuentes tienen que estar en raw/");
  const renderBucket = env("RENDER_BUCKET");
  const settings = settingsFromEnv();

  const talk = await getTalk(bucket, talkId);
  const source: ClipSource = videoKey
    ? { kind: "video", file: "assets/fuente.mp4" }
    : { kind: "audio", file: "assets/fuente.m4a" };
  const gsapFile = "assets/gsap.min.js";
  const { html, durationS } = buildClipHtml(talk, clipId, settings, source, gsapFile);
  const clip = talk.clips.find((c) => c.id === clipId)!;

  // Mismo contenido, misma fuente y misma configuración: el MP4 publicado sirve y no se vuelve a renderizar.
  const etags = await Promise.all(sourceKeys.map((key) => sourceETag(bucket, key)));
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([html, settings, sourceKeys, etags, clip.start, clip.end]))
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
    await writeFile(join(project, "index.html"), html);
    await copyFile(bundled("gsap.min.js"), join(project, gsapFile));
    const sign = (Key: string) => getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key }), { expiresIn: 900 });
    // Si el video es el mismo archivo que el audio (un MP4 de la carga), va la misma URL: ffmpeg lo abre una sola vez.
    const audioUrl = await sign(audioKey);
    const inputs = { audio: audioUrl, ...(videoKey ? { video: videoKey === audioKey ? audioUrl : await sign(videoKey) } : {}) };
    await cut(inputs, join(project, source.file), clip, settings);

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
