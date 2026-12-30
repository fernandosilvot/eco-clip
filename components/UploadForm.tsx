"use client";

// Formulario de /nueva: valida en el navegador con las mismas funciones que el servidor (lib/manifest.ts),
// pide links firmados a /api/jobs, sube cada archivo directo a S3 (con progreso) y al final envía el
// manifiesto a /api/jobs/<talkId>/submit. Ningún archivo pasa por Next (Amplify corta a los 60 s).

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  DEFAULT_LANGUAGE,
  DEFAULT_OUTRO_SECONDS,
  FILE_RULES,
  LANGUAGES,
  MAX_SPEAKERS,
  buildManifest,
  checkFile,
  formatBytes,
  normalizeFileName,
  parseSlidesText,
  validateManifest,
  type Brand,
  type FieldError,
  type SubmitInput,
} from "@/lib/manifest";

// Igual a UPLOAD_KEY_HEADER de lib/upload-key.ts (ese módulo usa node:crypto y no entra al navegador).
const UPLOAD_KEY_HEADER = "x-upload-key";

type SpeakerForm = { name: string; handle: string; photo: File | null };
type Phase = "idle" | "requesting" | "uploading" | "submitting";
type Planned = { role: string; key: string; url: string; contentType: string };

const LANGUAGE_LABELS: Record<string, string> = {
  "es-US": "Español (Latinoamérica)",
  "es-ES": "Español (España)",
  "en-US": "Inglés (EE. UU.)",
  "pt-BR": "Portugués (Brasil)",
};

const SLIDES_PLACEHOLDER = `Qué es AgentCore
- Un runtime para agentes en producción
- Gateways MCP con SigV4

Cómo lo usamos
- Un agente por API
- Herramientas generadas desde OpenAPI`;

const accept = (kind: keyof typeof FILE_RULES) =>
  Object.entries(FILE_RULES[kind].types)
    .flatMap(([ext, type]) => [`.${ext}`, type])
    .join(",");

/** A qué campo del formulario apunta cada error (para el enlace del resumen y el texto bajo el campo). */
function inputIdFor(field: string): string {
  if (field === "title") return "f-title";
  if (field === "event") return "f-event";
  if (field === "language") return "f-language";
  if (field === "audioKey" || field === "media") return "f-media";
  if (field === "slidesPdfKey" || field === "slidesPdf") return "f-pdf";
  if (field.startsWith("slides")) return "f-slides";
  if (field === "speakers" || field === "speaker") return "f-sp-0-name";
  let m = /^speakers\[(\d)\]\.(name|handle|imageKey)$/.exec(field);
  if (m) return `f-sp-${m[1]}-${m[2] === "imageKey" ? "photo" : m[2]}`;
  m = /^speaker-(\d)$/.exec(field);
  if (m) return `f-sp-${m[1]}-photo`;
  if (field === "outro.text") return "f-outro-text";
  if (field === "outro.seconds") return "f-outro-seconds";
  if (field.startsWith("brand")) return "f-accent";
  if (field === "key") return "f-key";
  return "f-title";
}

function putFile(url: string, file: File, contentType: string, onProgress: (loaded: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`S3 respondió ${xhr.status} al subir ${file.name}`));
    xhr.onerror = () => reject(new Error(`no se pudo subir ${file.name} (red o CORS del bucket)`));
    xhr.send(file);
  });
}

export default function UploadForm({ baseBrand }: { baseBrand: Brand }) {
  const router = useRouter();
  const summaryRef = useRef<HTMLDivElement>(null);
  const [title, setTitle] = useState("");
  const [event, setEvent] = useState("");
  const [language, setLanguage] = useState(DEFAULT_LANGUAGE);
  const [media, setMedia] = useState<File | null>(null);
  const [pdf, setPdf] = useState<File | null>(null);
  const [slidesText, setSlidesText] = useState("");
  const [speakers, setSpeakers] = useState<SpeakerForm[]>([{ name: "", handle: "", photo: null }]);
  const [outroText, setOutroText] = useState("");
  const [outroSeconds, setOutroSeconds] = useState(String(DEFAULT_OUTRO_SECONDS));
  const [accent, setAccent] = useState(baseBrand.colors.accent);
  const [key, setKey] = useState("");
  const [errors, setErrors] = useState<FieldError[]>([]);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState<Record<string, { name: string; loaded: number; total: number }>>({});
  const [pdfMsg, setPdfMsg] = useState<{ kind: "ok" | "error" | "busy"; text: string } | null>(null);

  const parsed = useMemo(() => parseSlidesText(slidesText), [slidesText]);
  const busy = phase !== "idle";

  const files = (): Array<{ role: string; file: File }> => [
    ...(media ? [{ role: "media", file: media }] : []),
    ...(pdf ? [{ role: "slidesPdf", file: pdf }] : []),
    ...speakers.flatMap((s, i) => (s.photo ? [{ role: `speaker-${i}`, file: s.photo }] : [])),
  ];

  /** Lo que se manda a submit, con las claves de S3 que devolvió /api/jobs (o de muestra para validar antes). */
  const submitInput = (keyFor: (role: string) => string | undefined): SubmitInput => ({
    title,
    event,
    language,
    audioKey: keyFor("media") ?? "",
    slidesPdfKey: keyFor("slidesPdf"),
    slidesText,
    speakers: speakers.map((s, i) => ({ name: s.name, handle: s.handle, imageKey: keyFor(`speaker-${i}`) })),
    outro: outroText.trim() ? { text: outroText, seconds: outroSeconds } : undefined,
    accent,
  });

  function localErrors(): FieldError[] {
    const out: FieldError[] = [];
    if (!key) out.push({ field: "key", message: "Escribe la clave del equipo" });
    if (!media) out.push({ field: "media", message: "Falta el video o audio de la charla" });
    for (const { role, file } of files()) {
      const r = checkFile({ role, name: file.name, type: file.type, size: file.size });
      if ("message" in r) out.push({ field: role, message: r.message });
    }
    // Validación del manifiesto con claves de muestra: los mismos mensajes que dará el servidor.
    const preview = "vista-previa";
    const byRole = new Map(files().map(({ role, file }) => [role, `raw/${preview}/${normalizeFileName(file.name)}`]));
    const m = buildManifest(preview, submitInput((r) => byRole.get(r)), baseBrand);
    out.push(...validateManifest(m).filter((e) => e.field !== "talkId" && !(e.field === "audioKey" && !media)));
    return out;
  }

  function fail(list: FieldError[]) {
    setErrors(list);
    setPhase("idle");
    requestAnimationFrame(() => summaryRef.current?.focus());
  }

  /** Llena "Slides" con el texto del PDF, con la página de cada slide ("[p. N]") para el contrato 2. */
  async function readPdf() {
    if (!pdf) return;
    if (slidesText.trim()) {
      setPdfMsg({ kind: "error", text: "Vacía el campo Slides para llenarlo desde el PDF." });
      return;
    }
    setPdfMsg({ kind: "busy", text: "Leyendo el PDF…" });
    try {
      const { slidesFromPdfFile } = await import("@/lib/pdf-browser");
      const r = await slidesFromPdfFile(pdf, { pageMarks: true });
      if (!r.text) {
        setPdfMsg({ kind: "error", text: "El PDF no tiene texto para leer (¿son imágenes?). Escribe las slides a mano." });
        return;
      }
      setSlidesText(r.text);
      const skipped = r.pagesWithoutText ? ` Sin texto: ${r.pagesWithoutText} (quedaron fuera).` : "";
      setPdfMsg({ kind: "ok", text: `Listo: ${r.pages} páginas leídas.${skipped} Revisa títulos y bullets antes de enviar.` });
    } catch (err) {
      setPdfMsg({ kind: "error", text: err instanceof Error ? err.message : "No se pudo leer el PDF." });
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const local = localErrors();
    if (local.length) return fail(local);
    setErrors([]);

    try {
      setPhase("requesting");
      const list = files();
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json", [UPLOAD_KEY_HEADER]: key },
        body: JSON.stringify({ title, files: list.map(({ role, file }) => ({ role, name: file.name, type: file.type, size: file.size })) }),
      });
      const job = await res.json().catch(() => ({}));
      if (!res.ok) return fail(job.errors ?? [{ field: "key", message: job.error ?? `Error ${res.status}` }]);

      const uploads = job.uploads as Planned[];
      const talkId = job.talkId as string;
      setPhase("uploading");
      setProgress(Object.fromEntries(list.map(({ role, file }) => [role, { name: file.name, loaded: 0, total: file.size }])));
      await Promise.all(
        uploads.map((u) => {
          const file = list.find((f) => f.role === u.role)!.file;
          return putFile(u.url, file, u.contentType, (loaded) =>
            setProgress((p) => ({ ...p, [u.role]: { ...p[u.role], loaded } })),
          );
        }),
      );

      setPhase("submitting");
      const keyFor = (role: string) => uploads.find((u) => u.role === role)?.key;
      const sub = await fetch(`/api/jobs/${talkId}/submit`, {
        method: "POST",
        headers: { "Content-Type": "application/json", [UPLOAD_KEY_HEADER]: key },
        body: JSON.stringify(submitInput(keyFor)),
      });
      const done = await sub.json().catch(() => ({}));
      if (!sub.ok) return fail(done.errors ?? [{ field: "title", message: done.error ?? `Error ${sub.status}` }]);
      router.push(`/estado/${talkId}`);
    } catch (err) {
      fail([{ field: "media", message: err instanceof Error ? err.message : String(err) }]);
    }
  }

  const errorFor = (id: string) => errors.filter((e) => inputIdFor(e.field) === id);
  const fieldProps = (id: string) => {
    const errs = errorFor(id);
    return {
      id,
      "aria-invalid": errs.length > 0 || undefined,
      "aria-describedby": [`${id}-hint`, errs.length ? `${id}-err` : ""].filter(Boolean).join(" "),
    };
  };
  const ErrorText = ({ id }: { id: string }) => {
    const errs = errorFor(id);
    return errs.length ? (
      <p className="field-error" id={`${id}-err`}>
        {errs.map((e) => e.message).join(". ")}
      </p>
    ) : null;
  };
  const Hint = ({ id, children }: { id: string; children: React.ReactNode }) => (
    <p className="hint" id={`${id}-hint`}>
      {children}
    </p>
  );

  const setSpeaker = (i: number, patch: Partial<SpeakerForm>) =>
    setSpeakers((list) => list.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  const totalBytes = Object.values(progress).reduce((a, p) => a + p.total, 0);
  const loadedBytes = Object.values(progress).reduce((a, p) => a + p.loaded, 0);

  return (
    <form className="upload-form" onSubmit={onSubmit} noValidate>
      {errors.length > 0 && (
        <div className="error-summary" role="alert" tabIndex={-1} ref={summaryRef} aria-labelledby="error-summary-title">
          <h2 id="error-summary-title">Revisa {errors.length === 1 ? "este campo" : `estos ${errors.length} campos`}</h2>
          <ul>
            {errors.map((e, i) => (
              <li key={i}>
                <a href={`#${inputIdFor(e.field)}`}>{e.message}</a>
              </li>
            ))}
          </ul>
        </div>
      )}

      <fieldset disabled={busy}>
        <legend>La charla</legend>
        <div className="field">
          <label htmlFor="f-title">Título</label>
          <input {...fieldProps("f-title")} value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={200} />
          <Hint id="f-title">También forma la dirección de la charla.</Hint>
          <ErrorText id="f-title" />
        </div>
        <div className="field">
          <label htmlFor="f-event">Evento</label>
          <input {...fieldProps("f-event")} value={event} onChange={(e) => setEvent(e.target.value)} required maxLength={200} />
          <Hint id="f-event">Por ejemplo: AWS AI User Group Argentina · Meetup #2.</Hint>
          <ErrorText id="f-event" />
        </div>
        <div className="field">
          <label htmlFor="f-language">Idioma de la charla</label>
          <select {...fieldProps("f-language")} value={language} onChange={(e) => setLanguage(e.target.value)}>
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {LANGUAGE_LABELS[l]} ({l})
              </option>
            ))}
          </select>
          <Hint id="f-language">Amazon Transcribe usa este idioma.</Hint>
          <ErrorText id="f-language" />
        </div>
      </fieldset>

      <fieldset disabled={busy}>
        <legend>Archivos</legend>
        <div className="field">
          <label htmlFor="f-media">Video o audio de la charla</label>
          <input {...fieldProps("f-media")} type="file" accept={accept("media")} required onChange={(e) => setMedia(e.target.files?.[0] ?? null)} />
          <Hint id="f-media">MP4, M4A o MP3, hasta 2 GB. Obligatorio.{media && ` Elegido: ${media.name} (${formatBytes(media.size)}).`}</Hint>
          <ErrorText id="f-media" />
        </div>
        <div className="field">
          <label htmlFor="f-pdf">PDF de las slides (opcional)</label>
          <input
            {...fieldProps("f-pdf")}
            type="file"
            accept={accept("pdf")}
            onChange={(e) => {
              setPdf(e.target.files?.[0] ?? null);
              setPdfMsg(null);
            }}
          />
          <Hint id="f-pdf">
            Hasta 50 MB. Con el PDF, cada clip muestra la imagen de su slide.{pdf && ` Elegido: ${pdf.name} (${formatBytes(pdf.size)}).`}
          </Hint>
          {pdf && (
            <button type="button" className="button secondary" onClick={readPdf} disabled={pdfMsg?.kind === "busy"}>
              Leer los textos del PDF
            </button>
          )}
          {pdfMsg && (
            <p className={pdfMsg.kind === "error" ? "field-error-inline" : "note"} role="status">
              {pdfMsg.text}
            </p>
          )}
          <ErrorText id="f-pdf" />
        </div>
      </fieldset>

      <fieldset disabled={busy}>
        <legend>Slides y bullets</legend>
        <div className="slides-editor">
          <div className="field">
            <label htmlFor="f-slides">Slides</label>
            <textarea {...fieldProps("f-slides")} rows={12} value={slidesText} onChange={(e) => setSlidesText(e.target.value)} placeholder={SLIDES_PLACEHOLDER} required />
            <Hint id="f-slides">
              Una slide por bloque, separadas por una línea en blanco. Primera línea: el título. Debajo, cada bullet en
              una línea que empieza con “-”. Al menos una slide con un bullet. Con PDF, “[p. 3]” al final del título dice
              qué página es; sin marcas, la slide 1 es la página 1, la 2 la página 2, y así.
            </Hint>
            <ErrorText id="f-slides" />
          </div>
          <div className="slides-preview" aria-live="polite">
            <p className="preview-title">
              Vista previa: {parsed.slides.length} {parsed.slides.length === 1 ? "slide" : "slides"},{" "}
              {parsed.slides.reduce((a, s) => a + s.bullets.length, 0)} bullets
            </p>
            {parsed.slides.length === 0 ? (
              <p className="note">Todavía no hay slides.</p>
            ) : (
              <ol>
                {parsed.slides.map((s, i) => (
                  <li key={i}>
                    <strong>{s.title || <em className="field-error-inline">sin título</em>}</strong>
                    {s.page !== undefined && <span className="note"> · p. {s.page}</span>}
                    {s.bullets.length ? (
                      <ul>
                        {s.bullets.map((b, j) => (
                          <li key={j}>{b}</li>
                        ))}
                      </ul>
                    ) : (
                      <p className="field-error-inline">sin bullets</p>
                    )}
                  </li>
                ))}
              </ol>
            )}
            {parsed.warnings.length > 0 && (
              <ul className="warnings">
                {parsed.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </fieldset>

      <fieldset disabled={busy}>
        <legend>Ponentes (hasta {MAX_SPEAKERS})</legend>
        {speakers.map((s, i) => (
          <div className="speaker" key={i} role="group" aria-labelledby={`sp-${i}-title`}>
            <p className="speaker-title" id={`sp-${i}-title`}>
              Ponente {i + 1}
            </p>
            <div className="field">
              <label htmlFor={`f-sp-${i}-name`}>Nombre</label>
              <input {...fieldProps(`f-sp-${i}-name`)} value={s.name} onChange={(e) => setSpeaker(i, { name: e.target.value })} required maxLength={120} />
              <Hint id={`f-sp-${i}-name`}>Obligatorio.</Hint>
              <ErrorText id={`f-sp-${i}-name`} />
            </div>
            <div className="field">
              <label htmlFor={`f-sp-${i}-handle`}>Red social (opcional)</label>
              <input {...fieldProps(`f-sp-${i}-handle`)} value={s.handle} onChange={(e) => setSpeaker(i, { handle: e.target.value })} placeholder="@usuario" maxLength={61} />
              <Hint id={`f-sp-${i}-handle`}>Se muestra en los clips.</Hint>
              <ErrorText id={`f-sp-${i}-handle`} />
            </div>
            <div className="field">
              <label htmlFor={`f-sp-${i}-photo`}>Foto (opcional)</label>
              <input {...fieldProps(`f-sp-${i}-photo`)} type="file" accept={accept("photo")} onChange={(e) => setSpeaker(i, { photo: e.target.files?.[0] ?? null })} />
              <Hint id={`f-sp-${i}-photo`}>PNG, JPG o WebP, hasta 10 MB.</Hint>
              <ErrorText id={`f-sp-${i}-photo`} />
            </div>
            {speakers.length > 1 && (
              <button type="button" className="secondary" onClick={() => setSpeakers((l) => l.filter((_, j) => j !== i))}>
                Quitar ponente {i + 1}
              </button>
            )}
          </div>
        ))}
        {speakers.length < MAX_SPEAKERS && (
          <button type="button" className="secondary" onClick={() => setSpeakers((l) => [...l, { name: "", handle: "", photo: null }])}>
            Agregar ponente
          </button>
        )}
      </fieldset>

      <fieldset disabled={busy}>
        <legend>Cierre y marca</legend>
        <div className="field">
          <label htmlFor="f-outro-text">Texto de cierre (opcional)</label>
          <input {...fieldProps("f-outro-text")} value={outroText} onChange={(e) => setOutroText(e.target.value)} maxLength={200} placeholder="Sígueme para la próxima charla" />
          <Hint id="f-outro-text">Aparece al final de cada clip.</Hint>
          <ErrorText id="f-outro-text" />
        </div>
        <div className="field">
          <label htmlFor="f-outro-seconds">Duración del cierre, en segundos</label>
          <input {...fieldProps("f-outro-seconds")} type="number" min={1} max={30} step={0.5} inputMode="decimal" value={outroSeconds} onChange={(e) => setOutroSeconds(e.target.value)} />
          <Hint id="f-outro-seconds">Por defecto {DEFAULT_OUTRO_SECONDS} s. Solo se usa si hay texto de cierre.</Hint>
          <ErrorText id="f-outro-seconds" />
        </div>
        <div className="field">
          <label htmlFor="f-accent">Color de acento</label>
          <div className="color-row">
            <input {...fieldProps("f-accent")} type="color" value={accent} onChange={(e) => setAccent(e.target.value)} />
            <code>{accent}</code>
          </div>
          <Hint id="f-accent">El resto de la marca (fondo, texto, tipografías) sale de la plantilla base.</Hint>
          <ErrorText id="f-accent" />
        </div>
      </fieldset>

      <fieldset disabled={busy}>
        <legend>Envío</legend>
        <div className="field">
          <label htmlFor="f-key">Clave del equipo</label>
          <input {...fieldProps("f-key")} type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} required />
          <Hint id="f-key">Sin la clave no se sube nada: procesar una charla tiene costo en AWS.</Hint>
          <ErrorText id="f-key" />
        </div>
        <button type="submit" className="primary">
          {phase === "idle" && "Subir y procesar"}
          {phase === "requesting" && "Preparando la subida…"}
          {phase === "uploading" && "Subiendo archivos…"}
          {phase === "submitting" && "Enviando a procesar…"}
        </button>
      </fieldset>

      {phase === "uploading" && (
        <div className="upload-progress" aria-live="polite">
          <p>
            Subiendo {formatBytes(loadedBytes)} de {formatBytes(totalBytes)}. No cierres esta pestaña.
          </p>
          {Object.entries(progress).map(([role, p]) => (
            <div key={role} className="progress-row">
              <label htmlFor={`p-${role}`}>{p.name}</label>
              <progress id={`p-${role}`} max={p.total} value={p.loaded}>
                {Math.round((100 * p.loaded) / p.total)} %
              </progress>
            </div>
          ))}
        </div>
      )}
    </form>
  );
}
