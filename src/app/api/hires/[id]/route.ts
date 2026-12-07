import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { deleteTripHire, getTripHireById, updateTripHire } from "@/lib/db";
import { matchHiresToPOs } from "@/lib/hireMatcher";
import { imagesToPdfBuffer, isImageFile } from "@/lib/pdf";
import { isAllowedPoFile, MAX_PO_FILE_BYTES, normalizeDocType } from "@/lib/poFiles";
import { deleteStoredFile, saveStoredFile } from "@/lib/storage";
import type { HireStagedDoc } from "@/lib/types";

function toNumOrNull(val: unknown): number | null {
  if (val === null || val === undefined || String(val).trim() === "") return null;
  const n = Number(val);
  return Number.isNaN(n) ? null : n;
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await getTripHireById(id);
  if (!existing) {
    return NextResponse.json({ error: "Hire record not found" }, { status: 404 });
  }

  const body = (await request.json()) as Record<string, unknown>;
  const updated = await updateTripHire(id, {
    ...(body.transport_ref_no !== undefined
      ? { transport_ref_no: String(body.transport_ref_no).trim() }
      : {}),
    ...(body.cusdec_no !== undefined ? { cusdec_no: String(body.cusdec_no) } : {}),
    ...(body.trip_date !== undefined ? { trip_date: String(body.trip_date) } : {}),
    ...(body.vehicle_no !== undefined ? { vehicle_no: String(body.vehicle_no) } : {}),
    ...(body.container_no !== undefined ? { container_no: String(body.container_no) } : {}),
    ...(body.shipper !== undefined ? { shipper: String(body.shipper) } : {}),
    ...(body.transport_from !== undefined ? { transport_from: String(body.transport_from) } : {}),
    ...(body.transport_to !== undefined ? { transport_to: String(body.transport_to) } : {}),
    ...(body.start_date !== undefined ? { start_date: String(body.start_date) } : {}),
    ...(body.start_time !== undefined ? { start_time: String(body.start_time) } : {}),
    ...(body.end_date !== undefined ? { end_date: String(body.end_date) } : {}),
    ...(body.end_time !== undefined ? { end_time: String(body.end_time) } : {}),
    ...(body.total_km !== undefined ? { total_km: String(body.total_km) } : {}),
    ...(body.transport_charge !== undefined
      ? { transport_charge: toNumOrNull(body.transport_charge) }
      : {}),
    ...(body.stuffing_charges !== undefined
      ? { stuffing_charges: toNumOrNull(body.stuffing_charges) }
      : {}),
    ...(body.express_way_charges !== undefined
      ? { express_way_charges: toNumOrNull(body.express_way_charges) }
      : {}),
    ...(body.boi_charges !== undefined ? { boi_charges: toNumOrNull(body.boi_charges) } : {}),
    ...(body.cargo_charges !== undefined ? { cargo_charges: toNumOrNull(body.cargo_charges) } : {}),
    ...(body.other_charge_label !== undefined
      ? { other_charge_label: String(body.other_charge_label) }
      : {}),
    ...(body.other_charge_amount !== undefined
      ? { other_charge_amount: toNumOrNull(body.other_charge_amount) }
      : {}),
    ...(body.deduction !== undefined ? { deduction: toNumOrNull(body.deduction) } : {}),
    ...(body.notes !== undefined ? { notes: String(body.notes) || null } : {}),
  });

  await matchHiresToPOs().catch(() => undefined);
  return NextResponse.json({ ok: true, hire: updated });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await getTripHireById(id);
  if (!existing) {
    return NextResponse.json({ error: "Hire record not found" }, { status: 404 });
  }

  const fd = await request.formData();
  const docType = normalizeDocType(fd.get("docType"), "GATE_PASS");
  const convertToPdf = fd.get("convertToPdf") !== "false";
  const files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (!files.length) {
    return NextResponse.json({ error: "Please select at least one file." }, { status: 400 });
  }

  const added: HireStagedDoc[] = [];
  const imagePages: Array<{ buffer: Buffer; mimeType: string; fileName: string }> = [];

  for (const file of files) {
    if (!isAllowedPoFile(file) || file.size > MAX_PO_FILE_BYTES) {
      return NextResponse.json({ error: `Invalid or oversized file "${file.name}".` }, { status: 400 });
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const mime = file.type || "application/octet-stream";
    if (convertToPdf && isImageFile(mime, file.name)) {
      imagePages.push({ buffer, mimeType: mime, fileName: file.name });
      continue;
    }
    const stored = await saveStoredFile({
      folder: "uploads",
      poNumber: `hire-${existing.cusdec_no || existing.transport_ref_no}`,
      fileName: file.name,
      buffer,
      contentType: mime,
    });
    added.push({
      id: crypto.randomUUID(),
      doc_type: docType,
      custom_label: null,
      file_name: file.name,
      mime_type: mime,
      file_size: file.size,
      storage_path: stored.storagePath,
      file_url: stored.fileUrl,
      created_at: new Date().toISOString(),
    });
  }

  if (imagePages.length > 0) {
    const pdfBuffer = await imagesToPdfBuffer(imagePages);
    const pdfName = `${docType}_${existing.cusdec_no || existing.transport_ref_no.replace(/[^a-zA-Z0-9]/g, "")}_${Date.now().toString().slice(-4)}.pdf`;
    const stored = await saveStoredFile({
      folder: "uploads",
      poNumber: `hire-${existing.cusdec_no || existing.transport_ref_no}`,
      fileName: pdfName,
      buffer: pdfBuffer,
      contentType: "application/pdf",
    });
    added.push({
      id: crypto.randomUUID(),
      doc_type: docType,
      custom_label: null,
      file_name: pdfName,
      mime_type: "application/pdf",
      file_size: pdfBuffer.length,
      storage_path: stored.storagePath,
      file_url: stored.fileUrl,
      created_at: new Date().toISOString(),
    });
  }

  const updated = await updateTripHire(id, {
    staged_docs: [...(existing.staged_docs || []), ...added],
  });
  return NextResponse.json({ ok: true, hire: updated, added });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const { id } = await context.params;
  const docId = new URL(request.url).searchParams.get("docId");

  if (docId) {
    const existing = await getTripHireById(id);
    if (!existing) {
      return NextResponse.json({ error: "Hire not found" }, { status: 404 });
    }
    const target = existing.staged_docs.find((d) => d.id === docId);
    const updated = await updateTripHire(id, {
      staged_docs: existing.staged_docs.filter((d) => d.id !== docId),
    });
    if (target) await deleteStoredFile(target.storage_path).catch(() => undefined);
    return NextResponse.json({ ok: true, hire: updated });
  }

  const permanent = new URL(request.url).searchParams.get("permanent") === "true";
  const deleted = await deleteTripHire(id, permanent);
  if (!deleted) {
    return NextResponse.json({ error: "Hire not found" }, { status: 404 });
  }

  if (permanent && deleted.staged_docs) {
    for (const doc of deleted.staged_docs) {
      await deleteStoredFile(doc.storage_path).catch(() => undefined);
    }
  }

  return NextResponse.json({ ok: true, deletedId: id, permanent });
}
