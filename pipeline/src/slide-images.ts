// Qué página del PDF es cada diapositiva y dónde queda su imagen.
// No abre el PDF ni llama a AWS, así se prueba sin red.

import type { Manifest } from "./talk-builder.ts";

export type SlideRef = Pick<Manifest["slides"][number], "id" | "page" | "imageKey">;

/** Página (desde 1) de cada diapositiva. Las que ya traen su imagen en el manifiesto quedan afuera. */
export function pagesFor(slides: SlideRef[], pageCount: number): Array<{ slideId: string; page: number }> {
  const pending = slides.map((s, i) => ({ ...s, position: i + 1 })).filter((s) => !s.imageKey);
  // Sin "page" vale el orden, pero solo si coincide la cantidad: si no, saldría otra diapositiva sin que nadie lo note.
  const missing = pending.filter((s) => s.page === undefined);
  if (missing.length && slides.length !== pageCount)
    throw new Error(
      `el PDF tiene ${pageCount} páginas y el manifiesto ${slides.length} diapositivas: falta slides[].page en ${missing.map((s) => s.id).join(", ")}`,
    );
  return pending.map(({ id, page, position }) => {
    const n = page ?? position;
    if (!Number.isInteger(n) || n < 1 || n > pageCount) throw new Error(`la diapositiva ${id} pide la página ${n} y el PDF tiene ${pageCount}`);
    return { slideId: id, page: n };
  });
}

export const slideImageKey = (talkId: string, page: number) => `raw/${talkId}/slides/page-${String(page).padStart(3, "0")}.png`;

/** Escala para que la página entre en un cuadrado de `side` píxeles sin deformarse. */
export const scaleFor = (size: { originalWidth: number; originalHeight: number }, side: number) =>
  side / Math.max(size.originalWidth, size.originalHeight);

/** Completa slides[].imageKey con las imágenes del PDF. Lo que ya venía en el manifiesto manda. */
export function withSlideImages(manifest: Manifest, images: Record<string, string> = {}): Manifest {
  return { ...manifest, slides: manifest.slides.map((s) => (s.imageKey || !images[s.id] ? s : { ...s, imageKey: images[s.id] })) };
}
