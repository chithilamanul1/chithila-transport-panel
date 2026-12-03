import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getCompanySettings, getLatestGmailToken, getPORequestById } from "@/lib/db";
import { buildReplyRecipients } from "@/lib/gmail";
import { buildReplyEmailContent } from "@/lib/signature";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const { poId, notes } = (await request.json()) as { poId?: string; notes?: string };
  if (!poId) {
    return NextResponse.json({ error: "poId is required" }, { status: 400 });
  }

  const [po, settings, gmailToken] = await Promise.all([
    getPORequestById(poId),
    getCompanySettings(),
    getLatestGmailToken(),
  ]);

  if (!po) {
    return NextResponse.json({ error: "PO not found" }, { status: 404 });
  }

  const selfEmail =
    po.mail_provider === "titan"
      ? process.env.TITAN_EMAIL || settings.titan_email
      : gmailToken?.email || settings.company_email;

  const recipients = buildReplyRecipients(po, selfEmail);
  const content = buildReplyEmailContent({
    po,
    settings,
    documents: po.documents || [],
    customNote: notes,
    previewOrigin: "",
  });

  return NextResponse.json({
    ok: true,
    zipFilename: `Po ${po.po_number}.zip`,
    recipients,
    ...content,
  });
}
