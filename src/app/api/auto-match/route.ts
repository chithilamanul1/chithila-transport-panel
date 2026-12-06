import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  createManualPORequest,
  getPORequestById,
  getPORequestByNumber,
  listDriverDailyUploads,
} from "@/lib/db";
import { linkDailyUploadToPO, runAutoMatch } from "@/lib/matcher";
import { matchHiresToPOs } from "@/lib/hireMatcher";
import type { PORequestRecord } from "@/lib/types";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    month?: string;
    uploadId?: string;
    uploadIds?: string[];
    poId?: string;
    poNumber?: string;
  };

  const targetUploadIds = Array.from(
    new Set([
      ...(body.uploadId ? [body.uploadId] : []),
      ...(Array.isArray(body.uploadIds) ? body.uploadIds : []),
    ])
  ).filter(Boolean);

  // Manual link (single or multi-select) to an existing PO or a newly typed PO number
  if (targetUploadIds.length > 0 && (body.poId || body.poNumber?.trim())) {
    const allUploads = await listDriverDailyUploads({ status: "ALL" });
    const uploads = allUploads.filter((u) => targetUploadIds.includes(u.id));
    if (uploads.length === 0) {
      return NextResponse.json({ error: "Selected driver scan(s) not found" }, { status: 404 });
    }

    let po: PORequestRecord | null = null;
    let createdNewPo = false;

    if (body.poId) {
      po = await getPORequestById(body.poId);
    }

    if (!po && body.poNumber?.trim()) {
      const cleanPo = body.poNumber.trim().replace(/^po[\s.:#-]*/i, "").trim();
      if (!cleanPo) {
        return NextResponse.json({ error: "Valid PO number is required" }, { status: 400 });
      }
      po = await getPORequestByNumber(cleanPo);
      if (!po) {
        const inferredVehicle = uploads.find((u) => u.vehicle_no)?.vehicle_no || "";
        po = await createManualPORequest({
          po_number: cleanPo,
          vehicle_no: inferredVehicle,
          notes: `Created from Monthly Sheet (${uploads[0].trip_date})`,
        });
        createdNewPo = true;
      }
    }

    if (!po) {
      return NextResponse.json({ error: "Target PO not found" }, { status: 404 });
    }

    for (const upload of uploads) {
      await linkDailyUploadToPO(upload, po, `Manually linked by ${user.full_name}`);
    }

    return NextResponse.json({
      ok: true,
      mode: "manual",
      poNumber: po.po_number,
      poId: po.id,
      linkedCount: uploads.length,
      createdNewPo,
    });
  }

  const [result, hireMatch] = await Promise.all([
    runAutoMatch(body.month),
    matchHiresToPOs(),
  ]);
  return NextResponse.json({ ok: true, mode: "auto", ...result, hireMatch });
}
