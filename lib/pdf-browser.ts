// Lee el texto de cada página de un PDF en el navegador, con pdfjs-dist cargado solo cuando hace falta
// (import dinámico: no pesa en la carga de /probar). El PDF nunca sale del navegador.
import { slidesTextFromPdf, type PdfLine } from "./probar.ts";

export const MAX_PDF_BYTES = 20 * 1024 * 1024;
export const MAX_PDF_PAGES = 40;

interface TextItemLike {
  str?: string;
  transform?: number[];
  height?: number;
  hasEOL?: boolean;
}

export async function slidesFromPdfFile(
  file: File,
  opts: { pageMarks?: boolean } = {},
): Promise<{ text: string; pages: number; pagesWithoutText: number }> {
  if (file.size > MAX_PDF_BYTES) throw new Error("El PDF pesa más de 20 MB; para la vista previa usa uno más liviano.");
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();

  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  try {
    const total = Math.min(doc.numPages, MAX_PDF_PAGES);
    const pages: PdfLine[][] = [];
    for (let p = 1; p <= total; p++) {
      const page = await doc.getPage(p);
      const content = await page.getTextContent();
      // Junta los trozos de texto en líneas: un trozo nuevo empieza línea si cambia la altura (y) o trae fin de línea.
      const lines: PdfLine[] = [];
      let cur: { text: string; size: number; y: number } | null = null;
      for (const raw of content.items as TextItemLike[]) {
        const str = raw.str ?? "";
        const y = raw.transform?.[5] ?? 0;
        const size = Math.abs(raw.height || raw.transform?.[3] || 0);
        if (cur && Math.abs(cur.y - y) > Math.max(2, size * 0.5)) {
          lines.push({ text: cur.text, size: cur.size });
          cur = null;
        }
        if (str.trim()) {
          if (!cur) cur = { text: str, size, y };
          else {
            cur.text += str;
            cur.size = Math.max(cur.size, size);
          }
        }
        if (raw.hasEOL && cur) {
          lines.push({ text: cur.text, size: cur.size });
          cur = null;
        }
      }
      if (cur) lines.push({ text: cur.text, size: cur.size });
      pages.push(lines);
      page.cleanup();
    }
    const { text, pagesWithoutText } = slidesTextFromPdf(pages, opts);
    return { text, pages: total, pagesWithoutText };
  } finally {
    void doc.destroy();
  }
}
