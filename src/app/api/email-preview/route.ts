import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getCompanySettings, getLatestGmailToken, getPORequestById } from "@/lib/db";
import { buildReplyRecipients } from "@/lib/gmail";
import { parseEmailAddresses } from "@/lib/parser";
import { buildReplyEmailContent } from "@/lib/signature";
import { isTitanMailConfigured } from "@/lib/titan";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = (await request.json()) as {
    poId?: string;
    notes?: string;
    deliveryProvider?: "auto" | "gmail" | "titan";
    toEmails?: string;
    ccEmails?: string;
    subject?: string;
  };
  if (!body.poId) {
    return NextResponse.json({ error: "poId is required" }, { status: 400 });
  }

  const [po, settings, gmailToken] = await Promise.all([
    getPORequestById(body.poId),
    getCompanySettings(),
    getLatestGmailToken(),
  ]);

  if (!po) {
    return NextResponse.json({ error: "PO not found" }, { status: 404 });
  }

  const titanConfigured = isTitanMailConfigured();
  const provider = body.deliveryProvider || "auto";
  const resolvedProvider: "gmail" | "titan" =
    provider === "titan" || (provider === "auto" && po.mail_provider === "titan" && titanConfigured)
      ? "titan"
      : gmailToken
        ? "gmail"
        : titanConfigured
          ? "titan"
          : "gmail";

  const selfEmail =
    resolvedProvider === "titan"
      ? process.env.TITAN_EMAIL || settings.titan_email
      : gmailToken?.email || settings.company_email;

  const toOverride = body.toEmails ? parseEmailAddresses(body.toEmails) : undefined;
  const ccOverride = body.ccEmails ? parseEmailAddresses(body.ccEmails) : undefined;

  const recipients = buildReplyRecipients(po, selfEmail, {
    to: toOverride?.length ? toOverride : undefined,
    cc: ccOverride,
  });

  const content = buildReplyEmailContent({
    po,
    settings,
    documents: po.documents || [],
    customNote: body.notes,
    subjectOverride: body.subject,
    previewOrigin: "",
  });

  return NextResponse.json({
    ok: true,
    zipFilename: `Po ${po.po_number}.zip`,
    recipients,
    resolvedProvider,
    availableProviders: {
      demoMode: process.env.DEMO_MODE === "true",
      gmailConnectedEmail: gmailToken?.email || null,
      titanConfigured,
      titanEmail: process.env.TITAN_EMAIL || null,
    },
    ...content,
  });
}
