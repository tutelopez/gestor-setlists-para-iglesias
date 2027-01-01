import {
  fitWithin,
  isPdf,
  MAX_PAGE_BYTES,
  PAGE_SIDE,
  type NewSheetPage,
} from './sheetPages.ts';

/** Its message is written for the person who chose the file. */
export class SheetFileError extends Error {}

const newPageId = () => `hoja-${crypto.randomUUID()}`;

const QUALITIES = [0.72, 0.6, 0.45];

async function toJpeg(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => unknown
): Promise<Uint8Array> {
  for (const side of [PAGE_SIDE, 1200, 900]) {
    const size = fitWithin(width, height, side);
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) break;
    // JPEG has no transparency: without this a PNG would get a black background
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, size.width, size.height);
    await draw(ctx, size.width, size.height);
    for (const quality of QUALITIES) {
      const blob = await new Promise<Blob | null>((done) =>
        canvas.toBlob(done, 'image/jpeg', quality)
      );
      if (blob && blob.size <= MAX_PAGE_BYTES) return new Uint8Array(await blob.arrayBuffer());
    }
  }
  throw new SheetFileError('No se pudo achicar la imagen.');
}

async function readPhoto(file: File): Promise<Uint8Array> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new SheetFileError(`No se pudo abrir "${file.name}". Prueba con una foto JPG o PNG.`);
  }
  try {
    return await toJpeg(bitmap.width, bitmap.height, (ctx, w, h) =>
      ctx.drawImage(bitmap, 0, 0, w, h)
    );
  } finally {
    bitmap.close();
  }
}

/** The same page a quarter turn to the right. It is a new one, because a saved page never changes. */
export async function turnPage(image: Uint8Array): Promise<NewSheetPage> {
  const bitmap = await createImageBitmap(new Blob([image as BlobPart], { type: 'image/jpeg' }));
  try {
    const turned = await toJpeg(bitmap.height, bitmap.width, (ctx, w, h) => {
      ctx.translate(w, 0);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(bitmap, 0, 0, h, w);
    });
    return { id: newPageId(), image: turned };
  } finally {
    bitmap.close();
  }
}

/** The reader is large, so it is downloaded only by whoever adds a PDF. */
async function openPdf(file: File) {
  const [pdfjs, { default: workerUrl }] = await Promise.all([
    import('pdfjs-dist/legacy/build/pdf.min.mjs'),
    import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker&url'),
  ]).catch(() => {
    throw new SheetFileError('Para agregar un PDF hace falta internet. Una foto sí se puede.');
  });
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    // See pdfFiles in vite.config.ts
    wasmUrl: '/pdf/',
    standardFontDataUrl: '/pdf/',
  });
  try {
    return { task, pdf: await task.promise };
  } catch (err) {
    void task.destroy();
    throw new SheetFileError(
      (err as Error).name === 'PasswordException'
        ? `"${file.name}" tiene contraseña.`
        : `No se pudo abrir "${file.name}".`
    );
  }
}

async function readPdf(file: File, room: number): Promise<Uint8Array[]> {
  const { task, pdf } = await openPdf(file);
  try {
    if (pdf.numPages > room) {
      throw new SheetFileError(
        `"${file.name}" tiene ${pdf.numPages} páginas y solo ${room === 1 ? 'entra 1' : `entran ${room}`}. Sube solo las de esta canción.`
      );
    }
    const pages: Uint8Array[] = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const natural = page.getViewport({ scale: 1 });
      // A PDF has no pixels of its own: it is drawn at the size that is going to be saved
      const scale = PAGE_SIDE / Math.max(natural.width, natural.height);
      const full = page.getViewport({ scale });
      pages.push(
        await toJpeg(full.width, full.height, (ctx, width) =>
          page.render({
            canvas: ctx.canvas,
            canvasContext: ctx,
            viewport: page.getViewport({ scale: width / natural.width }),
          }).promise
        )
      );
    }
    return pages;
  } finally {
    void task.destroy();
  }
}

/** Turns photos and PDFs into pages, all or none. `room` is how many more the song can have. */
export async function readSheetFiles(files: File[], room: number): Promise<NewSheetPage[]> {
  const images: Uint8Array[] = [];
  for (const file of files) {
    const left = room - images.length;
    if (left <= 0) throw new SheetFileError(`No entran todas: queda lugar para ${room}.`);
    images.push(...(isPdf(file) ? await readPdf(file, left) : [await readPhoto(file)]));
  }
  return images.map((image) => ({ id: newPageId(), image }));
}
