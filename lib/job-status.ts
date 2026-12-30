// Estado de un trabajo (contrato 3: talks/<talkId>.status.json) tal como lo ve el navegador.
// Solo se devuelven campos conocidos; nada del archivo pasa tal cual. Sin imports de "@/".

export type JobState = "QUEUED" | "RUNNING" | "DONE" | "FAILED" | "TIMED_OUT" | "UNKNOWN" | "UNAVAILABLE";

export interface PublicStatus {
  talkId: string;
  status: JobState;
  step?: string;
  talkKey?: string;
  error?: string;
  cause?: string;
  startedAt?: string;
  finishedAt?: string;
}

const STATES: JobState[] = ["RUNNING", "DONE", "FAILED", "TIMED_OUT"];
const STEP_LABELS: Record<string, string> = {
  transcribe: "Transcribiendo el audio",
  slidesync: "Sincronizando slides y voz",
  render: "Renderizando los clips",
  done: "Terminando",
};

const text = (v: unknown, max = 500) => (typeof v === "string" && v ? v.slice(0, max) : undefined);

/** Hasta el 27-12-2026 el pipeline guardaba el JSON como texto dentro de otro texto ("\"{...}\""): se aceptan los dos. */
function unwrap(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}

export function publicStatus(talkId: string, raw: unknown): PublicStatus {
  const value = unwrap(raw);
  const r = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const status = STATES.includes(r.status as JobState) ? (r.status as JobState) : "UNKNOWN";
  const out: PublicStatus = { talkId, status };
  for (const k of ["step", "talkKey", "error", "cause", "startedAt", "finishedAt"] as const) {
    const v = text(r[k]);
    if (v) out[k] = v;
  }
  return out;
}

export function stepLabel(step?: string): string {
  return (step && STEP_LABELS[step]) || (step ? `Paso: ${step}` : "Procesando");
}

/** Estados en los que ya no hace falta seguir consultando. */
export function isFinal(s: JobState): boolean {
  return s === "DONE" || s === "FAILED" || s === "TIMED_OUT";
}
