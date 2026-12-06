import {
  addPODocument,
  getCompanySettings,
  getPORequestById,
  listPORequests,
  listTripHires,
  updatePORequestDetails,
  updateTripHire,
} from "./db";
import { buildDefaultInvoicePayload } from "./invoiceDefaults";
import { generateChithilaInvoicePdf } from "./invoicePdf";
import { saveStoredFile } from "./storage";
import type { PORequestRecord, TripHireRecord } from "./types";

function normalizeKey(val: string | null | undefined): string {
  return String(val || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export async function linkTripHireToPO(params: {
  hire: TripHireRecord;
  po: PORequestRecord;
  actorName?: string;
}): Promise<{ po: PORequestRecord; hire: TripHireRecord; invoiceFileName: string }> {
  const { hire, po, actorName = "Auto-Match" } = params;
  const settings = await getCompanySettings().catch(() => null);

  // 1. Copy staged Day-0 documents (Gate Pass, BOI Pass, Time Sheet, etc.) onto the PO
  const existingPaths = new Set((po.documents || []).map((d) => d.storage_path));
  for (const doc of hire.staged_docs || []) {
    if (existingPaths.has(doc.storage_path)) continue;
    await addPODocument({
      po_request_id: po.id,
      doc_type: doc.doc_type,
      custom_label: doc.custom_label,
      file_name: doc.file_name,
      mime_type: doc.mime_type,
      file_size: doc.file_size,
      storage_path: doc.storage_path,
      file_url: doc.file_url,
      source: "ADMIN_PORTAL",
      uploaded_by_name: `${hire.created_by} (${hire.transport_ref_no})`,
      notes: hire.notes || undefined,
    });
    existingPaths.add(doc.storage_path);
  }

  // 2. Build InvoicePayload with Hayleys PO Number and generate Chithila Invoice PDF
  const invoicePayload = buildDefaultInvoicePayload({
    po,
    hire,
    settings,
    suggestedRefNo: hire.transport_ref_no,
  });

  const { buffer, totalBalance, fileName } = await generateChithilaInvoicePdf(invoicePayload);
  const storedInv = await saveStoredFile({
    folder: "uploads",
    poNumber: po.po_number,
    fileName,
    buffer,
    contentType: "application/pdf",
  });

  const invoiceDoc = await addPODocument({
    po_request_id: po.id,
    doc_type: "INVOICE",
    custom_label: null,
    file_name: fileName,
    mime_type: "application/pdf",
    file_size: buffer.length,
    storage_path: storedInv.storagePath,
    file_url: storedInv.fileUrl,
    source: "ADMIN_PORTAL",
    uploaded_by_name: `Auto Invoice (${actorName})`,
    notes: `Generated from Hire ${hire.transport_ref_no}`,
  });

  // 3. Persist Transport Ref, Invoice Data, and Amount onto the PO
  const updatedPo =
    (await updatePORequestDetails(po.id, {
      transport_ref_no: hire.transport_ref_no,
      cusdec_no: po.cusdec_no || hire.cusdec_no,
      vehicle_no: po.vehicle_no || hire.vehicle_no,
      container_no: po.container_no || hire.container_no,
      invoice_data: invoicePayload,
      invoice_amount: totalBalance > 0 ? totalBalance : po.invoice_amount ?? null,
      payment_status:
        totalBalance > 0 && (!po.payment_status || po.payment_status === "UNBILLED")
          ? "INVOICED"
          : po.payment_status,
    })) ||
    (await getPORequestById(po.id)) ||
    po;

  // 4. Mark Hire as matched & invoice generated
  const updatedHire =
    (await updateTripHire(hire.id, {
      matched_po_id: po.id,
      matched_po_number: po.po_number,
      auto_invoice_doc_id: invoiceDoc.id,
      status: "INVOICE_GENERATED",
    })) || hire;

  return {
    po: updatedPo,
    hire: updatedHire,
    invoiceFileName: fileName,
  };
}

/**
 * Matches Day-0 Hires (waiting for PO) against POs using Cusdec No (primary)
 * or Transport Ref No, attaching staged docs and auto-generating the Invoice PDF.
 */
export async function matchHiresToPOs(): Promise<{
  checked: number;
  matched: number;
  matchedDetails: Array<{ hireRef: string; poNumber: string; cusdecNo: string }>;
}> {
  const [waitingHires, allPOs] = await Promise.all([
    listTripHires("WAITING_FOR_PO"),
    listPORequests({ status: "ALL" }),
  ]);

  let matched = 0;
  const matchedDetails: Array<{ hireRef: string; poNumber: string; cusdecNo: string }> = [];

  for (const hire of waitingHires) {
    const hireCusdec = normalizeKey(hire.cusdec_no);
    const hireRef = normalizeKey(hire.transport_ref_no);

    let targetPo: PORequestRecord | undefined;

    if (hireCusdec) {
      targetPo = allPOs.find((p) => {
        const poCusdec = normalizeKey(p.cusdec_no);
        return poCusdec && poCusdec === hireCusdec;
      });
    }

    if (!targetPo && hireRef) {
      targetPo = allPOs.find(
        (p) => normalizeKey(p.transport_ref_no) === hireRef
      );
    }

    if (!targetPo) continue;

    const freshPo = (await getPORequestById(targetPo.id)) || targetPo;
    await linkTripHireToPO({
      hire,
      po: freshPo,
      actorName: "Cusdec Auto-Match",
    });
    matched += 1;
    matchedDetails.push({
      hireRef: hire.transport_ref_no,
      poNumber: freshPo.po_number,
      cusdecNo: hire.cusdec_no,
    });
  }

  return {
    checked: waitingHires.length,
    matched,
    matchedDetails,
  };
}
