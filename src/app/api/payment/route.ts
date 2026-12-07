import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { updatePaymentDetails } from "@/lib/db";
import type { PaymentStatus } from "@/lib/types";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as {
      type?: "po" | "hire";
      id?: string;
      received_amount?: number | null;
      payment_status?: PaymentStatus;
      payment_slip_no?: string | null;
      deduction_notes?: string | null;
      paid_at?: string | null;
    };

    if (!body.type || !body.id || !body.payment_status) {
      return NextResponse.json({ error: "type, id, and payment_status are required" }, { status: 400 });
    }

    const updated = await updatePaymentDetails({
      type: body.type,
      id: body.id,
      received_amount: body.received_amount !== undefined ? (body.received_amount === null ? null : Number(body.received_amount)) : undefined,
      payment_status: body.payment_status,
      payment_slip_no: body.payment_slip_no,
      deduction_notes: body.deduction_notes,
      paid_at: body.paid_at,
    });

    if (!updated) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    return NextResponse.json({ ok: true, item: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update payment" },
      { status: 500 }
    );
  }
}
