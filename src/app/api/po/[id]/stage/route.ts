import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { addPODocument, getPORequestById, removePODocument } from "@/lib/db";
import { sendDiscordAlert } from "@/lib/notify";
import { imagesToPdfBuffer, isImageFile } from "@/lib/pdf";
import { deleteStoredFile, saveStoredFile } from "@/lib/storage";
import { DOC_TYPES, type DocType } from "@/lib/types";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const ALLOWED_MIME_PREFIXES = ["application/pdf", "image/jpeg", "image/jpg", "image/png", "image/webp"];

function isAllowedFile(file: File): boolean {
  if (ALLOWED_MIME_PREFIXES.includes(file.type.toLowerCase())) return true;
  const lower = file.name.toLowerCase();
  return /\.(pdf|jpe?g|png|webp)$/i.test(lower);
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const po = await getPORequestById(id);
  if (!po) {
    return NextResponse.json({ error: "PO not found" }, { status: 404 });
  }

  try {
    const formData = await request.formData();
    const docTypeRaw = String(formData.get("docType") || "OTHER");
    const docType: DocType = DOC_TYPES.some((d) => d.value === docTypeRaw)
      ? (docTypeRaw as DocType)
      : "OTHER";
    const customLabel = String(formData.get("customLabel") || "").trim() || null;
    const notes = String(formData.get("notes") || "").trim();
    const convertToPdf = formData.get("convertToPdf") === "true";

    const files = formData
      .getAll("files")
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);

    if (!files.length) {
      return NextResponse.json({ error: "Please attach at least one PDF or photo." }, { status: 400 });
    }

    const uploaded = [];
    const imagePages: Array<{ buffer: Buffer; mimeType: string; fileName: string }> = [];

    for (const file of files) {
      if (!isAllowedFile(file)) {
        return NextResponse.json(
          { error: `Unsupported file type "${file.name}". Only PDF, JPEG, PNG, and WebP are allowed.` },
          { status: 400 }
        );
      }
      if (file.size > MAX_FILE_BYTES) {
        return NextResponse.json(
          { error: `File "${file.name}" exceeds the 25MB limit.` },
          { status: 400 }
        );
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const mime = file.type || "application/octet-stream";

      if (convertToPdf && isImageFile(mime, file.name)) {
        imagePages.push({ buffer, mimeType: mime, fileName: file.name });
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
        custom_label: customLabel,
        file_name: file.name,
        mime_type: mime,
        file_size: file.size,
        storage_path: stored.storagePath,
        file_url: stored.fileUrl,
        source: user.role === "DRIVER" ? "DRIVER_PORTAL" : "ADMIN_PORTAL",
        uploaded_by_id: user.id === "env-admin" ? null : user.id,
        uploaded_by_name: user.full_name,
        notes,
      });
      uploaded.push(docRecord);
    }

    if (imagePages.length > 0) {
      const pdfBuffer = await imagesToPdfBuffer(imagePages);
      const pdfName = `Scan_PO_${po.po_number}_${docType}_${Date.now().toString().slice(-5)}.pdf`;
      const stored = await saveStoredFile({
        folder: "uploads",
        poNumber: po.po_number,
        fileName: pdfName,
        buffer: pdfBuffer,
        contentType: "application/pdf",
      });
      const docRecord = await addPODocument({
        po_request_id: po.id,
        doc_type: docType,
        custom_label: customLabel,
        file_name: pdfName,
        mime_type: "application/pdf",
        file_size: pdfBuffer.length,
        storage_path: stored.storagePath,
        file_url: stored.fileUrl,
        source: user.role === "DRIVER" ? "DRIVER_PORTAL" : "ADMIN_PORTAL",
        uploaded_by_id: user.id === "env-admin" ? null : user.id,
        uploaded_by_name: user.full_name,
        notes,
      });
      uploaded.push(docRecord);
    }

    const updatedPo = await getPORequestById(po.id);
    await sendDiscordAlert({
      title: `Driver / Staff Uploaded Docs for PO ${po.po_number}`,
      description: `**${user.full_name}** uploaded ${uploaded.length} file(s) (${docType}).`,
      color: 0x2563eb,
      fields: [
        { name: "Vehicle No", value: po.vehicle_no || "N/A", inline: true },
        { name: "Files", value: uploaded.map((u) => u.file_name).join(", ") },
      ],
    });
    return NextResponse.json({ ok: true, uploaded, po: updatedPo });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const docId = url.searchParams.get("docId");
  if (!docId) {
    return NextResponse.json({ error: "docId query parameter is required" }, { status: 400 });
  }

  const removed = await removePODocument(docId);
  if (!removed) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  await deleteStoredFile(removed.storage_path).catch(() => undefined);
  return NextResponse.json({ ok: true, removed });
}
