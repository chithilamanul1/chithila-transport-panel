import zlib from "node:zlib";
import { isImageFile } from "./pdf";
import type { DocType, PORequestRecord } from "./types";

export interface InvoiceExtractionResult {
  poNumber: string | null;
  vehicleNo: string | null;
  refNo: string | null;
  invoiceNumber: string | null;
  invoiceAmount: number | null;
  detectedDocType: DocType | null;
  source: "filename" | "pdf_text" | "ai_vision" | "none";
}

function findKnownOrRegexPo(
  text: string,
  openPOs: PORequestRecord[]
): string | null {
  if (!text.trim()) return null;

  for (const po of openPOs) {
    if (po.po_number && text.includes(po.po_number)) {
      return po.po_number;
    }
  }

  // Explicit PO labels such as "PO No: 6530011021", "P.O. # 6530011021", "Purchase Order: 6530011021"
  const labeled = text.match(
    /(?:purchase\s*order|p\.?\s*o\.?\s*(?:no|number|num|#)?)\s*[:.\-#]?\s*(\d{7,12})/i
  );
  if (labeled?.[1]) return labeled[1];

  // Hayleys / Advantis PO format typically starts with 653 (10 digits)
  const hayleys = text.match(/\b(653\d{7})\b/);
  if (hayleys?.[1]) return hayleys[1];

  return null;
}

function decodePdfTextOperators(source: string): string {
  const parts: string[] = [];

  const literalMatches = source.match(/\(([^()\\]{2,200})\)/g) || [];
  for (const m of literalMatches.slice(0, 400)) {
    parts.push(m.slice(1, -1));
  }

  // Decode hex-encoded PDF strings like <504F204E756D6265723A2036353330303131303231> Tj
  const hexMatches = source.match(/<([0-9A-Fa-f]{4,400})>/g) || [];
  for (const hm of hexMatches.slice(0, 400)) {
    const hex = hm.slice(1, -1);
    if (hex.length % 2 !== 0) continue;
    const decoded = Buffer.from(hex, "hex").toString("latin1").replace(/\0/g, "");
    if (/[a-zA-Z0-9]{2,}/.test(decoded)) {
      parts.push(decoded);
    }
  }

  return parts.join(" ");
}

function extractTextFromPdfBuffer(buffer: Buffer): string {
  const chunks: string[] = [];
  const rawAscii = buffer.toString("latin1");

  const topDecoded = decodePdfTextOperators(rawAscii);
  if (topDecoded) chunks.push(topDecoded);

  // Inflate FlateDecode streams to read embedded PDF text
  const streamRegex = /stream[\r\n]+([\s\S]*?)[\r\n]*endstream/g;
  let match: RegExpExecArray | null;
  let streamCount = 0;

  while ((match = streamRegex.exec(rawAscii)) !== null && streamCount < 50) {
    streamCount += 1;
    const streamBytes = Buffer.from(match[1], "latin1");
    try {
      const inflated = zlib.inflateSync(streamBytes).toString("latin1");
      const decoded = decodePdfTextOperators(inflated);
      if (decoded) {
        chunks.push(decoded);
      } else {
        chunks.push(inflated.replace(/[^\x20-\x7E\r\n]/g, " "));
      }
    } catch {
      // Not a zlib stream or partial stream; ignore
    }
  }

  return chunks.join(" ").replace(/\s+/g, " ").trim();
}

function extractEmbeddedJpegFromPdf(buffer: Buffer): Buffer | null {
  const start = buffer.indexOf(Buffer.from([0xff, 0xd8, 0xff]));
  if (start === -1) return null;
  const end = buffer.indexOf(Buffer.from([0xff, 0xd9]), start + 3);
  if (end === -1) return null;
  const slice = buffer.subarray(start, end + 2);
  return slice.length > 1024 && slice.length <= 8 * 1024 * 1024 ? slice : null;
}

function detectDocTypeFromText(text: string): DocType | null {
  const lower = text.toLowerCase();
  if (/invoice|tax\s*inv|\binv\b/.test(lower)) return "INVOICE";
  if (/time\s*sheet|timesheet/.test(lower)) return "TIME_SHEET";
  if (/gate\s*pass/.test(lower)) return "GATE_PASS";
  if (/boi\s*pass|\bboi\b/.test(lower)) return "BOI_PASS";
  if (/cusdec|customs/.test(lower)) return "CUSDEC";
  return null;
}

function extractInvoiceNumberFromText(text: string): string | null {
  const m = text.match(
    /(?:invoice\s*(?:no|number|#)|inv\s*(?:no|number|#))\s*[:.\-#]?\s*((?=[A-Z0-9\/-]*\d)[A-Z0-9][A-Z0-9\/-]{1,20})/i
  );
  if (!m?.[1]) return null;
  const candidate = m[1].trim();
  if (/^(date|no|number|amount|total|lkr|rs|invoice)$/i.test(candidate)) return null;
  return candidate;
}

function extractInvoiceAmountFromText(text: string): number | null {
  const patterns = [
    /(?:grand\s*total|net\s*total|total\s*amount|amount\s*due|total)\s*[:.\-]?\s*(?:LKR|RS\.?|SLR)?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/i,
    /(?:LKR|RS\.?)\s*([0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]{1,2})?)/i,
  ];
  for (const re of patterns) {
    const m = text.match(re);
    if (m?.[1]) {
      const parsed = Number(m[1].replace(/,/g, ""));
      if (!Number.isNaN(parsed) && parsed > 0) return parsed;
    }
  }
  return null;
}

/**
 * Extracts the PO number (and optional Vehicle / Ref No) printed on an invoice PDF or photo.
 */
export async function extractPoFromDocument(params: {
  fileName: string;
  mimeType: string;
  buffer: Buffer;
  openPOs?: PORequestRecord[];
  model?: string;
  aiEnabled?: boolean;
}): Promise<InvoiceExtractionResult> {
  const { fileName, mimeType, buffer, openPOs = [], model, aiEnabled = true } = params;

  const detectedDocType = detectDocTypeFromText(fileName);

  // 1. Filename check
  const fromName =
    findKnownOrRegexPo(fileName, openPOs) ||
    fileName.match(/\b(\d{8,12})\b/)?.[1] ||
    null;
  const invNoFromName = extractInvoiceNumberFromText(fileName);
  if (fromName) {
    return {
      poNumber: fromName,
      vehicleNo: null,
      refNo: null,
      invoiceNumber: invNoFromName,
      invoiceAmount: null,
      detectedDocType,
      source: "filename",
    };
  }

  // 2. PDF text stream check
  const isPdf = mimeType.toLowerCase().includes("pdf") || fileName.toLowerCase().endsWith(".pdf");
  if (isPdf) {
    const pdfText = extractTextFromPdfBuffer(buffer);
    const poFromPdf = findKnownOrRegexPo(pdfText, openPOs);
    const vehicleFromPdf =
      pdfText.match(/\b([A-Z]{2,3}[-\s]?\d{4}|\d{2,3}[-\s]\d{4})\b/)?.[1]?.toUpperCase() || null;
    const refFromPdf = pdfText.match(/\b(FZ-[A-Z0-9/-]{6,25})\b/i)?.[1] || null;
    const invNoFromPdf = extractInvoiceNumberFromText(pdfText);
    const invAmtFromPdf = extractInvoiceAmountFromText(pdfText);

    if (poFromPdf || invNoFromPdf || invAmtFromPdf) {
      return {
        poNumber: poFromPdf,
        vehicleNo: vehicleFromPdf,
        refNo: refFromPdf,
        invoiceNumber: invNoFromPdf,
        invoiceAmount: invAmtFromPdf,
        detectedDocType: detectDocTypeFromText(pdfText) || detectedDocType,
        source: "pdf_text",
      };
    }
  }

  // 3. OpenRouter Vision check for scanned invoice images (or scanned PDFs containing an embedded JPEG)
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  const isImage =
    isImageFile(mimeType, fileName) ||
    mimeType.toLowerCase() === "image/webp" ||
    fileName.toLowerCase().endsWith(".webp");
  const embeddedPdfJpeg = isPdf ? extractEmbeddedJpegFromPdf(buffer) : null;
  const visionBuffer = isImage ? buffer : embeddedPdfJpeg;
  const visionMime = isImage
    ? mimeType.startsWith("image/")
      ? mimeType
      : "image/jpeg"
    : "image/jpeg";

  if (aiEnabled && apiKey && visionBuffer && visionBuffer.length <= 8 * 1024 * 1024) {
    let chosenModel =
      model?.trim() ||
      process.env.OPENROUTER_MODEL?.trim() ||
      "google/gemini-2.5-flash-lite";

    if (chosenModel === "google/gemini-2.5-flash") {
      chosenModel = "google/gemini-2.5-flash-lite";
    }

    const dataUrl = `data:${visionMime};base64,${visionBuffer.toString("base64")}`;

    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://chithilatransport.lk",
          "X-Title": "Chithila Transport PO Portal",
        },
        body: JSON.stringify({
          model: chosenModel,
          temperature: 0,
          max_tokens: 200,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "text",
                  text:
                    'Read this transport document (likely an Invoice or Time Sheet). Extract the PO Number printed on it (usually 8-12 digits like 6530011021), Vehicle/Lorry No (e.g. DAC-1694), Ref No (e.g. FZ-GFI-26/11-0000069), Invoice Number, and Total Invoice Amount as a plain number (e.g. 45000). Return ONLY strict JSON: {"poNumber": string|null, "vehicleNo": string|null, "refNo": string|null, "invoiceNumber": string|null, "invoiceAmount": number|null, "docType": "INVOICE"|"TIME_SHEET"|"GATE_PASS"|"BOI_PASS"|"HIGHWAY_PASS"|"CUSDEC"|"POD"|"SEAL_PHOTO"|"OTHER"}',
                },
                {
                  type: "image_url",
                  image_url: { url: dataUrl },
                },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(10000),
      });

      if (res.ok) {
        const payload = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const raw = payload.choices?.[0]?.message?.content?.trim() || "";
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]) as {
            poNumber?: string | null;
            vehicleNo?: string | null;
            refNo?: string | null;
            invoiceNumber?: string | null;
            invoiceAmount?: number | string | null;
            docType?: DocType;
          };
          const cleanPo = parsed.poNumber
            ? String(parsed.poNumber).replace(/^po[\s.:#-]*/i, "").replace(/\s+/g, "").trim()
            : null;
          const validPo = cleanPo && /\d{6,12}/.test(cleanPo) ? cleanPo : null;
          const cleanAmt =
            parsed.invoiceAmount !== null && parsed.invoiceAmount !== undefined
              ? Number(String(parsed.invoiceAmount).replace(/,/g, ""))
              : null;
          const validAmt = cleanAmt && !Number.isNaN(cleanAmt) && cleanAmt > 0 ? cleanAmt : null;

          if (validPo || parsed.invoiceNumber || validAmt) {
            return {
              poNumber: validPo,
              vehicleNo: parsed.vehicleNo ? String(parsed.vehicleNo).toUpperCase().trim() : null,
              refNo: parsed.refNo ? String(parsed.refNo).trim() : null,
              invoiceNumber: parsed.invoiceNumber ? String(parsed.invoiceNumber).trim() : null,
              invoiceAmount: validAmt,
              detectedDocType: parsed.docType || detectedDocType,
              source: "ai_vision",
            };
          }
        }
      }
    } catch {
      // Non-fatal fallback
    }
  }

  return {
    poNumber: null,
    vehicleNo: null,
    refNo: null,
    invoiceNumber: null,
    invoiceAmount: null,
    detectedDocType,
    source: "none",
  };
}
