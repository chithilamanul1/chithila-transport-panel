import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  createTripHire,
  getNextTransportRefSuggestion,
  listTripHires,
} from "@/lib/db";
import { matchHiresToPOs } from "@/lib/hireMatcher";
import { imagesToPdfBuffer, isImageFile } from "@/lib/pdf";
import { isAllowedPoFile, MAX_PO_FILE_BYTES, normalizeDocType } from "@/lib/poFiles";
import { saveStoredFile } from "@/lib/storage";
import type { DocType, HireStagedDoc } from "@/lib/types";

function parseJsonArray<T>(raw: FormDataEntryValue | null): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function toNumOrNull(val: unknown): number | null {
  if (val === null || val === undefined || String(val).trim() === "") return null;
  const n = Number(val);
  return Number.isNaN(n) ? null : n;
}

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const status = (new URL(request.url).searchParams.get("status") || "ALL") as
    | "WAITING_FOR_PO"
    | "MATCHED"
    | "INVOICE_GENERATED"
    | "ALL";

  const [hires, nextRef] = await Promise.all([
    listTripHires(status),
    getNextTransportRefSuggestion(),
  ]);

  return NextResponse.json({
    hires,
    suggestedRefNo: nextRef.refNo,
    nextSeq: nextRef.seq,
  });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const contentType = request.headers.get("content-type") || "";
    const nextRef = await getNextTransportRefSuggestion();

    let transportRefNo = nextRef.refNo;
    let cusdecNo = "";
    let tripDate = new Date().toISOString().slice(0, 10);
    let vehicleNo = "";
    let containerNo = "";
    let shipper = "H.F.Z.";
    let transportFrom = "";
    let transportTo = "";
    let startDate = "";
    let startTime = "";
    let endDate = "";
    let endTime = "";
    let totalKm = "";
    let transportCharge: number | null = null;
    let stuffingCharges: number | null = null;
    let expressWayCharges: number | null = null;
    let boiCharges: number | null = null;
    let cargoCharges: number | null = null;
    let otherChargeLabel = "";
    let otherChargeAmount: number | null = null;
    let deduction: number | null = null;
    let notes = "";
    let files: File[] = [];
    let defaultDocType: DocType = "GATE_PASS";
    let fileDocTypes: DocType[] = [];
    let convertToPdf = true;

    if (contentType.includes("multipart/form-data")) {
      const fd = await request.formData();
      transportRefNo = String(fd.get("transport_ref_no") || nextRef.refNo).trim() || nextRef.refNo;
      cusdecNo = String(fd.get("cusdec_no") || "").trim().toUpperCase();
      tripDate = String(fd.get("trip_date") || tripDate).trim() || tripDate;
      vehicleNo = String(fd.get("vehicle_no") || "").trim().toUpperCase();
      containerNo = String(fd.get("container_no") || "").trim();
      shipper = String(fd.get("shipper") || "H.F.Z.").trim() || "H.F.Z.";
      transportFrom = String(fd.get("transport_from") || "").trim();
      transportTo = String(fd.get("transport_to") || "").trim();
      startDate = String(fd.get("start_date") || "").trim();
      startTime = String(fd.get("start_time") || "").trim();
      endDate = String(fd.get("end_date") || "").trim();
      endTime = String(fd.get("end_time") || "").trim();
      totalKm = String(fd.get("total_km") || "").trim();
      transportCharge = toNumOrNull(fd.get("transport_charge"));
      stuffingCharges = toNumOrNull(fd.get("stuffing_charges"));
      expressWayCharges = toNumOrNull(fd.get("express_way_charges"));
      boiCharges = toNumOrNull(fd.get("boi_charges"));
      cargoCharges = toNumOrNull(fd.get("cargo_charges"));
      otherChargeLabel = String(fd.get("other_charge_label") || "").trim();
      otherChargeAmount = toNumOrNull(fd.get("other_charge_amount"));
      deduction = toNumOrNull(fd.get("deduction"));
      notes = String(fd.get("notes") || "").trim();
      defaultDocType = normalizeDocType(fd.get("docType"), "GATE_PASS");
      fileDocTypes = parseJsonArray<DocType>(fd.get("fileDocTypes"));
      convertToPdf = fd.get("convertToPdf") !== "false";
      files = fd.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    } else {
      const body = (await request.json()) as Record<string, unknown>;
      transportRefNo = String(body.transport_ref_no || nextRef.refNo).trim() || nextRef.refNo;
      cusdecNo = String(body.cusdec_no || "").trim().toUpperCase();
      tripDate = String(body.trip_date || tripDate).trim() || tripDate;
      vehicleNo = String(body.vehicle_no || "").trim().toUpperCase();
      containerNo = String(body.container_no || "").trim();
      shipper = String(body.shipper || "H.F.Z.").trim() || "H.F.Z.";
      transportFrom = String(body.transport_from || "").trim();
      transportTo = String(body.transport_to || "").trim();
      startDate = String(body.start_date || "").trim();
      startTime = String(body.start_time || "").trim();
      endDate = String(body.end_date || "").trim();
      endTime = String(body.end_time || "").trim();
      totalKm = String(body.total_km || "").trim();
      transportCharge = toNumOrNull(body.transport_charge);
      stuffingCharges = toNumOrNull(body.stuffing_charges);
      expressWayCharges = toNumOrNull(body.express_way_charges);
      boiCharges = toNumOrNull(body.boi_charges);
      cargoCharges = toNumOrNull(body.cargo_charges);
      otherChargeLabel = String(body.other_charge_label || "").trim();
      otherChargeAmount = toNumOrNull(body.other_charge_amount);
      deduction = toNumOrNull(body.deduction);
      notes = String(body.notes || "").trim();
    }

    if (!cusdecNo && !vehicleNo && !transportRefNo) {
      return NextResponse.json(
        { error: "Please enter at least a Cusdec No or Transport Ref No." },
        { status: 400 }
      );
    }

    const stagedDocs: HireStagedDoc[] = [];
    const imageGroups = new Map<
      DocType,
      Array<{ buffer: Buffer; mimeType: string; fileName: string }>
    >();

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!isAllowedPoFile(file)) {
        return NextResponse.json(
          { error: `Unsupported file type "${file.name}".` },
          { status: 400 }
        );
      }
      if (file.size > MAX_PO_FILE_BYTES) {
        return NextResponse.json(
          { error: `File "${file.name}" exceeds 25MB limit.` },
          { status: 400 }
        );
      }
      const docType = fileDocTypes[i]
        ? normalizeDocType(fileDocTypes[i], defaultDocType)
        : defaultDocType;
      const buffer = Buffer.from(await file.arrayBuffer());
      const mime = file.type || "application/octet-stream";

      if (convertToPdf && isImageFile(mime, file.name)) {
        const list = imageGroups.get(docType) || [];
        list.push({ buffer, mimeType: mime, fileName: file.name });
        imageGroups.set(docType, list);
        continue;
      }

      const folderKey = `hire-${cusdecNo || transportRefNo}`;
      const stored = await saveStoredFile({
        folder: "uploads",
        poNumber: folderKey,
        fileName: file.name,
        buffer,
        contentType: mime,
      });

      stagedDocs.push({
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

    for (const [docType, pages] of imageGroups.entries()) {
      const pdfBuffer = await imagesToPdfBuffer(pages);
      const pdfName = `${docType}_${cusdecNo || transportRefNo.replace(/[^a-zA-Z0-9]/g, "")}.pdf`;
      const stored = await saveStoredFile({
        folder: "uploads",
        poNumber: `hire-${cusdecNo || transportRefNo}`,
        fileName: pdfName,
        buffer: pdfBuffer,
        contentType: "application/pdf",
      });

      stagedDocs.push({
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

    const created = await createTripHire({
      transport_ref_no: transportRefNo,
      cusdec_no: cusdecNo,
      trip_date: tripDate,
      vehicle_no: vehicleNo,
      container_no: containerNo,
      shipper,
      transport_from: transportFrom,
      transport_to: transportTo,
      start_date: startDate,
      start_time: startTime,
      end_date: endDate,
      end_time: endTime,
      total_km: totalKm,
      transport_charge: transportCharge,
      stuffing_charges: stuffingCharges,
      express_way_charges: expressWayCharges,
      boi_charges: boiCharges,
      cargo_charges: cargoCharges,
      other_charge_label: otherChargeLabel,
      other_charge_amount: otherChargeAmount,
      deduction,
      notes: notes || null,
      staged_docs: stagedDocs,
      created_by: user.full_name,
    });

    // If a matching PO email is already in the system, match & auto-generate Invoice immediately!
    const matchRes = await matchHiresToPOs().catch(() => ({
      checked: 0,
      matched: 0,
      matchedDetails: [],
    }));

    return NextResponse.json(
      {
        ok: true,
        hire: created,
        autoMatched: matchRes,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save hire" },
      { status: 500 }
    );
  }
}
