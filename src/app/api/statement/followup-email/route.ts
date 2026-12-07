import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { listPORequests, listTripHires } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const [pos, hires] = await Promise.all([
      listPORequests({ includeDeleted: false }),
      listTripHires("ALL", { includeDeleted: false }),
    ]);

    const now = Date.now();
    const overdueItems: Array<{
      ref_no: string;
      po_number: string;
      invoice_no: string;
      date: string;
      amount: number;
      days: number;
    }> = [];

    // Helper for days old
    const getDaysOld = (dateStr?: string | null) => {
      if (!dateStr) return 0;
      const d = new Date(dateStr).getTime();
      if (Number.isNaN(d)) return 0;
      return Math.max(0, Math.floor((now - d) / (1000 * 60 * 60 * 24)));
    };

    for (const po of pos) {
      if (po.payment_status === "PAID") continue;
      const billed = Number(po.invoice_amount) || 0;
      const received = Number(po.received_amount) || 0;
      const due = Math.max(0, billed - received);
      if (due <= 0 && billed > 0) continue;

      const dateStr = po.cusdec_close_on || po.created_at?.slice(0, 10) || "";
      const days = getDaysOld(dateStr);

      if (days >= 30) {
        overdueItems.push({
          ref_no: po.ref_no || "-",
          po_number: po.po_number || "-",
          invoice_no: po.invoice_number || "-",
          date: dateStr,
          amount: due > 0 ? due : billed,
          days,
        });
      }
    }

    for (const hire of hires) {
      if (hire.matched_po_id && overdueItems.some((i) => i.po_number === hire.matched_po_number)) {
        continue;
      }
      if (hire.payment_status === "PAID") continue;
      const billed = Number(hire.transport_charge) || 0;
      const received = Number(hire.received_amount) || 0;
      const due = Math.max(0, billed - received);
      if (due <= 0 && billed > 0) continue;

      const dateStr = hire.trip_date || hire.start_date || hire.created_at?.slice(0, 10) || "";
      const days = getDaysOld(dateStr);

      if (days >= 30) {
        overdueItems.push({
          ref_no: hire.transport_ref_no || "-",
          po_number: hire.matched_po_number || "-",
          invoice_no: "-",
          date: dateStr,
          amount: due > 0 ? due : billed,
          days,
        });
      }
    }

    // Sort oldest first
    overdueItems.sort((a, b) => b.days - a.days);

    const totalOverdue = overdueItems.reduce((s, i) => s + i.amount, 0);

    const subject = `Payment Reminder: Outstanding Transport Invoices (Total LKR ${totalOverdue.toLocaleString("en-US")}) - Chithila Transport Service`;

    const itemLines = overdueItems
      .map(
        (i, idx) =>
          `${idx + 1}. Ref: ${i.ref_no} | PO: ${i.po_number} | Invoice: ${i.invoice_no} | Date: ${i.date} | Amount: LKR ${i.amount.toLocaleString("en-US")} (${i.days} days overdue)`
      )
      .join("\n");

    const body = `Dear Hayleys Advantis Accounts Team,

We hope this email finds you well.

We are writing to kindly follow up on the following transport service invoices/POs that remain outstanding for more than 30 days:

${itemLines}

--------------------------------------------------
TOTAL OUTSTANDING DUE: LKR ${totalOverdue.toLocaleString("en-US", { minimumFractionDigits: 2 })}
--------------------------------------------------

Could you kindly check with your finance department and provide us with an estimated payment / remittance date for these pending items?

Bank Remittance Details:
- Beneficiary: Chithila Transport Service
- Bank: Commercial Bank of Ceylon
- Branch: Seeduwa Branch
- Account No: 1000123456 (LKR)

If any of these invoices require additional documentation or clarification, please do not hesitate to contact us.

Thank you very much for your continued partnership and prompt attention to this matter.

Warm regards,

Accounts Department
Chithila Transport Service
No. 20 A, Amuna Road, Seeduwa
Tel: 077 341 0449 / 071 812 0449
Email: info@chithilatransport.com`;

    return NextResponse.json({
      ok: true,
      email: {
        to: "accounts@hayleysadvantis.com",
        subject,
        body,
        overdueCount: overdueItems.length,
        totalOverdueAmount: totalOverdue,
        items: overdueItems,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate follow-up email" },
      { status: 500 }
    );
  }
}
