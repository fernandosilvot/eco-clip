// Lambda del paso "ExtraerDiapositivas" de la state machine.
// Pasa a PNG las páginas del PDF que usa la charla, las deja en raw/<talkId>/slides/
// y devuelve qué imagen le toca a cada diapositiva.

import { readFile } from "node:fs/promises";
import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { PDFiumLibrary } from "@hyzyla/pdfium";
import { PNG } from "pngjs";
import { pagesFor, scaleFor, slideImageKey, type SlideRef } from "../../src/slide-images.ts";
import { TALK_ID } from "../../src/talk-builder.ts";

const s3 = new S3Client({});

interface Event {
  bucket: string;
  talkId: string;
  slidesPdfKey: string; // raw/...
  slides: SlideRef[];
}

function maxSide(): number {
  const n = Number(process.env.SLIDE_IMAGE_MAX_SIDE);
  if (!Number.isInteger(n) || n <= 0) throw new Error("SLIDE_IMAGE_MAX_SIDE tiene que ser un entero positivo");
  return n;
}

async function toPng({ data, width, height }: { data: Uint8Array; width: number; height: number }): Promise<Uint8Array> {
  const png = new PNG({ width, height });
  png.data = Buffer.from(data.buffer, data.byteOffset, data.byteLength);
  return PNG.sync.write(png, { colorType: 2 }); // RGB: la página ya viene sobre fondo blanco
}

export const handler = async (event: Event) => {
  const { bucket, talkId, slidesPdfKey, slides } = event;
  if (!TALK_ID.test(talkId)) throw new Error("talkId inválido");
  if (!slidesPdfKey.startsWith("raw/")) throw new Error("el PDF tiene que estar en raw/");
  const side = maxSide();

  const pdf = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: slidesPdfKey }));
  const bytes = await pdf.Body!.transformToByteArray();
  const library = await PDFiumLibrary.init({ wasmBinary: await readFile(new URL("pdfium.wasm", import.meta.url)) });
  try {
    const doc = await library.loadDocument(bytes).catch((cause) => {
      throw new Error(`no se pudo abrir ${slidesPdfKey}: tiene que ser un PDF sin contraseña`, { cause });
    });
    try {
      const pages = pagesFor(slides, doc.getPageCount());
      // De a una: cada página descomprimida ocupa varios MB.
      for (const n of new Set(pages.map((p) => p.page))) {
        const page = doc.getPage(n - 1);
        const image = await page.render({ scale: scaleFor(page.getOriginalSize(), side), render: toPng });
        page.close();
        await s3.send(
          new PutObjectCommand({ Bucket: bucket, Key: slideImageKey(talkId, n), Body: image.data, ContentType: "image/png" }),
        );
      }
      return { slideImages: Object.fromEntries(pages.map((p) => [p.slideId, slideImageKey(talkId, p.page)])) };
    } finally {
      doc.destroy();
    }
  } finally {
    library.destroy();
  }
};
