import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  createManualPORequest,
  getPORequestById,
  getPORequestByNumber,
  getTripHireById,
} from "@/lib/db";
import { linkTripHireToPO } from "@/lib/hireMatcher";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const { id } = await context.params;
  const hire = await getTripHireById(id);
  if (!hire) {
    return NextResponse.json({ error: "Hire record not found" }, { status: 404 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    poId?: string;
    poNumber?: string;
  };

  let po = body.poId ? await getPORequestById(body.poId) : null;
  let createdNewPo = false;

  if (!po && body.poNumber?.trim()) {
    const cleanPo = body.poNumber.trim().replace(/^po[\s.:#-]*/i, "").trim();
    if (!cleanPo) {
      return NextResponse.json({ error: "Valid PO number is required" }, { status: 400 });
    }
    po = await getPORequestByNumber(cleanPo);
    if (!po) {
      po = await createManualPORequest({
        po_number: cleanPo,
        vehicle_no: hire.vehicle_no,
        cusdec_no: hire.cusdec_no,
        container_no: hire.container_no,
        notes: `Created from Hire ${hire.transport_ref_no}`,
      });
      createdNewPo = true;
    }
  }

  if (!po) {
    return NextResponse.json({ error: "Please select or enter a PO number." }, { status: 400 });
  }

  const result = await linkTripHireToPO({
    hire,
    po,
    actorName: user.full_name,
  });

  return NextResponse.json({
    ok: true,
    createdNewPo,
    po: result.po,
    hire: result.hire,
    invoiceFileName: result.invoiceFileName,
  });
}
