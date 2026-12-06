import { getDocTypeLabel, getPoDocChecklist, type PORequestRecord } from "./types";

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
