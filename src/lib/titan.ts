import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import nodemailer from "nodemailer";
import { upsertPORequestFromEmail } from "./db";
import {
  buildReplyRecipients,
  formatRfcMessageId,
  type InlineLogoAttachment,
} from "./gmail";
import {
  detectIsReminderEmail,
  parseAdvantisEmailHtml,
  parseEmailAddresses,
} from "./parser";
import type { PORequestRecord } from "./types";

export function isTitanMailConfigured(): boolean {
  return Boolean(
    process.env.TITAN_ENABLED === "true" &&
      process.env.TITAN_EMAIL?.trim() &&
      process.env.TITAN_PASSWORD?.trim()
  );
}

export async function syncTitanInbox(): Promise<{
  enabled: boolean;
  email: string | null;
  scannedMessages: number;
  insertedCount: number;
  updatedReminders: number;
  skippedCount: number;
  insertedPOs: PORequestRecord[];
  reminderPOs: PORequestRecord[];
}> {
  if (!isTitanMailConfigured()) {
    return {
      enabled: false,
      email: process.env.TITAN_EMAIL?.trim() || null,
      scannedMessages: 0,
      insertedCount: 0,
      updatedReminders: 0,
      skippedCount: 0,
      insertedPOs: [],
      reminderPOs: [],
    };
  }

  const titanEmail = process.env.TITAN_EMAIL!.trim();
  const client = new ImapFlow({
    host: process.env.TITAN_IMAP_HOST || "imap.titan.email",
    port: Number(process.env.TITAN_IMAP_PORT || 993),
    secure: true,
    auth: {
      user: titanEmail,
      pass: process.env.TITAN_PASSWORD!,
    },
    logger: false,
  });

  let scannedMessages = 0;
  let insertedCount = 0;
  let updatedReminders = 0;
  let skippedCount = 0;
  const insertedPOs: PORequestRecord[] = [];
  const reminderPOs: PORequestRecord[] = [];

  try {
    await client.connect();
    const lock = await client.getMailboxLock("INBOX");

    try {
      const since = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);
      const uids = await client.search({ since });
      const recentUids = Array.isArray(uids) ? uids.slice(-40) : [];

      const domain = (process.env.GMAIL_TARGET_SENDER_DOMAIN || "advantis.world").toLowerCase();
      const keyword = (process.env.GMAIL_SUBJECT_KEYWORD || "CHITHILA PO REPORT").toLowerCase();

      for await (const msg of client.fetch(recentUids, { source: true, envelope: true })) {
        if (!msg.source) continue;
        const parsed = await simpleParser(msg.source);
        const subject = parsed.subject || "";
        const fromText = parsed.from?.text || "";

        if (
          !fromText.toLowerCase().includes(domain) &&
          !subject.toLowerCase().includes(keyword)
        ) {
          continue;
        }

        const fromEmails = parseEmailAddresses(fromText);
        if (fromEmails.includes(titanEmail.toLowerCase())) {
          continue;
        }
        scannedMessages += 1;
        const html = typeof parsed.html === "string" ? parsed.html : parsed.textAsHtml || "";
        const rows = parseAdvantisEmailHtml(html);
        if (!rows.length) continue;

        const toEmails = parseEmailAddresses(
          Array.isArray(parsed.to) ? parsed.to.map((t) => t.text) : parsed.to?.text
        );
        const ccEmails = parseEmailAddresses(
          Array.isArray(parsed.cc) ? parsed.cc.map((c) => c.text) : parsed.cc?.text
        );

        const isReminder = detectIsReminderEmail(subject, html);
        const receivedAt = (parsed.date || new Date()).toISOString();

        for (const row of rows) {
          const res = await upsertPORequestFromEmail({
            ...row,
            mail_provider: "titan",
            gmail_message_id: null,
            gmail_thread_id: parsed.inReplyTo || parsed.messageId || null,
            rfc_message_id: parsed.messageId || null,
            email_subject: subject,
            from_email: fromEmails[0] || fromText,
            to_emails: toEmails,
            cc_emails: ccEmails,
            email_received_at: receivedAt,
            is_reminder: isReminder,
          });
          if (res.action === "inserted") {
            insertedCount += 1;
            insertedPOs.push(res.record);
          } else if (res.action === "updated_reminder") {
            updatedReminders += 1;
            reminderPOs.push(res.record);
          } else {
            skippedCount += 1;
          }
        }
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => undefined);
  }

  return {
    enabled: true,
    email: titanEmail,
    scannedMessages,
    insertedCount,
    updatedReminders,
    skippedCount,
    insertedPOs,
    reminderPOs,
  };
}

export async function sendTitanReplyAll(params: {
  po: PORequestRecord;
  subject: string;
  text: string;
  html: string;
  zipFilename?: string;
  zipBuffer?: Buffer;
  toOverride?: string[];
  ccOverride?: string[];
  inlineLogo?: InlineLogoAttachment;
}): Promise<{ messageId: string; to: string[]; cc: string[] }> {
  if (!isTitanMailConfigured()) {
    throw new Error("Titan Mail is not configured. Set TITAN_ENABLED=true, TITAN_EMAIL, and TITAN_PASSWORD.");
  }

  const titanEmail = process.env.TITAN_EMAIL!.trim();
  const { to, cc } = buildReplyRecipients(params.po, titanEmail, {
    to: params.toOverride,
    cc: params.ccOverride,
  });
  if (!to.length) {
    throw new Error("Recipient (To) email address is missing. Add a To address and try again.");
  }

  const rfcReplyId = formatRfcMessageId(params.po.rfc_message_id);

  const transporter = nodemailer.createTransport({
    host: process.env.TITAN_SMTP_HOST || "smtp.titan.email",
    port: Number(process.env.TITAN_SMTP_PORT || 465),
    secure: Number(process.env.TITAN_SMTP_PORT || 465) === 465,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
    auth: {
      user: titanEmail,
      pass: process.env.TITAN_PASSWORD!,
    },
  });

  const attachments: Array<{
    filename: string;
    content: Buffer;
    contentType: string;
    cid?: string;
    contentDisposition?: "inline" | "attachment";
  }> = [];

  if (params.inlineLogo) {
    attachments.push({
      filename: params.inlineLogo.filename,
      content: params.inlineLogo.content,
      contentType: params.inlineLogo.mimeType,
      cid: params.inlineLogo.cid,
      contentDisposition: "inline",
    });
  }

  if (params.zipFilename && params.zipBuffer) {
    attachments.push({
      filename: params.zipFilename,
      content: params.zipBuffer,
      contentType: "application/zip",
      contentDisposition: "attachment",
    });
  }

  const info = await transporter.sendMail({
    from: `"Chithila Transport Services" <${titanEmail}>`,
    to,
    cc: cc.length ? cc : undefined,
    subject: params.subject,
    inReplyTo: rfcReplyId || undefined,
    references: rfcReplyId || undefined,
    text: params.text,
    html: params.html,
    attachments,
  });

  return {
    messageId: info.messageId || `titan-${Date.now()}`,
    to,
    cc,
  };
}
