import JSZip from "jszip";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPORequestById } from "@/lib/db";
import {
  buildAndSavePoZip,
  normalizeDocType,
  persistPoUploadedFiles,
} from "@/lib/poFiles";
import { readStoredFile } from "@/lib/storage";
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

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const { id } = await context.params;
  const po = await getPORequestById(id);
  if (!po) {
    return NextResponse.json({ error: "PO record not found" }, { status: 404 });
  }
  if (!po.zip_url) {
    return NextResponse.json({ error: "No ZIP file has been created for this PO yet." }, { status: 404 });
  }

  try {
    let storagePath = "";
    if (po.zip_url.includes("path=")) {
      const parsed = new URL(po.zip_url, "http://localhost");
      storagePath = parsed.searchParams.get("path") || "";
    }
    if (!storagePath) {
      const safePo = po.po_number.replace(/[^a-zA-Z0-9._-]/g, "_");
      const safeName = (po.zip_filename || `Po ${po.po_number}.zip`).replace(/[\\/]/g, "_");
      storagePath = `zips/${safePo}/${safeName}`;
    }

    const buffer = await readStoredFile(storagePath);
    const zip = await JSZip.loadAsync(buffer);
    const entries = await Promise.all(
      Object.values(zip.files)
        .filter((f) => !f.dir)
        .map(async (f) => {
          const data = await f.async("nodebuffer");
          return {
            name: f.name,
            size: data.length,
          };
        })
    );

    return NextResponse.json({
      ok: true,
      filename: po.zip_filename || `Po ${po.po_number}.zip`,
      zipUrl: po.zip_url,
      totalBytes: buffer.length,
      entries,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not read ZIP file contents" },
      { status: 500 }
    );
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
    let cleanFileNames = true;
    let mergeIntoSinglePdf = false;
    let notes = "";
    let fallbackZipInputs: Array<{ name: string; buffer: Buffer }> = [];

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      includeStaged = formData.get("includeStaged") !== "false";
      markSubmitted = formData.get("markSubmitted") === "true";
      cleanFileNames = formData.get("cleanFileNames") !== "false";
      mergeIntoSinglePdf = formData.get("mergeIntoSinglePdf") === "true";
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
        cleanFileNames?: boolean;
        mergeIntoSinglePdf?: boolean;
        notes?: string;
      };
      markSubmitted = Boolean(body.markSubmitted);
      if (body.cleanFileNames !== undefined) cleanFileNames = Boolean(body.cleanFileNames);
      if (body.mergeIntoSinglePdf !== undefined) mergeIntoSinglePdf = Boolean(body.mergeIntoSinglePdf);
      notes = body.notes?.trim() || "";
    }

    const result = await buildAndSavePoZip({
      poId: po.id,
      includeStaged,
      fallbackZipInputs,
      cleanFileNames,
      mergeIntoSinglePdf,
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
