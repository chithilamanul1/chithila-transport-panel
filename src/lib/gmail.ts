import { google } from "googleapis";
import { getLatestGmailToken, upsertGmailToken, upsertPORequestFromEmail } from "./db";
import {
  detectIsReminderEmail,
  parseAdvantisEmailHtml,
  parseEmailAddresses,
} from "./parser";
import type { PORequestRecord } from "./types";

export const GMAIL_SCOPES = [
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/gmail.modify",
  "https://www.googleapis.com/auth/userinfo.email",
];

export function isGmailOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim() &&
      process.env.GOOGLE_REDIRECT_URI?.trim()
  );
}

export function createOAuth2Client() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI
  );
}

export function getGmailAuthUrl(): string {
  const client = createOAuth2Client();
  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: GMAIL_SCOPES,
  });
}

export async function getAuthenticatedGmailClient() {
  const token = await getLatestGmailToken();
  if (!token) return null;

  const client = createOAuth2Client();
  client.setCredentials({
    access_token: token.access_token,
    refresh_token: token.refresh_token,
    expiry_date: token.expiry_date || undefined,
    token_type: token.token_type,
  });

  client.on("tokens", async (newTokens) => {
    if (newTokens.access_token) {
      await upsertGmailToken({
        email: token.email,
        access_token: newTokens.access_token,
        refresh_token: newTokens.refresh_token || token.refresh_token,
        expiry_date: newTokens.expiry_date ?? token.expiry_date,
        scope: newTokens.scope ?? token.scope,
      });
    }
  });

  return {
    client,
    accountEmail: token.email,
    gmail: google.gmail({ version: "v1", auth: client }),
  };
}

interface GmailPart {
  mimeType?: string | null;
  body?: { data?: string | null } | null;
  parts?: GmailPart[] | null;
}

function findMimeBody(payload: GmailPart | null | undefined, targetMime: string): string {
  if (!payload) return "";
  const mime = (payload.mimeType || "").toLowerCase().split(";")[0].trim();
  if (mime === targetMime && payload.body?.data) {
    return Buffer.from(payload.body.data, "base64url").toString("utf8");
  }
  if (payload.parts?.length) {
    for (const part of payload.parts) {
      const found = findMimeBody(part, targetMime);
      if (found) return found;
    }
  }
  return "";
}

export function extractHtmlFromPayload(payload?: GmailPart | null): string {
  if (!payload) return "";
  const html = findMimeBody(payload, "text/html");
  if (html) return html;

  const plain = findMimeBody(payload, "text/plain");
  if (plain) return `<pre>${plain}</pre>`;

  const mime = (payload.mimeType || "").toLowerCase();
  if (!mime.startsWith("multipart/") && payload.body?.data) {
    return Buffer.from(payload.body.data, "base64url").toString("utf8");
  }
  return "";
}

const scannedGmailMessageCache = new Set<string>();

export async function syncGmailInbox(options?: { force?: boolean }): Promise<{
  connectedEmail: string | null;
  scannedMessages: number;
  insertedCount: number;
  updatedReminders: number;
  skippedCount: number;
  insertedPOs: PORequestRecord[];
  reminderPOs: PORequestRecord[];
  error?: string;
}> {
  const force = Boolean(options?.force);
  const auth = await getAuthenticatedGmailClient();
  if (!auth) {
    return {
      connectedEmail: null,
      scannedMessages: 0,
      insertedCount: 0,
      updatedReminders: 0,
      skippedCount: 0,
      insertedPOs: [],
      reminderPOs: [],
    };
  }

  const domain = (process.env.GMAIL_TARGET_SENDER_DOMAIN || "advantis.world")
    .replace(/^@/, "")
    .trim();
  const keyword = (process.env.GMAIL_SUBJECT_KEYWORD || "CHITHILA PO REPORT").trim();
  const query = `(from:${domain} OR subject:"${keyword}") newer_than:60d`;

  try {
    const listRes = await auth.gmail.users.messages.list({
      userId: "me",
      q: query,
      maxResults: force ? 100 : 25,
    });

    const messages = listRes.data.messages || [];
    let insertedCount = 0;
    let updatedReminders = 0;
    let skippedCount = 0;
    let scannedMessages = 0;
    const insertedPOs: PORequestRecord[] = [];
    const reminderPOs: PORequestRecord[] = [];

    for (const item of messages) {
      if (!item.id) continue;
      if (!force && scannedGmailMessageCache.has(item.id)) {
        skippedCount += 1;
        continue;
      }

      scannedMessages += 1;
      const msgRes = await auth.gmail.users.messages.get({
        userId: "me",
        id: item.id,
        format: "full",
      });

      const msg = msgRes.data;
      const headers = msg.payload?.headers || [];
      const getHeader = (name: string) =>
        headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value || "";

      const subject = getHeader("Subject");
      const fromRaw = getHeader("From");
      const toRaw = getHeader("To");
      const ccRaw = getHeader("Cc");
      const rfcMessageId = getHeader("Message-ID") || getHeader("Message-Id");
      const dateHeader = getHeader("Date");

      const html = extractHtmlFromPayload(msg.payload as GmailPart | undefined);
      const rows = parseAdvantisEmailHtml(html);

      if (scannedGmailMessageCache.size > 500) {
        scannedGmailMessageCache.clear();
      }
      scannedGmailMessageCache.add(item.id);

      if (!rows.length) continue;

      const fromEmails = parseEmailAddresses(fromRaw);
      const toEmails = parseEmailAddresses(toRaw);
      const ccEmails = parseEmailAddresses(ccRaw);
      const isReminder = detectIsReminderEmail(subject, html);
      const receivedAt = dateHeader
        ? new Date(dateHeader).toISOString()
        : msg.internalDate
          ? new Date(Number(msg.internalDate)).toISOString()
          : new Date().toISOString();

      for (const row of rows) {
        const res = await upsertPORequestFromEmail({
          ...row,
          mail_provider: "gmail",
          gmail_message_id: msg.id || null,
          gmail_thread_id: msg.threadId || null,
          rfc_message_id: rfcMessageId || null,
          email_subject: subject,
          from_email: fromEmails[0] || fromRaw,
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

    return {
      connectedEmail: auth.accountEmail,
      scannedMessages,
      insertedCount,
      updatedReminders,
      skippedCount,
      insertedPOs,
      reminderPOs,
    };
  } catch (err) {
    return {
      connectedEmail: auth.accountEmail,
      scannedMessages: 0,
      insertedCount: 0,
      updatedReminders: 0,
      skippedCount: 0,
      insertedPOs: [],
      reminderPOs: [],
      error: err instanceof Error ? err.message : "Gmail sync error",
    };
  }
}

function wrapBase64(b64: string): string {
  return b64.match(/.{1,76}/g)?.join("\r\n") || b64;
}

export function buildReplyRecipients(po: PORequestRecord, selfEmail?: string | null) {
  const selfLower = (selfEmail || "").trim().toLowerCase();
  const to = parseEmailAddresses(po.from_email).filter((e) => e !== selfLower);
  const ccPool = [...(po.to_emails || []), ...(po.cc_emails || [])]
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e && e !== selfLower && !to.includes(e));

  const cc = Array.from(new Set(ccPool));
  return {
    to: to.length ? to : parseEmailAddresses(po.from_email),
    cc,
  };
}

export async function sendGmailReplyAll(params: {
  po: PORequestRecord;
  subject: string;
  text: string;
  html: string;
  zipFilename: string;
  zipBuffer: Buffer;
}): Promise<{ messageId: string; to: string[]; cc: string[] }> {
  const auth = await getAuthenticatedGmailClient();
  if (!auth) {
    throw new Error("Gmail account is not connected. Please authorize Gmail in Settings.");
  }

  const { to, cc } = buildReplyRecipients(params.po, auth.accountEmail);
  if (!to.length) {
    throw new Error("Original sender email address is missing for Reply-All.");
  }

  const mixedBoundary = `----=_ChithilaMixed_${Date.now().toString(36)}`;
  const altBoundary = `----=_ChithilaAlt_${Date.now().toString(36)}`;

  const headers: string[] = [
    `From: ${auth.accountEmail}`,
    `To: ${to.join(", ")}`,
    ...(cc.length ? [`Cc: ${cc.join(", ")}`] : []),
    `Subject: ${params.subject}`,
    "MIME-Version: 1.0",
    ...(params.po.rfc_message_id
      ? [
          `In-Reply-To: ${params.po.rfc_message_id}`,
          `References: ${params.po.rfc_message_id}`,
        ]
      : []),
    `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
  ];

  const mimeBody = [
    ...headers,
    "",
    `--${mixedBoundary}`,
    `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
    "",
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: 7bit",
    "",
    params.text,
    "",
    `--${altBoundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrapBase64(Buffer.from(params.html, "utf8").toString("base64")),
    "",
    `--${altBoundary}--`,
    "",
    `--${mixedBoundary}`,
    `Content-Type: application/zip; name="${params.zipFilename}"`,
    `Content-Disposition: attachment; filename="${params.zipFilename}"`,
    "Content-Transfer-Encoding: base64",
    "",
    wrapBase64(params.zipBuffer.toString("base64")),
    "",
    `--${mixedBoundary}--`,
  ].join("\r\n");

  const raw = Buffer.from(mimeBody, "utf8").toString("base64url");

  const sent = await auth.gmail.users.messages.send({
    userId: "me",
    requestBody: {
      raw,
      threadId: params.po.gmail_thread_id || undefined,
    },
  });

  return {
    messageId: sent.data.id || `gmail-${Date.now()}`,
    to,
    cc,
  };
}
