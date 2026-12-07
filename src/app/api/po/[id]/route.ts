import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  deletePORequest,
  getPORequestById,
  updatePORequestDetails,
  updatePOStatus,
} from "@/lib/db";
import { deleteStoredFile } from "@/lib/storage";
import type { POStatus, PaymentStatus } from "@/lib/types";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const { id } = await context.params;
  const existing = await getPORequestById(id);
  if (!existing) {
    return NextResponse.json({ error: "PO not found" }, { status: 404 });
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;

    const parsedAmount =
      body.invoice_amount === null || body.invoice_amount === ""
        ? null
        : body.invoice_amount !== undefined
          ? Number(body.invoice_amount)
          : undefined;

    const paymentStatusRaw = body.payment_status ? String(body.payment_status) : undefined;
    const validPaymentStatus =
      paymentStatusRaw && ["UNBILLED", "INVOICED", "PAID"].includes(paymentStatusRaw)
        ? (paymentStatusRaw as PaymentStatus)
        : undefined;

    await updatePORequestDetails(id, {
      vehicle_no: body.vehicle_no !== undefined ? String(body.vehicle_no) : undefined,
      ref_no: body.ref_no !== undefined ? String(body.ref_no) : undefined,
      cusdec_no: body.cusdec_no !== undefined ? String(body.cusdec_no) : undefined,
      cusdec_close_on: body.cusdec_close_on !== undefined ? String(body.cusdec_close_on) : undefined,
      container_no: body.container_no !== undefined ? String(body.container_no) : undefined,
      vehicle_size: body.vehicle_size !== undefined ? String(body.vehicle_size) : undefined,
      seal_no: body.seal_no !== undefined ? String(body.seal_no) : undefined,
      transport_ref_no:
        body.transport_ref_no !== undefined
          ? body.transport_ref_no
            ? String(body.transport_ref_no)
            : null
          : undefined,
      vendor: body.vendor !== undefined ? String(body.vendor) : undefined,
      notes: body.notes !== undefined ? String(body.notes) : undefined,
      from_email: body.from_email !== undefined ? String(body.from_email) : undefined,
      invoice_number:
        body.invoice_number !== undefined
          ? body.invoice_number
            ? String(body.invoice_number)
            : null
          : undefined,
      invoice_amount:
        parsedAmount !== undefined && !Number.isNaN(parsedAmount as number) ? parsedAmount : undefined,
      payment_status: validPaymentStatus,
    });

    if (body.status !== undefined) {
      const nextStatus = String(body.status) as POStatus;
      if (["PENDING", "DOCS_STAGED", "SUBMITTED", "ERROR"].includes(nextStatus)) {
        await updatePOStatus(id, {
          status: nextStatus,
          submitted_at:
            nextStatus === "SUBMITTED"
              ? existing.submitted_at || new Date().toISOString()
              : existing.submitted_at,
          submitted_by:
            nextStatus === "SUBMITTED"
              ? existing.submitted_by || `${user.full_name} (Manual)`
              : existing.submitted_by,
        });
      }
    }

    const updated = await getPORequestById(id);
    return NextResponse.json({ ok: true, po: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update PO" },
      { status: 500 }
    );
  }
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
  const url = new URL(request.url);
  const permanent = url.searchParams.get("permanent") === "true";

  const deleted = await deletePORequest(id, permanent);
  if (!deleted) {
    return NextResponse.json({ error: "PO not found" }, { status: 404 });
  }

  if (permanent) {
    for (const doc of deleted.documents || []) {
      await deleteStoredFile(doc.storage_path).catch(() => undefined);
    }
  }

  return NextResponse.json({ ok: true, deletedId: id, poNumber: deleted.po_number, permanent });
}
