import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPORequestById, removePODocument } from "@/lib/db";
import { sendDiscordAlert } from "@/lib/notify";
import { normalizeDocType, persistPoUploadedFiles } from "@/lib/poFiles";
import { deleteStoredFile } from "@/lib/storage";
import type { DocType } from "@/lib/types";

function parseJsonArray<T>(raw: FormDataEntryValue | null): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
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
    const docType = normalizeDocType(formData.get("docType"), "OTHER");
    const customLabel = String(formData.get("customLabel") || "").trim() || null;
    const fileDocTypes = parseJsonArray<DocType>(formData.get("fileDocTypes"));
    const fileCustomLabels = parseJsonArray<string | null>(formData.get("fileCustomLabels"));
    const notes = String(formData.get("notes") || "").trim();
    const convertToPdf = formData.get("convertToPdf") === "true";

    const files = formData
      .getAll("files")
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);

    if (!files.length) {
      return NextResponse.json(
        { error: "Please attach at least one PDF or photo." },
        { status: 400 }
      );
    }

    const { uploaded } = await persistPoUploadedFiles({
      po,
      files,
      defaultDocType: docType,
      customLabel,
      fileDocTypes,
      fileCustomLabels,
      notes,
      convertToPdf,
      source: user.role === "DRIVER" ? "DRIVER_PORTAL" : "ADMIN_PORTAL",
      uploadedById: user.id === "env-admin" ? null : user.id,
      uploadedByName: user.full_name,
    });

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
    const message = err instanceof Error ? err.message : "Upload failed";
    const status =
      message.includes("Unsupported file type") || message.includes("exceeds the 25MB") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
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
