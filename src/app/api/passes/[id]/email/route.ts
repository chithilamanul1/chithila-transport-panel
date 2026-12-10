import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getAirforcePassById, updateAirforcePassStatus, logAudit } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";
import { sendAirforcePassEmail } from "@/lib/airforceEmail";

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized. Please log in to dispatch permission emails." }, { status: 401 });
  }

  const { id } = await params;
  const pass = await getAirforcePassById(id);
  if (!pass || !pass.pdf_path) {
    return NextResponse.json({ error: "Pass record or PDF document not found." }, { status: 404 });
  }

  try {
    const body = await req.json().catch(() => ({}));
    const recipientOverride = typeof body.recipientOverride === "string" ? body.recipientOverride : undefined;

    const pdfBuffer = await readStoredFile(pass.pdf_path);
    const emailResult = await sendAirforcePassEmail({
      pass,
      pdfBuffer,
      recipientOverride,
    });

    const now = new Date().toISOString();
    const updated = await updateAirforcePassStatus(pass.id, "EMAILED", {
      emailed_at: now,
      approved_by: user.full_name || user.username,
      notes: `Sent via ${emailResult.provider} (MsgID: ${emailResult.messageId}) to ${emailResult.recipient}`,
    });

    // Record audit event
    await logAudit({
      actor_id: user.id,
      actor_name: user.full_name,
      action: "PASS_EMAILED",
      target_type: "AIRFORCE_PASS",
      target_id: pass.id,
      metadata: {
        passRef: pass.pass_ref,
        recipient: emailResult.recipient,
        provider: emailResult.provider,
        messageId: emailResult.messageId,
      },
      channel: "WEB",
    });

    return NextResponse.json({
      success: true,
      pass: updated,
      provider: emailResult.provider,
      messageId: emailResult.messageId,
      emailedAt: now,
    });
  } catch (err) {
    console.error(`Failed to send Air Force pass email for ${id}:`, err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to send email" },
      { status: 500 }
    );
  }
}
