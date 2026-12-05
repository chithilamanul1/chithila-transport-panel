import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPORequestById } from "@/lib/db";
import {
  buildAndSavePoZip,
  normalizeDocType,
  persistPoUploadedFiles,
} from "@/lib/poFiles";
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
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Admin access required to build PO ZIP files." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const po = await getPORequestById(id);
  if (!po) {
    return NextResponse.json({ error: "PO record not found" }, { status: 404 });
  }

  try {
    const contentType = request.headers.get("content-type") || "";
    let includeStaged = true;
    let markSubmitted = false;
    let notes = "";
    let fallbackZipInputs: Array<{ name: string; buffer: Buffer }> = [];

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      includeStaged = formData.get("includeStaged") !== "false";
      markSubmitted = formData.get("markSubmitted") === "true";
      notes = String(formData.get("notes") || "").trim();
      const defaultDocType = normalizeDocType(formData.get("docType"), "OTHER");
      const customLabel = String(formData.get("customLabel") || "").trim() || null;
      const fileDocTypes = parseJsonArray<DocType>(formData.get("fileDocTypes"));
      const fileCustomLabels = parseJsonArray<string | null>(formData.get("fileCustomLabels"));
      const convertToPdf = formData.get("convertToPdf") !== "false";
      const files = formData
        .getAll("files")
        .filter((f): f is File => f instanceof File && f.size > 0);

      if (files.length > 0) {
        const persisted = await persistPoUploadedFiles({
          po,
          files,
          defaultDocType,
          customLabel,
          fileDocTypes,
          fileCustomLabels,
          notes,
          convertToPdf,
          source: "ADMIN_PORTAL",
          uploadedById: user.id === "env-admin" ? null : user.id,
          uploadedByName: user.full_name,
        });
        fallbackZipInputs = persisted.zipInputs;
      }
    } else if (contentType.includes("application/json")) {
      const body = (await request.json().catch(() => ({}))) as {
        markSubmitted?: boolean;
        notes?: string;
      };
      markSubmitted = Boolean(body.markSubmitted);
      notes = body.notes?.trim() || "";
    }

    const result = await buildAndSavePoZip({
      poId: po.id,
      includeStaged,
      fallbackZipInputs,
      markSubmitted,
      actorName: user.full_name,
      notes,
    });

    return NextResponse.json({
      ok: true,
      zipFilename: result.zipFilename,
      zipUrl: result.zipUrl,
      zipSizeBytes: result.zipSizeBytes,
      includedFiles: result.includedFiles,
      po: result.po,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create PO ZIP archive";
    const status = message.includes("Please attach or stage") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
