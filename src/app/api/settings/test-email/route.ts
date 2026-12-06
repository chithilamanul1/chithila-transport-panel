import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getCompanySettings, getLatestGmailToken } from "@/lib/db";
import { loadInlineSignatureLogo, sendGmailReplyAll } from "@/lib/gmail";
import { parseEmailAddresses } from "@/lib/parser";
import { buildReplyEmailContent } from "@/lib/signature";
import { isTitanMailConfigured, sendTitanReplyAll } from "@/lib/titan";
import type { PORequestRecord } from "@/lib/types";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      provider?: "gmail" | "titan";
      toEmail?: string;
    };

    const [settings, gmailToken, inlineLogo] = await Promise.all([
      getCompanySettings(),
      getLatestGmailToken(),
      loadInlineSignatureLogo(),
    ]);

    const provider =
      body.provider === "titan"
        ? "titan"
        : body.provider === "gmail"
          ? "gmail"
          : gmailToken
            ? "gmail"
            : "titan";

    const fallbackTo =
      provider === "titan"
        ? process.env.TITAN_EMAIL || settings.titan_email
        : gmailToken?.email || settings.company_email;

    const toList = parseEmailAddresses(body.toEmail || fallbackTo);
    if (!toList.length) {
      return NextResponse.json(
        { error: "Enter a recipient email address to send a test email." },
        { status: 400 }
      );
    }

    const dummyPo: PORequestRecord = {
      id: "test-email",
      po_number: "TEST-000",
      ref_no: "TEST-REF",
      cusdec_no: "",
      cusdec_close_on: "",
      vehicle_no: "DAC-1694",
      container_no: "",
      vehicle_size: "",
      seal_no: "",
      vendor: "CHITHILA",
      mail_provider: provider,
      gmail_message_id: null,
      gmail_thread_id: null,
      rfc_message_id: null,
      email_subject: "CHITHILA PO PORTAL — Live Mail Connection Test",
      from_email: toList[0],
      to_emails: [],
      cc_emails: [],
      email_received_at: new Date().toISOString(),
      status: "PENDING",
      reminder_count: 0,
      zip_url: null,
      zip_filename: null,
      notes: null,
      submitted_at: null,
      submitted_by: null,
      invoice_number: null,
      invoice_amount: null,
      payment_status: "UNBILLED",
      paid_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const payload = buildReplyEmailContent({
      po: dummyPo,
      settings,
      documents: [],
      customNote: `Live ${provider.toUpperCase()} email delivery test sent from Settings at ${new Date().toLocaleString()}.`,
      subjectOverride: "Chithila PO Portal — Live Email Delivery Test",
      logoCid: inlineLogo?.cid,
    });

    if (provider === "gmail") {
      if (!gmailToken) {
        return NextResponse.json(
          { error: "Gmail is not connected. Click Connect Gmail Account first." },
          { status: 400 }
        );
      }
      const res = await sendGmailReplyAll({
        po: dummyPo,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
        toOverride: toList,
        ccOverride: [],
        inlineLogo,
      });
      return NextResponse.json({
        ok: true,
        provider: "gmail",
        messageId: res.messageId,
        to: res.to,
      });
    }

    if (!isTitanMailConfigured()) {
      return NextResponse.json(
        { error: "Titan Mail is not configured on this server." },
        { status: 400 }
      );
    }

    const res = await sendTitanReplyAll({
      po: dummyPo,
      subject: payload.subject,
      text: payload.text,
      html: payload.html,
      toOverride: toList,
      ccOverride: [],
      inlineLogo,
    });

    return NextResponse.json({
      ok: true,
      provider: "titan",
      messageId: res.messageId,
      to: res.to,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Test email failed" },
      { status: 500 }
    );
  }
}
