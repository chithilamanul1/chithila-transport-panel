import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  addPODocument,
  advanceTransportRefIfUsed,
  getNextTransportRefSuggestion,
  getPORequestById,
  getPORequestByNumber,
  updatePORequestDetails,
  upsertTripHireFromInvoice,
} from "@/lib/db";
import { calculateInvoiceTotalBalance } from "@/lib/invoiceDefaults";
import { generateChithilaInvoicePdf } from "@/lib/invoicePdf";
import { saveStoredFile } from "@/lib/storage";
import type { InvoicePayload } from "@/lib/types";

async function findMatchingPoFromPayload(payload: InvoicePayload) {
  const candidates = (payload.po_numbers || "")
    .split(/[\n,;]+/)
    .map((s) => s.trim().replace(/^po[\s.:#-]*/i, "").trim())
    .filter(Boolean);
  for (const num of candidates) {
    const found = await getPORequestByNumber(num);
    if (found) return found;
  }
  return null;
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      action?: "preview" | "download" | "save_to_po" | "save_record";
      poId?: string;
      saveRecord?: boolean;
      invoice: InvoicePayload;
    };

    const action = body.action || "preview";
    const incomingPayload = body.invoice;
    if (!incomingPayload) {
      return NextResponse.json({ error: "Invoice payload is required" }, { status: 400 });
    }

    const shouldAssignAutoRef =
      action === "save_record" ||
      action === "save_to_po" ||
      (action === "download" && body.saveRecord !== false) ||
      Boolean(body.saveRecord);

    let assignedRefNo = incomingPayload.transport_ref_no?.trim() || "";
    if (!assignedRefNo && shouldAssignAutoRef) {
      const suggestion = await getNextTransportRefSuggestion();
      assignedRefNo = suggestion.refNo;
    }

    const payload: InvoicePayload = {
      ...incomingPayload,
      transport_ref_no: assignedRefNo || incomingPayload.transport_ref_no || "",
    };

    const totalBalance = calculateInvoiceTotalBalance(payload);

    if (action === "save_record") {
      const matchedPo = body.poId
        ? await getPORequestById(body.poId)
        : await findMatchingPoFromPayload(payload);

      if (matchedPo) {
        await updatePORequestDetails(matchedPo.id, {
          transport_ref_no: payload.transport_ref_no || matchedPo.transport_ref_no,
          vehicle_no: payload.vehicle_no || matchedPo.vehicle_no,
          container_no: payload.container_no || matchedPo.container_no,
          cusdec_no: payload.cusdec_no || matchedPo.cusdec_no,
          invoice_number: payload.invoice_no || matchedPo.invoice_number,
          invoice_amount: totalBalance > 0 ? totalBalance : matchedPo.invoice_amount,
          payment_status:
            totalBalance > 0 && (!matchedPo.payment_status || matchedPo.payment_status === "UNBILLED")
              ? "INVOICED"
              : matchedPo.payment_status,
          invoice_data: payload,
        });
      }

      const hire = await upsertTripHireFromInvoice({
        invoice: payload,
        matchedPo,
        createdBy: user.full_name,
      });

      if (payload.transport_ref_no) {
        await advanceTransportRefIfUsed(payload.transport_ref_no);
      }

      const nextSuggestion = await getNextTransportRefSuggestion();

      return NextResponse.json({
        ok: true,
        transportRefNo: payload.transport_ref_no,
        totalBalance,
        hire,
        matchedPo,
        nextRefNo: nextSuggestion.refNo,
      });
    }

    const { buffer, fileName } = await generateChithilaInvoicePdf(payload);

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

      if (payload.transport_ref_no) {
        await upsertTripHireFromInvoice({
          invoice: payload,
          matchedPo: updatedPo || po,
          autoInvoiceDocId: doc.id,
          createdBy: user.full_name,
        }).catch(() => undefined);
        await advanceTransportRefIfUsed(payload.transport_ref_no).catch(() => undefined);
      }

      return NextResponse.json({
        ok: true,
        fileName,
        fileUrl: stored.fileUrl,
        totalBalance,
        transportRefNo: payload.transport_ref_no,
        doc,
        po: updatedPo,
      });
    }

    if (shouldAssignAutoRef && payload.transport_ref_no) {
      const matchedPo = body.poId
        ? await getPORequestById(body.poId)
        : await findMatchingPoFromPayload(payload);

      await upsertTripHireFromInvoice({
        invoice: payload,
        matchedPo,
        createdBy: user.full_name,
      }).catch(() => undefined);
      await advanceTransportRefIfUsed(payload.transport_ref_no).catch(() => undefined);
    }

    const disposition = action === "download" ? "attachment" : "inline";
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${disposition}; filename="${fileName}"`,
        "Content-Length": String(buffer.length),
        "X-Transport-Ref-No": payload.transport_ref_no || "",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed generating invoice PDF" },
      { status: 500 }
    );
  }
}
