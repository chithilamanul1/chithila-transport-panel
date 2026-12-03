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
