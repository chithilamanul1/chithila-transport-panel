import {
  addPODocument,
  addSubmissionLog,
  getPORequestById,
  updatePOStatus,
} from "./db";
import { imagesToPdfBuffer, isImageFile } from "./pdf";
import { readStoredFile, saveStoredFile } from "./storage";
import { DOC_TYPES, type DocType, type PORequestRecord, type PODocumentRecord } from "./types";
import { createPOZip, type ZipInputFile } from "./zipper";

export const MAX_PO_FILE_BYTES = 25 * 1024 * 1024;
const ALLOWED_MIME_PREFIXES = [
  "application/pdf",
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
];

export function normalizeDocType(raw: unknown, fallback: DocType = "OTHER"): DocType {
  const val = String(raw || "");
  return DOC_TYPES.some((d) => d.value === val) ? (val as DocType) : fallback;
}

export function isAllowedPoFile(file: File): boolean {
  if (ALLOWED_MIME_PREFIXES.includes(file.type.toLowerCase())) return true;
  return /\.(pdf|jpe?g|png|webp)$/i.test(file.name.toLowerCase());
}

export async function persistPoUploadedFiles(params: {
  po: PORequestRecord;
  files: File[];
  defaultDocType: DocType;
  customLabel?: string | null;
  fileDocTypes?: DocType[];
  fileCustomLabels?: Array<string | null>;
  notes?: string;
  convertToPdf: boolean;
  source: "DRIVER_PORTAL" | "ADMIN_PORTAL" | "WHATSAPP";
  uploadedById?: string | null;
  uploadedByName: string;
}): Promise<{ uploaded: PODocumentRecord[]; zipInputs: ZipInputFile[] }> {
  const {
    po,
    files,
    defaultDocType,
    customLabel = null,
    fileDocTypes = [],
    fileCustomLabels = [],
    notes = "",
    convertToPdf,
    source,
    uploadedById = null,
    uploadedByName,
  } = params;

  for (const file of files) {
    if (!isAllowedPoFile(file)) {
      throw new Error(
        `Unsupported file type "${file.name}". Only PDF, JPEG, PNG, and WebP are allowed.`
      );
    }
    if (file.size > MAX_PO_FILE_BYTES) {
      throw new Error(`File "${file.name}" exceeds the 25MB limit.`);
    }
  }

  const uploaded: PODocumentRecord[] = [];
  const zipInputs: ZipInputFile[] = [];

  // Group scanned images by docType + customLabel so each doc type becomes its own clean PDF
  const imageGroups = new Map<
    string,
    {
      docType: DocType;
      customLabel: string | null;
      pages: Array<{ buffer: Buffer; mimeType: string; fileName: string }>;
    }
  >();

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const docType = fileDocTypes[i] ? normalizeDocType(fileDocTypes[i], defaultDocType) : defaultDocType;
    const label = fileCustomLabels[i] !== undefined ? fileCustomLabels[i] : customLabel;
    const buffer = Buffer.from(await file.arrayBuffer());
    const mime = file.type || "application/octet-stream";

    if (convertToPdf && isImageFile(mime, file.name)) {
      const groupKey = `${docType}::${label || ""}`;
      const existing = imageGroups.get(groupKey) || {
        docType,
        customLabel: label || null,
        pages: [],
      };
      existing.pages.push({ buffer, mimeType: mime, fileName: file.name });
      imageGroups.set(groupKey, existing);
      continue;
    }

    const stored = await saveStoredFile({
      folder: "uploads",
      poNumber: po.po_number,
      fileName: file.name,
      buffer,
      contentType: mime,
    });

    const docRecord = await addPODocument({
      po_request_id: po.id,
      doc_type: docType,
      custom_label: label || null,
      file_name: file.name,
      mime_type: mime,
      file_size: file.size,
      storage_path: stored.storagePath,
      file_url: stored.fileUrl,
      source,
      uploaded_by_id: uploadedById,
      uploaded_by_name: uploadedByName,
      notes,
    });

    uploaded.push(docRecord);
    zipInputs.push({ name: file.name, buffer });
  }

  for (const group of imageGroups.values()) {
    const pdfBuffer = await imagesToPdfBuffer(group.pages);
    const pdfName = `Scan_PO_${po.po_number}_${group.docType}_${Date.now().toString().slice(-5)}.pdf`;
    const stored = await saveStoredFile({
      folder: "uploads",
      poNumber: po.po_number,
      fileName: pdfName,
      buffer: pdfBuffer,
      contentType: "application/pdf",
    });

    const docRecord = await addPODocument({
      po_request_id: po.id,
      doc_type: group.docType,
      custom_label: group.customLabel,
      file_name: pdfName,
      mime_type: "application/pdf",
      file_size: pdfBuffer.length,
      storage_path: stored.storagePath,
      file_url: stored.fileUrl,
      source,
      uploaded_by_id: uploadedById,
      uploaded_by_name: uploadedByName,
      notes,
    });

    uploaded.push(docRecord);
    zipInputs.push({ name: pdfName, buffer: pdfBuffer });
  }

  return { uploaded, zipInputs };
}

export async function buildAndSavePoZip(params: {
  poId: string;
  includeStaged?: boolean;
  fallbackZipInputs?: ZipInputFile[];
  markSubmitted?: boolean;
  actorName: string;
  notes?: string;
}): Promise<{
  zipFilename: string;
  zipUrl: string;
  zipBuffer: Buffer;
  zipSizeBytes: number;
  includedFiles: string[];
  po: PORequestRecord;
}> {
  const {
    poId,
    includeStaged = true,
    fallbackZipInputs = [],
    markSubmitted = false,
    actorName,
    notes,
  } = params;

  const refreshedPo = await getPORequestById(poId);
  if (!refreshedPo) {
    throw new Error("PO record not found");
  }

  const allDocs = refreshedPo.documents || [];
  const zipInputs: ZipInputFile[] = [];

  if (includeStaged && allDocs.length > 0) {
    for (const doc of allDocs) {
      try {
        const buf = await readStoredFile(doc.storage_path);
        zipInputs.push({ name: doc.file_name, buffer: buf });
      } catch (err) {
        console.warn(`Could not read staged file ${doc.storage_path}:`, err);
      }
    }
  } else {
    zipInputs.push(...fallbackZipInputs);
  }

  if (zipInputs.length === 0) {
    throw new Error("Please attach or stage at least one document before creating the ZIP.");
  }

  const zipResult = await createPOZip(refreshedPo.po_number, zipInputs);
  const storedZip = await saveStoredFile({
    folder: "zips",
    poNumber: refreshedPo.po_number,
    fileName: zipResult.filename,
    buffer: zipResult.buffer,
    contentType: "application/zip",
  });

  const now = new Date().toISOString();
  const nextStatus = markSubmitted
    ? "SUBMITTED"
    : refreshedPo.status === "SUBMITTED"
      ? "SUBMITTED"
      : "DOCS_STAGED";

  const updatedPo =
    (await updatePOStatus(refreshedPo.id, {
      status: nextStatus,
      zip_url: storedZip.fileUrl,
      zip_filename: zipResult.filename,
      submitted_at: markSubmitted ? refreshedPo.submitted_at || now : refreshedPo.submitted_at,
      submitted_by: markSubmitted
        ? refreshedPo.submitted_by || `${actorName} (Manual ZIP)`
        : refreshedPo.submitted_by,
      notes: notes?.trim() || refreshedPo.notes,
    })) || refreshedPo;

  if (markSubmitted) {
    await addSubmissionLog({
      po_request_id: refreshedPo.id,
      po_number: refreshedPo.po_number,
      mail_provider: refreshedPo.mail_provider,
      zip_filename: zipResult.filename,
      file_count: zipResult.includedFiles.length,
      file_names: zipResult.includedFiles,
      to_recipients: refreshedPo.to_emails || [],
      cc_recipients: refreshedPo.cc_emails || [],
      sent_message_id: `manual-zip-${Date.now()}`,
      status: "SUCCESS",
      error_message: null,
      created_by: `${actorName} (Manual ZIP)`,
    });
  }

  return {
    zipFilename: zipResult.filename,
    zipUrl: storedZip.fileUrl,
    zipBuffer: zipResult.buffer,
    zipSizeBytes: zipResult.buffer.length,
    includedFiles: zipResult.includedFiles,
    po: updatedPo,
  };
}
