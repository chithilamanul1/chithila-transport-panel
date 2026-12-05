import { PDFDocument } from "pdf-lib";

export interface ImagePageInput {
  buffer: Buffer;
  mimeType: string;
  fileName?: string;
}

/**
 * Converts one or more scanned JPEG/PNG images into a single clean A4 PDF document.
 * Replaces external apps like CamScanner directly inside our portal.
 */
export async function imagesToPdfBuffer(pages: ImagePageInput[]): Promise<Buffer> {
  if (!pages.length) {
    throw new Error("At least one image is required to build a PDF.");
  }

  const pdfDoc = await PDFDocument.create();

  for (const pageImg of pages) {
    const lowerMime = pageImg.mimeType.toLowerCase();
    const lowerName = (pageImg.fileName || "").toLowerCase();
    const isPng = lowerMime.includes("png") || lowerName.endsWith(".png");

    const embedded = isPng
      ? await pdfDoc.embedPng(pageImg.buffer)
      : await pdfDoc.embedJpg(pageImg.buffer);

    const { width, height } = embedded;
    // Standard A4 aspect fit (595.28 x 841.89 pts), matching orientation
    const isLandscape = width > height;
    const pageW = isLandscape ? 841.89 : 595.28;
    const pageH = isLandscape ? 595.28 : 841.89;
    const margin = 18;

    const maxW = pageW - margin * 2;
    const maxH = pageH - margin * 2;
    const scale = Math.min(maxW / width, maxH / height);
    const drawW = width * scale;
    const drawH = height * scale;

    const page = pdfDoc.addPage([pageW, pageH]);
    page.drawImage(embedded, {
      x: (pageW - drawW) / 2,
      y: (pageH - drawH) / 2,
      width: drawW,
      height: drawH,
    });
  }

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}

export function isImageFile(mimeType: string, fileName: string): boolean {
  const m = mimeType.toLowerCase();
  const n = fileName.toLowerCase();
  return (
    m === "image/jpeg" ||
    m === "image/jpg" ||
    m === "image/png" ||
    /\.(jpe?g|png)$/i.test(n)
  );
}

/**
 * Merges a list of PDF and JPEG/PNG files into one single ordered PDF document.
 */
export async function mergeFilesToPdfBuffer(
  files: Array<{ name: string; buffer: Buffer; mimeType?: string }>
): Promise<Buffer> {
  if (!files.length) {
    throw new Error("At least one file is required to merge into PDF.");
  }

  const merged = await PDFDocument.create();

  for (const item of files) {
    const mime = (item.mimeType || "").toLowerCase();
    const lowerName = item.name.toLowerCase();
    const isPdf = mime.includes("pdf") || lowerName.endsWith(".pdf");

    if (isPdf) {
      try {
        const src = await PDFDocument.load(item.buffer, { ignoreEncryption: true });
        const copiedPages = await merged.copyPages(src, src.getPageIndices());
        for (const page of copiedPages) {
          merged.addPage(page);
        }
      } catch (err) {
        console.warn(`Could not merge PDF ${item.name}:`, err);
      }
      continue;
    }

    if (isImageFile(mime, item.name)) {
      const isPng = mime.includes("png") || lowerName.endsWith(".png");
      const embedded = isPng
        ? await merged.embedPng(item.buffer)
        : await merged.embedJpg(item.buffer);
      const { width, height } = embedded;
      const isLandscape = width > height;
      const pageW = isLandscape ? 841.89 : 595.28;
      const pageH = isLandscape ? 595.28 : 841.89;
      const margin = 18;
      const scale = Math.min((pageW - margin * 2) / width, (pageH - margin * 2) / height);
      const drawW = width * scale;
      const drawH = height * scale;

      const page = merged.addPage([pageW, pageH]);
      page.drawImage(embedded, {
        x: (pageW - drawW) / 2,
        y: (pageH - drawH) / 2,
        width: drawW,
        height: drawH,
      });
    }
  }

  if (merged.getPageCount() === 0) {
    throw new Error("No PDF or image pages could be merged.");
  }

  return Buffer.from(await merged.save());
}
