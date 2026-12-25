"use client";

// /probar: el visitante pega sus slides (o elige un PDF) y ve en el navegador cómo quedaría un clip 9:16.
// Sin clave y sin costo: nada sale del navegador. La lógica de tiempos está en lib/probar.ts (con tests).
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { buildTrialClip, frameAt, DEFAULT_ACCENT } from "@/lib/probar";

export const EXAMPLE_SLIDES = `Por qué nadie ve tu charla
- La grabación llega tarde, si es que llega
- Es horizontal y las slides no se leen en el teléfono

Lo que ya tienes
- El PDF de tus slides
- El audio o el video de la charla

Lo que te llevas
- Clips verticales con subtítulos
- Cada bullet aparece cuando lo dices
- Un mini-sitio para compartir`;

const BG = "#0b1320";
const FG = "#f4f1ea";
const MUTED = "#8aa0b8";

export default function TrialStudio() {
  const ids = { title: useId(), slides: useId(), slidesHint: useId(), pdf: useId(), pdfHint: useId(), accent: useId(), seek: useId() };
  const [title, setTitle] = useState("");
  const [slidesText, setSlidesText] = useState(EXAMPLE_SLIDES);
  const [accent, setAccent] = useState(DEFAULT_ACCENT);
  const [pdfMsg, setPdfMsg] = useState<{ kind: "ok" | "error" | "busy"; text: string } | null>(null);

  const clip = useMemo(() => buildTrialClip(slidesText, { title, accent }), [slidesText, title, accent]);

  // Reloj: requestAnimationFrame mientras se reproduce. Cambiar el texto vuelve al inicio.
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const last = useRef<number | null>(null);
  useEffect(() => {
    setT(0);
    setPlaying(false);
  }, [clip]);
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = (now: number) => {
      if (last.current != null) {
        const dt = (now - last.current) / 1000;
        setT((prev) => {
          const next = prev + dt;
          if (next >= clip.duration) {
            setPlaying(false);
            return clip.duration;
          }
          return next;
        });
      }
      last.current = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      last.current = null;
    };
  }, [playing, clip.duration]);

  const ended = t >= clip.duration;
  const toggle = () => {
    if (ended) setT(0);
    setPlaying((p) => (ended ? true : !p));
  };

  const f = frameAt(clip, t);
  const slide = f.slideIndex >= 0 ? clip.slides[f.slideIndex] : null;

  async function onPdf(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setPdfMsg({ kind: "busy", text: `Leyendo ${file.name}…` });
    try {
      const { slidesFromPdfFile } = await import("@/lib/pdf-browser");
      const r = await slidesFromPdfFile(file);
      if (!r.text) {
        setPdfMsg({
          kind: "error",
          text: "No encontramos texto en ese PDF: sus slides parecen imágenes. Escribe los bullets a mano (la versión completa saca los colores de esas imágenes).",
        });
        return;
      }
      setSlidesText(r.text);
      if (!title) setTitle(r.text.split("\n")[0]);
      setPdfMsg({
        kind: "ok",
        text: `Listo: leímos ${r.pages} ${r.pages === 1 ? "página" : "páginas"}${r.pagesWithoutText ? ` (${r.pagesWithoutText} sin texto, se saltaron)` : ""}. Revisa y corrige los bullets abajo.`,
      });
    } catch (err) {
      setPdfMsg({ kind: "error", text: err instanceof Error && err.message.startsWith("El PDF") ? err.message : "No pudimos leer ese PDF. Prueba con otro o escribe los bullets a mano." });
    }
  }

  return (
    <div className="trial">
      <form className="upload-form trial-form" onSubmit={(e) => { e.preventDefault(); toggle(); }}>
        <div className="field">
          <label htmlFor={ids.slides}>Tus slides</label>
          <textarea
            id={ids.slides}
            rows={13}
            value={slidesText}
            onChange={(e) => setSlidesText(e.target.value)}
            aria-describedby={ids.slidesHint}
            spellCheck
          />
          <p className="hint" id={ids.slidesHint}>
            Una slide por bloque, separadas por una línea en blanco. Primera línea: el título. Debajo, cada bullet en una
            línea que empieza con “-”. Es el mismo formato de la carga completa.
          </p>
          <button type="button" className="secondary" onClick={() => setSlidesText(EXAMPLE_SLIDES)}>
            Volver al ejemplo
          </button>
          {clip.warnings.length > 0 && (
            <ul className="warnings" aria-live="polite">
              {clip.warnings.slice(0, 4).map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="field">
          <label htmlFor={ids.pdf}>O lee los textos de tu PDF (opcional)</label>
          <input id={ids.pdf} type="file" accept=".pdf,application/pdf" onChange={onPdf} aria-describedby={ids.pdfHint} />
          <p className="hint" id={ids.pdfHint}>
            El PDF se lee en tu navegador y no se sube a ningún lado. Por página: el texto más grande es el título y el resto, bullets.
          </p>
          {pdfMsg && (
            <p className={pdfMsg.kind === "error" ? "field-error" : "hint"} role={pdfMsg.kind === "error" ? "alert" : "status"}>
              {pdfMsg.text}
            </p>
          )}
        </div>

        <div className="trial-row">
          <div className="field">
            <label htmlFor={ids.title}>Título del clip (opcional)</label>
            <input id={ids.title} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder={clip.slides[0]?.title || "Tu charla"} />
          </div>
          <div className="field">
            <label htmlFor={ids.accent}>Color de acento</label>
            <div className="color-row">
              <input id={ids.accent} type="color" value={accent} onChange={(e) => setAccent(e.target.value)} />
              <code>{clip.accent}</code>
            </div>
          </div>
        </div>
        <button type="submit" className="primary">
          {playing ? "Pausar la vista previa" : ended ? "Ver de nuevo" : "Reproducir la vista previa"}
        </button>
      </form>

      <div className="player">
        <div
          className="frame trial-frame"
          style={{ background: BG, color: FG, borderRadius: 14 }}
          role="group"
          aria-label={`Clip vertical 9:16 de “${clip.title}”: ${clip.slides.length} ${clip.slides.length === 1 ? "slide" : "slides"}, ${Math.round(clip.duration)} segundos`}
        >
          <div className="frame-top" style={{ color: MUTED }}>
            <span>Eco·clip · vista previa</span>
            <span className="audio-badge" style={{ borderColor: MUTED }}>
              🔇 subtítulos de ejemplo
            </span>
          </div>

          {f.phase === "intro" && (
            <div className="trial-card trial-in" key="intro">
              <p className="trial-kicker" style={{ color: accent }}>Una charla en 9:16</p>
              <h3 className="trial-title">{clip.title}</h3>
            </div>
          )}

          {f.phase === "slide" && slide && (
            <>
              {clip.title !== slide.title && <div className="hook">{clip.title}</div>}
              <div className="slide trial-in" key={f.slideIndex} style={{ borderColor: accent, borderRadius: 10 }}>
                <p className="trial-count" style={{ color: MUTED }}>
                  {f.slideIndex + 1}/{clip.slides.length}
                </p>
                <h3>{slide.title || "Sin título"}</h3>
                <ul>
                  {slide.bullets.map((b, i) => (
                    <li key={i} className={i < f.visibleBullets ? "in" : ""}>
                      <span style={{ background: accent }} />
                      {b.text}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="caption" aria-hidden="true">
                {f.caption.map((w, i) => (
                  <span key={i} style={i === f.activeWord ? { color: BG, background: accent } : undefined}>
                    {w.text}
                  </span>
                ))}
              </div>
            </>
          )}

          {(f.phase === "outro" || f.phase === "end") && (
            <div className="trial-card trial-in" key="outro">
              <p className="trial-kicker" style={{ color: accent }}>Listo para Reels, TikTok y Shorts</p>
              <h3 className="trial-title">Tu charla sigue sonando.</h3>
              <p className="trial-brand">
                Eco<span style={{ color: accent }}>·</span>clip
              </p>
            </div>
          )}

          {!playing && (
            <button className="big-play" type="button" onClick={toggle} aria-label={ended ? "Ver de nuevo la vista previa" : "Reproducir la vista previa"} style={{ background: accent, color: BG }}>
              {ended ? "↻" : "▶"}
            </button>
          )}
          <div className="bar" style={{ background: MUTED }}>
            <div style={{ width: `${f.progress * 100}%`, background: accent }} />
          </div>
        </div>
        <div className="controls">
          <button type="button" onClick={toggle}>
            {playing ? "Pausa" : ended ? "Repetir" : "Reproducir"}
          </button>
          <label htmlFor={ids.seek} className="sr-only">
            Posición en la vista previa
          </label>
          <input
            id={ids.seek}
            className="seek"
            type="range"
            min={0}
            max={clip.duration}
            step={0.1}
            value={Math.min(t, clip.duration)}
            onChange={(e) => {
              setPlaying(false);
              setT(Number(e.target.value));
            }}
            aria-valuetext={`${t.toFixed(1)} de ${clip.duration.toFixed(1)} segundos`}
          />
          <span className="time">
            {t.toFixed(1).replace(".", ",")} s / {clip.duration.toFixed(1).replace(".", ",")} s
          </span>
        </div>
      </div>
    </div>
  );
}
