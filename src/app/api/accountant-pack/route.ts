import { NextResponse } from "next/server";
import JSZip from "jszip";
import { getSessionUser } from "@/lib/auth";
import { listPORequests, listTripHires } from "@/lib/db";
import { buildPOBillingCsv, buildRefBookLedgerCsv } from "@/lib/exportCsv";
import { buildRefLookupBundles } from "@/lib/refMatcher";
import { buildInvoicePayloadFromRefBundle } from "@/lib/invoiceDefaults";
import { generateChithilaInvoicePdf } from "@/lib/invoicePdf";
import { generateStatementOfAccountPdf, type StatementItem } from "@/lib/statementPdf";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const url = new URL(request.url);
  // Default to current month or selected month (format: YYYY-MM)
  const month = url.searchParams.get("month") || new Date().toISOString().slice(0, 7);

  try {
    const [allPos, allHires] = await Promise.all([
      listPORequests({ includeDeleted: false }),
      listTripHires("ALL", { includeDeleted: false }),
    ]);

    // Filter to selected month
    const pos = allPos.filter((p) => {
      const d = p.cusdec_close_on || p.created_at?.slice(0, 10) || "";
      return d.startsWith(month);
    });

    const hires = allHires.filter((h) => {
      const d = h.trip_date || h.start_date || h.created_at?.slice(0, 10) || "";
      return d.startsWith(month);
    });

    const bundles = buildRefLookupBundles(pos, hires);

    const zip = new JSZip();

    // 1. Ref Book Ledger CSV
    const refCsv = buildRefBookLedgerCsv(bundles);
    zip.file(`Chithila_Transport_Ref_Book_${month}.csv`, refCsv);

    // 2. PO Billing CSV
    const poCsv = buildPOBillingCsv(pos);
    zip.file(`PO_Billing_Report_${month}.csv`, poCsv);

    // 3. Statement of Account PDF for unpaid items in this month
    const now = Date.now();
    const statementItems: StatementItem[] = [];

    for (const p of pos) {
      if (p.payment_status === "PAID") continue;
      const billed = Number(p.invoice_amount) || 0;
      const received = Number(p.received_amount) || 0;
      const balance = Math.max(0, billed - received);
      if (billed > 0 && balance <= 0) continue;

      const dateStr = p.cusdec_close_on || p.created_at?.slice(0, 10) || "";
      const days = dateStr ? Math.max(0, Math.floor((now - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24))) : 0;

      statementItems.push({
        id: p.id,
        date: dateStr,
        ref_no: p.ref_no || "-",
        po_number: p.po_number || "-",
        invoice_number: p.invoice_number || null,
        vehicle_no: p.vehicle_no || "-",
        destination: p.vendor || "Advantis Free Zone",
        billed_amount: billed,
        received_amount: received,
        balance_due: balance > 0 ? balance : billed,
        days_overdue: days,
        status: p.payment_status || "UNBILLED",
      });
    }

    if (statementItems.length > 0) {
      const { buffer: stmtBuf } = await generateStatementOfAccountPdf({
        client_name: "Hayleys Advantis Limited / Free Zone Operations",
        statement_date: new Date().toISOString().slice(0, 10),
        items: statementItems,
      });
      zip.file(`Statement_of_Account_${month}.pdf`, stmtBuf);
    }

    // 4. Invoices Folder: generate PDF for each bundle
    const invoicesFolder = zip.folder("Invoices");
    for (const b of bundles) {
      try {
        const payload = buildInvoicePayloadFromRefBundle(b);
        const { buffer: invBuf, fileName } = await generateChithilaInvoicePdf(payload);
        invoicesFolder?.file(fileName, invBuf);
      } catch (err) {
        console.error("Error generating invoice PDF for pack:", b.transportRefNo, err);
      }
    }

    // Generate final zip buffer
    const content = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
    const zipName = `Chithila_Accountant_Pack_${month}.zip`;

    return new Response(content as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${zipName}"`,
        "Content-Length": String(content.length),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate accountant pack" },
      { status: 500 }
    );
  }
}
