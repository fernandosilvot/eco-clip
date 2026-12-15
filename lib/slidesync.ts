// Slide-sync: "el modelo propone, el código decide".
// El modelo devuelve en qué palabra empieza cada bullet. Este módulo valida
// la propuesta y, si no sirve, reparte los bullets por tiempo proporcional.
// Sin imports: se prueba con `node --test` directamente.

export interface Word {
  text: string;
  start: number; // segundos
  end: number;
}

export interface Bullet {
  slideId: string;
  bulletId: string;
  text: string;
}

export interface Proposal {
  slideId: string;
  bulletId: string;
  wordIndexStart: number;
  wordIndexEnd: number;
}

export interface Cue extends Bullet {
  at: number; // segundo en que aparece el bullet
  wordIndex: number;
  source: "model" | "fallback";
}

/** Convierte la salida de Amazon Transcribe (results.items) en palabras con tiempo. */
export function wordsFromTranscribe(
  items: Array<{ type: string; start_time?: string; end_time?: string; alternatives: Array<{ content: string }> }>,
): Word[] {
  const words: Word[] = [];
  for (const it of items) {
    const content = it.alternatives[0]?.content ?? "";
    if (it.type === "punctuation") {
      // La puntuación no trae tiempos: se pega a la palabra anterior.
      if (words.length) words[words.length - 1].text += content;
      continue;
    }
    words.push({ text: content, start: parseFloat(it.start_time ?? "0"), end: parseFloat(it.end_time ?? "0") });
  }
  return words;
}

/** Devuelve los problemas de la propuesta; vacío si es válida. */
export function validate(bullets: Bullet[], proposal: Proposal[], wordCount: number): string[] {
  const errors: string[] = [];
  if (proposal.length !== bullets.length) {
    errors.push(`se esperaban ${bullets.length} bullets y llegaron ${proposal.length}`);
    return errors;
  }
  let prev = -1;
  proposal.forEach((p, i) => {
    const b = bullets[i];
    if (p.slideId !== b.slideId || p.bulletId !== b.bulletId) errors.push(`orden o id distinto en #${i}`);
    if (!Number.isInteger(p.wordIndexStart) || p.wordIndexStart < 0 || p.wordIndexStart >= wordCount)
      errors.push(`índice fuera de rango en #${i}`);
    if (p.wordIndexEnd < p.wordIndexStart) errors.push(`fin antes del inicio en #${i}`);
    if (p.wordIndexStart < prev) errors.push(`no monótono en #${i}`);
    prev = p.wordIndexStart;
  });
  return errors;
}

/** Reparte los bullets de forma uniforme a lo largo del audio. */
export function fallback(bullets: Bullet[], words: Word[]): Cue[] {
  const n = bullets.length;
  return bullets.map((b, i) => {
    const wordIndex = Math.min(words.length - 1, Math.floor((i * words.length) / Math.max(n, 1)));
    return { ...b, wordIndex, at: words[wordIndex]?.start ?? 0, source: "fallback" as const };
  });
}

/** Índices de la subsecuencia no decreciente más larga (la mayor cantidad de bullets que pueden convivir en orden). */
function longestNonDecreasing(values: Array<number | null>): number[] {
  const n = values.length;
  const len: number[] = new Array(n).fill(0);
  const prev: number[] = new Array(n).fill(-1);
  let best = -1;
  for (let i = 0; i < n; i++) {
    if (values[i] == null) continue;
    len[i] = 1;
    for (let j = 0; j < i; j++) {
      if (values[j] != null && values[j]! <= values[i]! && len[j] + 1 > len[i]) {
        len[i] = len[j] + 1;
        prev[i] = j;
      }
    }
    if (best < 0 || len[i] > len[best]) best = i;
  }
  const keep: number[] = [];
  for (let i = best; i >= 0; i = prev[i]) keep.unshift(i);
  return keep;
}

/**
 * Repara una propuesta bullet por bullet: se queda con los bullets que el modelo ubicó bien
 * (índice entero dentro del rango y en orden con los demás) y reparte los otros, de forma
 * proporcional, entre sus vecinos válidos. Sin ningún bullet válido equivale a `fallback`.
 */
export function repair(
  bullets: Bullet[],
  words: Word[],
  proposal: Proposal[],
): { cues: Cue[]; errors: string[] } {
  const errors: string[] = [];
  const key = (b: { slideId: string; bulletId: string }) => `${b.slideId}/${b.bulletId}`;
  const known = new Set(bullets.map(key));
  const byKey = new Map<string, Proposal>();
  for (const p of proposal) {
    const k = key(p);
    if (!known.has(k)) errors.push(`el modelo propuso un bullet que no existe: ${k}`);
    else if (byKey.has(k)) errors.push(`bullet repetido en la propuesta: ${k}`);
    else byKey.set(k, p);
  }

  // Candidato de cada bullet: su wordIndexStart si es entero, está en rango y el fin no queda antes.
  const candidate = bullets.map((b): number | null => {
    const p = byKey.get(key(b));
    if (!p) {
      errors.push(`falta el bullet ${key(b)}`);
      return null;
    }
    const ok =
      Number.isInteger(p.wordIndexStart) &&
      p.wordIndexStart >= 0 &&
      p.wordIndexStart < words.length &&
      !(p.wordIndexEnd < p.wordIndexStart);
    if (!ok) errors.push(`índice inválido en ${key(b)}`);
    return ok ? p.wordIndexStart : null;
  });

  // Un solo índice descolocado (aunque esté en rango) no debe invalidar a todos los que le siguen.
  const kept = new Set(longestNonDecreasing(candidate));
  bullets.forEach((b, i) => {
    if (candidate[i] != null && !kept.has(i)) errors.push(`fuera de orden: ${key(b)}`);
  });
  if (!kept.size) return { cues: fallback(bullets, words), errors };

  const n = bullets.length;
  const last = Math.max(words.length - 1, 0);
  const wordIndex = bullets.map((_, i) => (kept.has(i) ? candidate[i]! : -1));
  // Anclas virtuales en los extremos para repartir lo que quede antes del primero y después del último.
  let a = -1;
  for (let i = 0; i < n; i++) {
    if (kept.has(i)) {
      a = i;
      continue;
    }
    let b = i + 1;
    while (b < n && !kept.has(b)) b++;
    const wa = a < 0 ? 0 : wordIndex[a];
    const wb = b >= n ? last : wordIndex[b];
    wordIndex[i] = Math.min(last, Math.max(wa, Math.round(wa + ((wb - wa) * (i - a)) / (b - a))));
  }
  return {
    cues: bullets.map((b, i) => ({
      ...b,
      wordIndex: wordIndex[i],
      at: words[wordIndex[i]]?.start ?? 0,
      source: kept.has(i) ? ("model" as const) : ("fallback" as const),
    })),
    errors,
  };
}

export function resolveCues(
  bullets: Bullet[],
  words: Word[],
  proposal: Proposal[] | null,
): { cues: Cue[]; errors: string[] } {
  if (!proposal) return { cues: fallback(bullets, words), errors: ["sin propuesta del modelo"] };
  const errors = validate(bullets, proposal, words.length);
  if (!errors.length) {
    return {
      cues: proposal.map((p, i) => ({
        ...bullets[i],
        wordIndex: p.wordIndexStart,
        at: words[p.wordIndexStart].start,
        source: "model" as const,
      })),
      errors: [],
    };
  }
  // Propuesta con fallas: se conserva lo que sirve y se reparan solo los bullets malos.
  return repair(bullets, words, proposal);
}

/** Agrupa palabras en subtítulos de 1 a 4 palabras, cortando por pausas o puntuación. */
export function captionGroups(words: Word[], maxWords = 4, maxGap = 0.8): Word[][] {
  const groups: Word[][] = [];
  let cur: Word[] = [];
  for (const w of words) {
    const last = cur[cur.length - 1];
    const gap = last ? w.start - last.end : 0;
    if (cur.length >= maxWords || gap > maxGap) {
      groups.push(cur);
      cur = [];
    }
    cur.push(w);
    if (/[.!?…]$/.test(w.text)) {
      groups.push(cur);
      cur = [];
    }
  }
  if (cur.length) groups.push(cur);
  return groups;
}
