import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { listPORequests, listTripHires } from "@/lib/db";
import { generateStatementOfAccountPdf, type StatementItem } from "@/lib/statementPdf";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const url = new URL(request.url);
  const clientName = url.searchParams.get("client") || "Hayleys Advantis Limited / Free Zone Operations";
  const month = url.searchParams.get("month"); // e.g. "2026-11" or "2026-12"

  try {
    const [pos, hires] = await Promise.all([
      listPORequests({ includeDeleted: false }),
      listTripHires("ALL", { includeDeleted: false }),
    ]);

    const now = Date.now();
    const items: StatementItem[] = [];

    // Helper to calculate days overdue
    const getDaysOld = (dateStr?: string | null) => {
      if (!dateStr) return 0;
      const d = new Date(dateStr).getTime();
      if (Number.isNaN(d)) return 0;
      return Math.max(0, Math.floor((now - d) / (1000 * 60 * 60 * 24)));
    };

    // 1. Process POs
    for (const po of pos) {
      if (po.payment_status === "PAID") continue;

      const billed = Number(po.invoice_amount) || 0;
      const received = Number(po.received_amount) || 0;
      const balance = Math.max(0, billed - received);

      // If already fully paid by amount check
      if (billed > 0 && balance <= 0) continue;

      const dateStr = po.cusdec_close_on || po.created_at?.slice(0, 10) || "";
      if (month && dateStr && !dateStr.startsWith(month)) continue;

      const daysOld = getDaysOld(dateStr);

      items.push({
        id: po.id,
        date: dateStr,
        ref_no: po.ref_no || "-",
        po_number: po.po_number || "-",
        invoice_number: po.invoice_number || null,
        vehicle_no: po.vehicle_no || "-",
        destination: po.vendor || "Advantis Free Zone",
        billed_amount: billed,
        received_amount: received,
        balance_due: balance > 0 ? balance : billed,
        days_overdue: daysOld,
        status: po.payment_status || "UNBILLED",
      });
    }

    // 2. Process Trip Hires that are not matched to PO or are also unpaid
    for (const hire of hires) {
      // If linked to an existing PO already in items, skip to avoid double counting
      if (hire.matched_po_id && items.some((i) => i.id === hire.matched_po_id)) {
        continue;
      }
      if (hire.payment_status === "PAID") continue;

      const billed = Number(hire.transport_charge) || 0;
      const received = Number(hire.received_amount) || 0;
      const balance = Math.max(0, billed - received);

      if (billed > 0 && balance <= 0) continue;

      const dateStr = hire.trip_date || hire.start_date || hire.created_at?.slice(0, 10) || "";
      if (month && dateStr && !dateStr.startsWith(month)) continue;

      const daysOld = getDaysOld(dateStr);

      items.push({
        id: hire.id,
        date: dateStr,
        ref_no: hire.transport_ref_no || "-",
        po_number: hire.matched_po_number || "-",
        invoice_number: null,
        vehicle_no: hire.vehicle_no || "-",
        destination: hire.transport_to || hire.shipper || "Free Zone",
        billed_amount: billed,
        received_amount: received,
        balance_due: balance > 0 ? balance : billed,
        days_overdue: daysOld,
        status: hire.payment_status || "UNBILLED",
      });
    }

    // Sort items by date descending
    items.sort((a, b) => (b.date || "").localeCompare(a.date || ""));

    const { buffer, totalDue, fileName } = await generateStatementOfAccountPdf({
      client_name: clientName,
      statement_date: new Date().toISOString().slice(0, 10),
      items,
    });

    return new Response(buffer as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Content-Length": String(buffer.length),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate statement" },
      { status: 500 }
    );
  }
}
