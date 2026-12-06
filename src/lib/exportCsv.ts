import { buildInvoicePayloadFromRefBundle, calculateInvoiceTotalBalance } from "./invoiceDefaults";
import {
  getDocTypeLabel,
  getPoDocChecklist,
  type PORequestRecord,
  type RefLookupBundle,
} from "./types";

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatSlDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Colombo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .format(d)
      .replace(",", "");
  } catch {
    return d.toISOString();
  }
}

export function buildPOBillingCsv(pos: PORequestRecord[]): string {
  const headers = [
    "PO Number",
    "Requested Date (SL)",
    "Source",
    "Transport Ref No",
    "Vehicle No",
    "Ref No (Hayleys)",
    "Cusdec No",
    "Seal No",
    "Container No",
    "PO Status",
    "Documents Attached",
    "Missing Core Docs",
    "Invoice No",
    "Amount (LKR)",
    "Payment Status",
    "Paid At",
    "Submitted At",
    "Submitted By",
    "ZIP File",
    "Notes",
  ];

  const rows: string[][] = [headers];
  let totalInvoiced = 0;
  let totalPaid = 0;
  let totalAllAmount = 0;

  for (const po of pos) {
    const docs = (po.documents || []).map((d) =>
      getDocTypeLabel(d.doc_type, d.custom_label)
    );
    const checklist = getPoDocChecklist(po);
    const amount = po.invoice_amount !== null && po.invoice_amount !== undefined ? Number(po.invoice_amount) : 0;
    const payStatus = po.payment_status || "UNBILLED";

    if (amount > 0) {
      totalAllAmount += amount;
      if (payStatus === "PAID") totalPaid += amount;
      else if (payStatus === "INVOICED") totalInvoiced += amount;
    }

    rows.push([
      po.po_number,
      formatSlDate(po.email_received_at || po.created_at),
      po.mail_provider === "manual" ? "Manual" : po.mail_provider.toUpperCase(),
      po.transport_ref_no || "",
      po.vehicle_no || "",
      po.ref_no || "",
      po.cusdec_no || "",
      po.seal_no || "",
      po.container_no || "",
      po.status,
      Array.from(new Set(docs)).join("; "),
      checklist.missingLabels.join("; "),
      po.invoice_number || "",
      amount > 0 ? amount.toFixed(2) : "",
      payStatus,
      formatSlDate(po.paid_at),
      formatSlDate(po.submitted_at),
      po.submitted_by || "",
      po.zip_filename || "",
      po.notes || "",
    ]);
  }

  // Summary Totals Row
  rows.push([]);
  rows.push([
    `TOTAL (${pos.length} POs)`,
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "Summary LKR:",
    `Pending: ${totalInvoiced.toFixed(2)}`,
    totalAllAmount.toFixed(2),
    `Paid: ${totalPaid.toFixed(2)}`,
    "",
    "",
    "",
    "",
    "",
  ]);

  const body = rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
  // Prepend UTF-8 BOM so Microsoft Excel opens Unicode/LKR cleanly
  return `\uFEFF${body}`;
}

export function buildRefBookLedgerCsv(bundles: RefLookupBundle[]): string {
  const headers = [
    "Ref No",
    "Date",
    "Lorry No",
    "From",
    "To",
    "Shipper",
    "Cusdec No",
    "PO Number(s)",
    "Invoice No",
    "Amount (LKR)",
    "Payment Status",
    "Paid At",
    "Trip / PO Status",
    "Saved Files Count",
    "Saved File Names",
    "Notes",
  ];

  // Sort ascending by Ref sequence number so it reads just like a physical ledger book
  const sorted = [...bundles].sort((a, b) => {
    const numA = Number(a.transportRefNo.match(/(\d+)\s*$/)?.[1] || 999999);
    const numB = Number(b.transportRefNo.match(/(\d+)\s*$/)?.[1] || 999999);
    if (numA !== numB) return numA - numB;
    return a.transportRefNo.localeCompare(b.transportRefNo);
  });

  const rows: string[][] = [headers];
  let totalLkr = 0;
  let paidLkr = 0;
  let pendingLkr = 0;

  for (const b of sorted) {
    const inv = buildInvoicePayloadFromRefBundle(b);
    const calcTotal = calculateInvoiceTotalBalance(inv);
    const firstPo = b.pos[0];
    const amount = calcTotal > 0 ? calcTotal : Number(firstPo?.invoice_amount || 0);
    const payStatus =
      b.pos.some((p) => p.payment_status === "PAID")
        ? "PAID"
        : b.pos.some((p) => p.payment_status === "INVOICED") || amount > 0
          ? "INVOICED"
          : "UNBILLED";
    const paidAt = b.pos.find((p) => p.paid_at)?.paid_at || "";

    if (amount > 0) {
      totalLkr += amount;
      if (payStatus === "PAID") paidLkr += amount;
      else pendingLkr += amount;
    }

    const docNames = Array.from(
      new Set([
        ...(b.hire?.staged_docs || []).map((d) => d.file_name),
        ...b.pos.flatMap((p) => (p.documents || []).map((d) => d.file_name)),
      ])
    );

    const statusLabel = b.pos.length
      ? b.pos.map((p) => `${p.po_number}:${p.status}`).join(" | ")
      : b.hire?.status || "SAVED";

    rows.push([
      b.transportRefNo,
      inv.invoice_date || b.hire?.trip_date || "",
      inv.vehicle_no || "",
      inv.transport_from || "",
      inv.transport_to || "",
      inv.shipper || "",
      inv.cusdec_no || "",
      inv.po_numbers.replace(/\n+/g, ", "),
      inv.invoice_no || "",
      amount > 0 ? amount.toFixed(2) : "",
      payStatus === "PAID" ? "PAID (DONE)" : payStatus === "INVOICED" ? "UNPAID / BILL SENT" : "UNBILLED",
      formatSlDate(paidAt),
      statusLabel,
      String(docNames.length),
      docNames.join("; "),
      b.hire?.notes || firstPo?.notes || "",
    ]);
  }

  rows.push([]);
  rows.push([
    `TOTAL (${sorted.length} Refs)`,
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "Summary LKR:",
    totalLkr.toFixed(2),
    `Paid: ${paidLkr.toFixed(2)} | Pending: ${pendingLkr.toFixed(2)}`,
    "",
    "",
    "",
    "",
    "",
  ]);

  const body = rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
  return `\uFEFF${body}`;
}
