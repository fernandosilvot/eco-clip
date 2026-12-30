// Armado y validación del manifiesto de trabajo (contrato 2 de docs/contracts.md) desde la pantalla de carga.
// Todo es puro: no llama a AWS ni usa APIs de Node, así se usa igual en el navegador (vista previa y
// validación antes de subir) y en el servidor (validación final antes de escribir jobs/<talkId>/manifest.json).
// Sin imports de "@/": se prueba con `node --test` directamente.

/** Igual a TALK_ID de pipeline/src/talk-builder.ts (un test lo verifica). Se copia para no arrastrar el pipeline al build de Next. */
export const TALK_ID = /^[a-z0-9-]{1,64}$/;

export const MAX_SPEAKERS = 3;
export const DEFAULT_LANGUAGE = "es-US";
export const DEFAULT_OUTRO_SECONDS = 4;
export const LANGUAGES = ["es-US", "es-ES", "en-US", "pt-BR"] as const;

// ---------- Archivos ----------

export type FileKind = "media" | "pdf" | "photo";
/** Rol de cada archivo en el formulario. Las fotos van por ponente: speaker-0, speaker-1, speaker-2. */
export type FileRole = "media" | "slidesPdf" | `speaker-${0 | 1 | 2}`;

export interface FileRule {
  label: string;
  maxBytes: number;
  /** extensión -> Content-Type con el que se firma y se sube */
  types: Record<string, string>;
}

const MB = 1024 * 1024;
const GB = 1024 * MB;

export const FILE_RULES: Record<FileKind, FileRule> = {
  media: { label: "video o audio (MP4, M4A o MP3)", maxBytes: 2 * GB, types: { mp4: "video/mp4", m4a: "audio/mp4", mp3: "audio/mpeg" } },
  pdf: { label: "PDF", maxBytes: 50 * MB, types: { pdf: "application/pdf" } },
  photo: { label: "foto (PNG, JPG o WebP)", maxBytes: 10 * MB, types: { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" } },
};

/** Content-Types que mandan los navegadores para cada extensión (el de M4A varía según el sistema). */
const ACCEPTED_BROWSER_TYPES: Record<string, string[]> = {
  mp4: ["video/mp4", "audio/mp4"],
  m4a: ["audio/mp4", "audio/x-m4a", "audio/m4a", "audio/aac"],
  mp3: ["audio/mpeg", "audio/mp3"],
  pdf: ["application/pdf"],
  png: ["image/png"],
  jpg: ["image/jpeg", "image/jpg"],
  jpeg: ["image/jpeg", "image/jpg"],
  webp: ["image/webp"],
};

export function kindOf(role: string): FileKind | null {
  if (role === "media") return "media";
  if (role === "slidesPdf") return "pdf";
  if (/^speaker-[0-2]$/.test(role)) return "photo";
  return null;
}

export function extOf(name: string): string {
  const m = /\.([A-Za-z0-9]+)$/.exec(name);
  return m ? m[1].toLowerCase() : "";
}

/**
 * Nombre seguro para la clave de S3: sin carpetas, sin tildes, minúsculas, solo [a-z0-9._-],
 * con la extensión conservada. "Charla Final (v2).MP4" -> "charla-final-v2.mp4".
 */
export function normalizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const ext = extOf(base);
  const stem = ext ? base.slice(0, -(ext.length + 1)) : base;
  const clean = stem
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/[-.]{2,}/g, "-")
    .replace(/^[-._]+|[-._]+$/g, "")
    .slice(0, 80)
    .replace(/[-._]+$/, "");
  return `${clean || "archivo"}${ext ? `.${ext}` : ""}`;
}

export interface FileSpec {
  role: string;
  name: string;
  type: string;
  size: number;
}

export interface FieldError {
  field: string;
  message: string;
}

export interface PlannedUpload {
  role: FileRole;
  key: string;
  contentType: string;
}

/** Revisa un archivo contra la regla de su rol. Devuelve el Content-Type con que se firma o un error. */
export function checkFile(f: FileSpec, field = f.role): { contentType: string } | FieldError {
  const kind = kindOf(f.role);
  if (!kind) return { field, message: `rol de archivo desconocido: ${f.role}` };
  const rule = FILE_RULES[kind];
  const ext = extOf(f.name);
  const contentType = rule.types[ext];
  if (!contentType) return { field, message: `tiene que ser ${rule.label}; llegó "${f.name}"` };
  if (f.type && !ACCEPTED_BROWSER_TYPES[ext]?.includes(f.type.toLowerCase()))
    return { field, message: `el tipo ${f.type} no coincide con la extensión .${ext}` };
  if (!Number.isFinite(f.size) || f.size <= 0) return { field, message: "el archivo está vacío" };
  if (f.size > rule.maxBytes) return { field, message: `pesa ${formatBytes(f.size)}; el máximo es ${formatBytes(rule.maxBytes)}` };
  return { contentType };
}

/** Claves raw/<talkId>/<nombre> para cada archivo. Si dos archivos se llaman igual, el segundo lleva sufijo -2. */
export function planUploads(talkId: string, files: FileSpec[]): { uploads: PlannedUpload[]; errors: FieldError[] } {
  const errors: FieldError[] = [];
  const uploads: PlannedUpload[] = [];
  if (!TALK_ID.test(talkId)) errors.push({ field: "talkId", message: "identificador inválido" });
  if (!Array.isArray(files)) return { uploads, errors: [...errors, { field: "files", message: "falta la lista de archivos" }] };

  const roles = new Set<string>();
  const used = new Set<string>();
  files.forEach((f, i) => {
    const field = `files[${i}]`;
    if (!f || typeof f.role !== "string" || typeof f.name !== "string") {
      errors.push({ field, message: "archivo sin rol o sin nombre" });
      return;
    }
    if (roles.has(f.role)) {
      errors.push({ field, message: `rol repetido: ${f.role}` });
      return;
    }
    roles.add(f.role);
    const r = checkFile(f, field);
    if ("message" in r) {
      errors.push(r);
      return;
    }
    let name = normalizeFileName(f.name);
    const ext = extOf(name);
    const stem = name.slice(0, -(ext.length + 1));
    for (let n = 2; used.has(name); n++) name = `${stem}-${n}.${ext}`;
    used.add(name);
    uploads.push({ role: f.role as FileRole, key: `raw/${talkId}/${name}`, contentType: r.contentType });
  });
  if (!roles.has("media")) errors.push({ field: "media", message: "falta el video o audio de la charla" });
  return { uploads, errors };
}

export function formatBytes(n: number): string {
  if (n >= GB) return `${(n / GB).toFixed(1).replace(".", ",")} GB`;
  if (n >= MB) return `${(n / MB).toFixed(1).replace(".", ",")} MB`;
  return `${Math.ceil(n / 1024)} KB`;
}

// ---------- talkId ----------

/** "Cómo construir un agente" -> "como-construir-un-agente" (máximo 50 caracteres). */
export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/, "");
}

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";

/** Sufijo aleatorio corto (6 caracteres, ~2.000 millones de combinaciones) con crypto.getRandomValues. */
export function randomSuffix(length = 6): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

/** talkId = slug del título + sufijo aleatorio. Cumple TALK_ID y no se puede adivinar para pisar otra carga. */
export function newTalkId(title: string, suffix = randomSuffix()): string {
  return `${slugify(title) || "charla"}-${suffix}`;
}

// ---------- Slides desde el textarea ----------

export interface SlideDraft {
  title: string;
  bullets: string[];
  /** Página del PDF (desde 1), si el título termina en "[p. N]". */
  page?: number;
}

/** "Título [p. 3]" → página 3. También acepta "[pág. 3]" y "[p 3]". */
const PAGE_MARK = /\s*\[\s*p(?:ág|ag)?\.?\s*(\d+)\s*\]\s*$/i;

/**
 * Cada slide es un bloque separado por una línea en blanco. Primera línea = título;
 * las siguientes que empiezan con "-" (o "*", "•") son bullets. Una línea sin guion después del
 * título se toma como bullet igual y se avisa en `warnings`.
 */
export function parseSlidesText(text: string): { slides: SlideDraft[]; warnings: string[] } {
  const warnings: string[] = [];
  const blocks = (text ?? "")
    .replace(/\r\n?/g, "\n")
    .split(/\n[ \t]*\n/)
    .map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean))
    .filter((lines) => lines.length > 0);

  const slides = blocks.map((lines, i) => {
    const bullet = /^[-*•]\s*/;
    let title = "";
    let page: number | undefined;
    let rest = lines;
    if (!bullet.test(lines[0])) {
      title = lines[0].replace(/^#+\s*/, "");
      const mark = PAGE_MARK.exec(title);
      if (mark) {
        page = Number(mark[1]);
        title = title.replace(PAGE_MARK, "");
      }
      rest = lines.slice(1);
    } else {
      warnings.push(`Slide ${i + 1}: la primera línea empieza con guion; falta el título`);
    }
    const bullets = rest.map((l) => {
      if (!bullet.test(l)) warnings.push(`Slide ${i + 1}: "${l}" no empieza con guion; se toma como bullet`);
      return l.replace(bullet, "").trim();
    }).filter(Boolean);
    return page ? { title, bullets, page } : { title, bullets };
  });
  return { slides, warnings };
}

// ---------- Manifiesto ----------

export interface Brand {
  name: string;
  colors: { bg: string; fg: string; accent: string; muted: string };
  fonts: { heading: string; body: string };
  radius: number;
  [extra: string]: unknown;
}

export interface SpeakerInput {
  name: string;
  handle?: string;
  imageKey?: string;
}

/** Lo que manda el formulario a POST /api/jobs/<talkId>/submit (la clave va en un header). */
export interface SubmitInput {
  title: string;
  event: string;
  language?: string;
  audioKey: string;
  slidesPdfKey?: string;
  slidesText: string;
  speakers: SpeakerInput[];
  outro?: { text?: string; seconds?: number | string };
  accent: string;
}

/** Forma del contrato 2 (VIGENTE) más los campos PROPUESTOS que agrega la carga. */
export interface JobManifest {
  talkId: string;
  title: string;
  speaker: string;
  event: string;
  language: string;
  audioKey: string;
  /** Contrato 2 (opcional): imagen de fondo de los clips. Con un MP4 es el mismo archivo que audioKey. */
  videoKey?: string;
  brand: Brand;
  slides: Array<{ id: string; title: string; page?: number; bullets: Array<{ id: string; text: string }> }>;
  // PROPUESTOS (contrato 2, ampliación): el pipeline actual los ignora.
  slidesPdfKey?: string;
  speakers?: Array<{ name: string; handle?: string; imageKey?: string }>;
  outro?: { text: string; seconds: number };
}

const HEX = /^#[0-9a-fA-F]{6}$/;
const MEDIA_EXT = Object.keys(FILE_RULES.media.types);
const PHOTO_EXT = Object.keys(FILE_RULES.photo.types);

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Arma el manifiesto. No valida: para eso está validateManifest. `baseBrand` es la marca de data/charla-agentcore.json. */
export function buildManifest(talkId: string, input: SubmitInput, baseBrand: Brand): JobManifest {
  const { slides } = parseSlidesText(input.slidesText);
  const speakers = (Array.isArray(input.speakers) ? input.speakers : [])
    .map((s) => ({ name: str(s?.name), handle: str(s?.handle) || undefined, imageKey: str(s?.imageKey) || undefined }))
    .filter((s) => s.name || s.handle || s.imageKey);
  const accent = str(input.accent) || baseBrand.colors.accent;
  const event = str(input.event);

  const manifest: JobManifest = {
    talkId,
    title: str(input.title),
    speaker: speakers.map((s) => s.name).filter(Boolean).join(" y ").replace(/ y (?=.* y )/g, ", "),
    event,
    language: str(input.language) || DEFAULT_LANGUAGE,
    audioKey: str(input.audioKey),
    brand: { ...baseBrand, name: event || baseBrand.name, colors: { ...baseBrand.colors, accent: accent.toLowerCase() } },
    slides: slides.map((s, i) => ({
      id: `s${i + 1}`,
      title: s.title,
      bullets: s.bullets.map((text, j) => ({ id: `s${i + 1}b${j + 1}`, text })),
    })),
  };
  // Un MP4 trae imagen: se usa de fondo en los clips (el sonido sigue saliendo de audioKey).
  if (extOf(manifest.audioKey) === "mp4") manifest.videoKey = manifest.audioKey;
  const pdf = str(input.slidesPdfKey);
  if (pdf) {
    manifest.slidesPdfKey = pdf;
    // Contrato 2 (slides[].page): la marca "[p. N]" del título manda; sin marcas, la slide i es la página i.
    const marked = slides.some((s) => s.page !== undefined);
    manifest.slides.forEach((slide, i) => {
      const page = marked ? slides[i].page : i + 1;
      if (page !== undefined) slide.page = page;
    });
  }
  if (speakers.length)
    manifest.speakers = speakers.map(({ name, handle, imageKey }) => ({
      name,
      ...(handle ? { handle } : {}),
      ...(imageKey ? { imageKey } : {}),
    }));
  const outroText = str(input.outro?.text);
  if (outroText) {
    const raw = input.outro?.seconds;
    const seconds = raw === undefined || raw === "" ? DEFAULT_OUTRO_SECONDS : Number(raw);
    manifest.outro = { text: outroText, seconds };
  }
  return manifest;
}

const inRaw = (key: string, talkId: string) => key.startsWith(`raw/${talkId}/`) && !key.includes("..");

/** Reglas del contrato 2 más las de la carga. Cada error dice qué campo falló. Lista vacía = válido. */
export function validateManifest(m: JobManifest): FieldError[] {
  const e: FieldError[] = [];
  const req = (field: string, v: unknown, label: string) => {
    if (!str(v)) e.push({ field, message: `${label} es obligatorio` });
  };

  if (!TALK_ID.test(m.talkId ?? "")) e.push({ field: "talkId", message: "tiene que cumplir ^[a-z0-9-]{1,64}$" });
  req("title", m.title, "El título");
  req("event", m.event, "El evento");
  if (str(m.title).length > 200) e.push({ field: "title", message: "máximo 200 caracteres" });
  if (str(m.event).length > 200) e.push({ field: "event", message: "máximo 200 caracteres" });
  if (!(LANGUAGES as readonly string[]).includes(m.language)) e.push({ field: "language", message: `idioma no soportado: ${m.language}` });

  if (!str(m.audioKey)) e.push({ field: "audioKey", message: "falta el video o audio de la charla" });
  else if (!inRaw(m.audioKey, m.talkId)) e.push({ field: "audioKey", message: `tiene que estar en raw/${m.talkId}/` });
  else if (!MEDIA_EXT.includes(extOf(m.audioKey))) e.push({ field: "audioKey", message: "tiene que ser MP4, M4A o MP3" });
  if (m.videoKey !== undefined && (!inRaw(m.videoKey, m.talkId) || extOf(m.videoKey) !== "mp4"))
    e.push({ field: "videoKey", message: `tiene que ser un MP4 en raw/${m.talkId}/` });

  if (m.slidesPdfKey !== undefined) {
    if (!inRaw(m.slidesPdfKey, m.talkId)) e.push({ field: "slidesPdfKey", message: `tiene que estar en raw/${m.talkId}/` });
    else if (extOf(m.slidesPdfKey) !== "pdf") e.push({ field: "slidesPdfKey", message: "tiene que ser un PDF" });
  }

  if (!Array.isArray(m.slides) || m.slides.length === 0) e.push({ field: "slides", message: "hace falta al menos una slide con un bullet" });
  else {
    if (m.slides.length > 100) e.push({ field: "slides", message: "máximo 100 slides" });
    m.slides.forEach((s, i) => {
      if (!str(s.title)) e.push({ field: `slides[${i}].title`, message: `la slide ${i + 1} no tiene título` });
      if (!s.bullets?.length) e.push({ field: `slides[${i}].bullets`, message: `la slide ${i + 1} necesita al menos un bullet` });
      if (s.page !== undefined) {
        if (!m.slidesPdfKey) e.push({ field: `slides[${i}].page`, message: `la slide ${i + 1} dice una página, pero no hay PDF` });
        else if (!Number.isInteger(s.page) || s.page < 1)
          e.push({ field: `slides[${i}].page`, message: `la página de la slide ${i + 1} tiene que ser un entero desde 1` });
      }
      s.bullets?.forEach((b, j) => {
        if (!str(b.text)) e.push({ field: `slides[${i}].bullets[${j}]`, message: "bullet vacío" });
        else if (b.text.length > 300) e.push({ field: `slides[${i}].bullets[${j}]`, message: "máximo 300 caracteres por bullet" });
      });
    });
  }

  const speakers = m.speakers ?? [];
  if (speakers.length === 0) e.push({ field: "speakers", message: "hace falta al menos un ponente" });
  if (speakers.length > MAX_SPEAKERS) e.push({ field: "speakers", message: `máximo ${MAX_SPEAKERS} ponentes` });
  speakers.forEach((s, i) => {
    if (!str(s.name)) e.push({ field: `speakers[${i}].name`, message: `el ponente ${i + 1} no tiene nombre` });
    if (s.handle !== undefined && !/^@?[\p{L}\p{N}._-]{1,60}$/u.test(s.handle))
      e.push({ field: `speakers[${i}].handle`, message: "la red social va como @usuario, sin espacios" });
    if (s.imageKey !== undefined) {
      if (!inRaw(s.imageKey, m.talkId)) e.push({ field: `speakers[${i}].imageKey`, message: `tiene que estar en raw/${m.talkId}/` });
      else if (!PHOTO_EXT.includes(extOf(s.imageKey))) e.push({ field: `speakers[${i}].imageKey`, message: "la foto tiene que ser PNG, JPG o WebP" });
    }
  });
  if (!str(m.speaker)) e.push({ field: "speaker", message: "falta el nombre de los ponentes" });

  if (!m.brand || !HEX.test(m.brand.colors?.accent ?? "")) e.push({ field: "brand.colors.accent", message: "el color de acento va en hex, por ejemplo #fc9c0c" });

  if (m.outro !== undefined) {
    if (!str(m.outro.text)) e.push({ field: "outro.text", message: "el texto de cierre está vacío" });
    if (!Number.isFinite(m.outro.seconds) || m.outro.seconds <= 0) e.push({ field: "outro.seconds", message: "la duración del cierre tiene que ser mayor que 0" });
    else if (m.outro.seconds > 30) e.push({ field: "outro.seconds", message: "la duración del cierre es de 30 s como máximo" });
  }
  return e;
}

/** Claves de raw/ que el manifiesto referencia, con el tipo esperado (para el HeadObject antes de escribir). */
export function referencedKeys(m: JobManifest): Array<{ field: string; key: string; kind: FileKind }> {
  const out: Array<{ field: string; key: string; kind: FileKind }> = [{ field: "audioKey", key: m.audioKey, kind: "media" }];
  if (m.slidesPdfKey) out.push({ field: "slidesPdfKey", key: m.slidesPdfKey, kind: "pdf" });
  m.speakers?.forEach((s, i) => s.imageKey && out.push({ field: `speakers[${i}].imageKey`, key: s.imageKey, kind: "photo" }));
  return out;
}

/** Revisa lo que devolvió HeadObject: tamaño dentro del límite. El PUT firmado no limita el tamaño; esto sí. */
export function checkStoredObject(kind: FileKind, size: number | undefined, field: string): FieldError | null {
  const rule = FILE_RULES[kind];
  if (!size || size <= 0) return { field, message: "el archivo subido está vacío" };
  if (size > rule.maxBytes) return { field, message: `el archivo subido pesa ${formatBytes(size)}; el máximo es ${formatBytes(rule.maxBytes)}` };
  return null;
}
