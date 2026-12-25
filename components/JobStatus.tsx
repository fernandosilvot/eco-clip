"use client";

// Consulta GET /api/jobs/<talkId>/status cada 5 s (contrato 3) hasta que el trabajo termina.
import { useEffect, useState } from "react";
import Link from "next/link";
import { isFinal, stepLabel, type PublicStatus } from "@/lib/job-status";

const POLL_MS = 5000;

export default function JobStatus({ talkId }: { talkId: string }) {
  const [state, setState] = useState<PublicStatus | null>(null);
  const [netError, setNetError] = useState<string | null>(null);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const res = await fetch(`/api/jobs/${talkId}/status`, { cache: "no-store" });
        const body = (await res.json()) as PublicStatus;
        if (stop) return;
        setState(body);
        setNetError(null);
        if (isFinal(body.status) || body.status === "UNAVAILABLE") return;
      } catch {
        if (stop) return;
        setNetError("No se pudo consultar el estado; se reintenta en 5 segundos.");
      }
      timer = setTimeout(tick, POLL_MS);
    };
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [talkId]);

  return (
    <div className="job-status" aria-live="polite" aria-atomic="true">
      {!state && <p>Consultando…</p>}
      {state?.status === "QUEUED" && (
        <>
          <p className="status-pill">Recibida</p>
          <p>Recibimos los archivos. El procesamiento empieza en unos minutos; puedes cerrar esta página y volver con este link.</p>
        </>
      )}
      {state?.status === "RUNNING" && (
        <>
          <p className="status-pill running">En proceso</p>
          <p>{stepLabel(state.step)}…</p>
          {state.startedAt && <p className="note">Empezó: {new Date(state.startedAt).toLocaleString("es")}</p>}
        </>
      )}
      {state?.status === "DONE" && (
        <>
          <p className="status-pill done">Lista</p>
          <p>
            <Link href={`/t/${talkId}`}>Ver la charla →</Link>
          </p>
          {state.talkKey && <p className="note">Resultado en <code>{state.talkKey}</code>.</p>}
        </>
      )}
      {(state?.status === "FAILED" || state?.status === "TIMED_OUT") && (
        <>
          <p className="status-pill failed">{state.status === "FAILED" ? "Falló" : "Se agotó el tiempo"}</p>
          {state.error && (
            <p>
              Error: <code>{state.error}</code>
            </p>
          )}
          {state.cause && <p className="note">{state.cause}</p>}
        </>
      )}
      {state?.status === "UNKNOWN" && <p>El archivo de estado tiene un formato desconocido.</p>}
      {state?.status === "UNAVAILABLE" && <p>Este entorno no tiene bucket conectado: no hay estado para mostrar.</p>}
      {netError && <p className="field-error">{netError}</p>}
    </div>
  );
}
