import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  addPODocument,
  getPORequestById,
  updatePORequestDetails,
} from "@/lib/db";
import { generateChithilaInvoicePdf } from "@/lib/invoicePdf";
import { saveStoredFile } from "@/lib/storage";
import type { InvoicePayload } from "@/lib/types";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      action?: "preview" | "download" | "save_to_po";
      poId?: string;
      invoice: InvoicePayload;
    };

    const action = body.action || "preview";
    const payload = body.invoice;
    if (!payload) {
      return NextResponse.json({ error: "Invoice payload is required" }, { status: 400 });
    }

    const { buffer, totalBalance, fileName } = await generateChithilaInvoicePdf(payload);

    if (action === "save_to_po") {
      if (!body.poId) {
        return NextResponse.json({ error: "poId is required to save invoice to PO" }, { status: 400 });
      }
      const po = await getPORequestById(body.poId);
      if (!po) {
        return NextResponse.json({ error: "PO not found" }, { status: 404 });
      }

      const stored = await saveStoredFile({
        folder: "uploads",
        poNumber: po.po_number,
        fileName,
        buffer,
        contentType: "application/pdf",
      });

      const doc = await addPODocument({
        po_request_id: po.id,
        doc_type: "INVOICE",
        custom_label: null,
        file_name: fileName,
        mime_type: "application/pdf",
        file_size: buffer.length,
        storage_path: stored.storagePath,
        file_url: stored.fileUrl,
        source: "ADMIN_PORTAL",
        uploaded_by_id: user.id === "env-admin" ? null : user.id,
        uploaded_by_name: `${user.full_name} (Invoice Builder)`,
        notes: payload.transport_ref_no
          ? `Transport Ref: ${payload.transport_ref_no}`
          : undefined,
      });

      const updatedPo = await updatePORequestDetails(po.id, {
        transport_ref_no: payload.transport_ref_no || po.transport_ref_no,
        vehicle_no: payload.vehicle_no || po.vehicle_no,
        container_no: payload.container_no || po.container_no,
        cusdec_no: payload.cusdec_no || po.cusdec_no,
        invoice_number: payload.invoice_no || po.invoice_number,
        invoice_amount: totalBalance > 0 ? totalBalance : po.invoice_amount,
        payment_status:
          totalBalance > 0 && (!po.payment_status || po.payment_status === "UNBILLED")
            ? "INVOICED"
            : po.payment_status,
        invoice_data: payload,
      });

      return NextResponse.json({
        ok: true,
        fileName,
        fileUrl: stored.fileUrl,
        totalBalance,
        doc,
        po: updatedPo,
      });
    }

    const disposition = action === "download" ? "attachment" : "inline";
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="${fileName}"`,
        "Content-Length": String(buffer.length),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed generating invoice PDF" },
      { status: 500 }
    );
  }
}
