import fs from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { google } from "googleapis";
import {
  addSubmissionLog,
  getLatestGmailToken,
  listPORequests,
  updatePOStatus,
  upsertGmailToken,
  upsertPORequestFromEmail,
} from "./db";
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
  filename?: string | null;
  mimeType?: string | null;
  body?: { data?: string | null } | null;
  parts?: GmailPart[] | null;
}

export function collectAttachmentFilenames(payload?: GmailPart | null): string[] {
  const names: string[] = [];
  if (!payload) return names;
  if (payload.filename && payload.filename.trim()) {
    names.push(payload.filename.trim());
  }
  if (payload.parts?.length) {
    for (const part of payload.parts) {
      names.push(...collectAttachmentFilenames(part));
    }
  }
  return Array.from(new Set(names));
}

export function extractPoNumbersFromText(text: string): string[] {
  const found = new Set<string>();
  const raw = String(text || "");
  for (const m of raw.matchAll(/\b(65\d{7,10})\b/g)) {
    found.add(m[1]);
  }
  for (const m of raw.matchAll(/\bPO[\s.:#-]*(\d{7,12})\b/gi)) {
    found.add(m[1]);
  }
  return Array.from(found);
}

export function isOwnSentMessage(params: {
  fromRaw?: string | null;
  labelIds?: string[] | null;
  accountEmail?: string | null;
}): boolean {
  if (params.labelIds?.includes("SENT")) return true;
  const selfLower = (params.accountEmail || "").trim().toLowerCase();
  if (!selfLower || !params.fromRaw) return false;
  return parseEmailAddresses(params.fromRaw).includes(selfLower);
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
const scannedSentMessageCache = new Set<string>();

export async function reconcileSentMessageWithPOs(params: {
  messageId: string;
  threadId?: string | null;
  subject: string;
  snippet?: string;
  toRaw: string;
  ccRaw?: string;
  sentAtIso: string;
  attachmentNames: string[];
  domain: string;
  openPOs?: PORequestRecord[];
}): Promise<PORequestRecord[]> {
  const {
    messageId,
    threadId,
    subject,
    snippet = "",
    toRaw,
    ccRaw = "",
    sentAtIso,
    attachmentNames,
    domain,
    openPOs,
  } = params;

  const recipientsText = `${toRaw} ${ccRaw}`.toLowerCase();
  const hasZipOrPdf = attachmentNames.some((n) => /\.(zip|pdf|jpe?g|png)$/i.test(n));
  const combinedText = `${subject} ${attachmentNames.join(" ")} ${snippet}`;
  const poNumbersInText = extractPoNumbersFromText(combinedText);

  const looksLikePoDispatch =
    hasZipOrPdf ||
    (recipientsText.includes(domain.toLowerCase()) &&
      (poNumbersInText.length > 0 ||
        /attached|zip|invoice|gate\s*pass|boi|cusdec|time\s*sheet/i.test(combinedText)));

  if (!looksLikePoDispatch) return [];

  const candidates = openPOs || (await listPORequests({ status: "OPEN" }));
  const matched = candidates.filter((po) => {
    if (po.status === "SUBMITTED") return false;
    if (threadId && po.gmail_thread_id && po.gmail_thread_id === threadId) {
      return hasZipOrPdf || poNumbersInText.length === 0 || poNumbersInText.includes(po.po_number);
    }
    return poNumbersInText.includes(po.po_number);
  });

  if (!matched.length) return [];

  const zipName =
    attachmentNames.find((n) => n.toLowerCase().endsWith(".zip")) ||
    attachmentNames[0] ||
    null;

  const updatedPOs: PORequestRecord[] = [];
  const toEmails = parseEmailAddresses(toRaw);
  const ccEmails = parseEmailAddresses(ccRaw);

  for (const po of matched) {
    const updated = await updatePOStatus(po.id, {
      status: "SUBMITTED",
      zip_filename: po.zip_filename || zipName,
      submitted_at: sentAtIso,
      submitted_by: "Gmail Sent Mail",
    });
    if (updated) {
      updatedPOs.push(updated);
      await addSubmissionLog({
        po_request_id: po.id,
        po_number: po.po_number,
        mail_provider: "gmail",
        zip_filename: po.zip_filename || zipName || `Gmail Sent (${po.po_number})`,
        file_count: attachmentNames.length,
        file_names: attachmentNames,
        to_recipients: toEmails,
        cc_recipients: ccEmails,
        sent_message_id: messageId,
        status: "SUCCESS",
        error_message: null,
        created_by: "Gmail Sent Sync",
      }).catch(() => undefined);
    }
  }

  return updatedPOs;
}

export async function syncGmailInbox(options?: { force?: boolean }): Promise<{
  connectedEmail: string | null;
  scannedMessages: number;
  insertedCount: number;
  updatedReminders: number;
  markedSubmittedCount: number;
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
      markedSubmittedCount: 0,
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
    const [listRes, sentListRes] = await Promise.all([
      auth.gmail.users.messages.list({
        userId: "me",
        q: query,
        maxResults: force ? 100 : 25,
      }),
      auth.gmail.users.messages.list({
        userId: "me",
        q: `in:sent (to:${domain} OR subject:"${keyword}" OR subject:"PO" OR has:attachment) newer_than:45d`,
        maxResults: force ? 50 : 20,
      }),
    ]);

    const messages = listRes.data.messages || [];
    let insertedCount = 0;
    let updatedReminders = 0;
    let markedSubmittedCount = 0;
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

      if (scannedGmailMessageCache.size > 500) {
        scannedGmailMessageCache.clear();
      }
      scannedGmailMessageCache.add(item.id);

      const receivedAt = dateHeader
        ? new Date(dateHeader).toISOString()
        : msg.internalDate
          ? new Date(Number(msg.internalDate)).toISOString()
          : new Date().toISOString();

      // Never treat our own sent email replies as inbound PO requests or reminders
      if (
        isOwnSentMessage({
          fromRaw,
          labelIds: msg.labelIds,
          accountEmail: auth.accountEmail,
        })
      ) {
        const attachmentNames = collectAttachmentFilenames(msg.payload as GmailPart | undefined);
        const marked = await reconcileSentMessageWithPOs({
          messageId: msg.id || item.id,
          threadId: msg.threadId,
          subject,
          snippet: msg.snippet || "",
          toRaw,
          ccRaw,
          sentAtIso: receivedAt,
          attachmentNames,
          domain,
        });
        markedSubmittedCount += marked.length;
        continue;
      }

      const html = extractHtmlFromPayload(msg.payload as GmailPart | undefined);
      const rows = parseAdvantisEmailHtml(html);

      if (!rows.length) continue;

      const fromEmails = parseEmailAddresses(fromRaw);
      const toEmails = parseEmailAddresses(toRaw);
      const ccEmails = parseEmailAddresses(ccRaw);
      const isReminder = detectIsReminderEmail(subject, html);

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

    // Reconcile manually sent emails in Gmail Sent folder against open POs
    const sentMessages = sentListRes.data.messages || [];
    if (sentMessages.length > 0) {
      const openPOs = await listPORequests({ status: "OPEN" });
      if (openPOs.length > 0) {
        for (const item of sentMessages) {
          if (!item.id) continue;
          if (!force && scannedSentMessageCache.has(item.id)) continue;

          const msgRes = await auth.gmail.users.messages.get({
            userId: "me",
            id: item.id,
            format: "full",
          });
          const msg = msgRes.data;
          const headers = msg.payload?.headers || [];
          const getHeader = (name: string) =>
            headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value || "";

          const dateHeader = getHeader("Date");
          const sentAtIso = dateHeader
            ? new Date(dateHeader).toISOString()
            : msg.internalDate
              ? new Date(Number(msg.internalDate)).toISOString()
              : new Date().toISOString();

          const attachmentNames = collectAttachmentFilenames(msg.payload as GmailPart | undefined);
          const marked = await reconcileSentMessageWithPOs({
            messageId: msg.id || item.id,
            threadId: msg.threadId,
            subject: getHeader("Subject"),
            snippet: msg.snippet || "",
            toRaw: getHeader("To"),
            ccRaw: getHeader("Cc"),
            sentAtIso,
            attachmentNames,
            domain,
            openPOs,
          });
          markedSubmittedCount += marked.length;

          if (scannedSentMessageCache.size > 500) {
            scannedSentMessageCache.clear();
          }
          scannedSentMessageCache.add(item.id);
        }
      }
    }

    return {
      connectedEmail: auth.accountEmail,
      scannedMessages,
      insertedCount,
      updatedReminders,
      markedSubmittedCount,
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
      markedSubmittedCount: 0,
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

function encodeMimeHeader(value: string): string {
  const clean = value.replace(/[\r\n]+/g, " ").trim();
  if (/^[\x20-\x7E]*$/.test(clean)) return clean;
  return `=?UTF-8?B?${Buffer.from(clean, "utf8").toString("base64")}?=`;
}

export function formatRfcMessageId(id?: string | null): string | null {
  const trimmed = (id || "").trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("<") && trimmed.endsWith(">")) return trimmed;
  const inner = trimmed.replace(/^<|>$/g, "").trim();
  return inner ? `<${inner}>` : null;
}

function mapGmailSendError(err: unknown): Error {
  const msg = err instanceof Error ? err.message : String(err);
  if (
    /invalid_grant|unauthorized|invalid credentials|insufficient authentication scopes|401|403/i.test(
      msg
    )
  ) {
    return new Error(
      "Gmail authorization expired or missing send permission. Open Settings and click Reconnect Gmail Account."
    );
  }
  return err instanceof Error ? err : new Error(msg);
}

export function buildReplyRecipients(
  po: PORequestRecord,
  selfEmail?: string | null,
  overrides?: { to?: string[]; cc?: string[] }
) {
  const selfLower = (selfEmail || "").trim().toLowerCase();

  if (overrides?.to && overrides.to.length > 0) {
    const cleanTo = Array.from(
      new Set(overrides.to.flatMap((e) => parseEmailAddresses(e)))
    );
    const cleanCc = Array.from(
      new Set((overrides.cc || []).flatMap((e) => parseEmailAddresses(e)))
    ).filter((e) => !cleanTo.includes(e));
    return { to: cleanTo, cc: cleanCc };
  }

  const fromList = parseEmailAddresses(po.from_email);
  const to = fromList.filter((e) => e !== selfLower);
  const resolvedTo = to.length ? to : fromList;
  const ccPool = [...(po.to_emails || []), ...(po.cc_emails || [])]
    .flatMap((e) => parseEmailAddresses(e))
    .filter((e) => e && e !== selfLower && !resolvedTo.includes(e));

  const cc = Array.from(new Set(ccPool));
  return {
    to: resolvedTo,
    cc,
  };
}

export interface InlineLogoAttachment {
  filename: string;
  mimeType: string;
  content: Buffer;
  cid: string;
}

export async function loadInlineSignatureLogo(): Promise<InlineLogoAttachment | undefined> {
  try {
    const logoPath = path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "images", "chithila-logo.png");
    const content = await fs.readFile(logoPath);
    if (!content.length) return undefined;
    return {
      filename: "chithila-logo.png",
      mimeType: "image/png",
      content,
      cid: "chithila-logo",
    };
  } catch {
    return undefined;
  }
}

export async function verifyGmailAccess(): Promise<{
  connected: boolean;
  email: string | null;
  error?: string;
}> {
  const auth = await getAuthenticatedGmailClient();
  if (!auth) {
    return { connected: false, email: null };
  }
  try {
    await auth.client.getAccessToken();
    const profile = await auth.gmail.users.getProfile({ userId: "me" });
    return {
      connected: true,
      email: profile.data.emailAddress || auth.accountEmail,
    };
  } catch (err) {
    return {
      connected: false,
      email: auth.accountEmail,
      error: mapGmailSendError(err).message,
    };
  }
}

export async function sendGmailReplyAll(params: {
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
  const auth = await getAuthenticatedGmailClient();
  if (!auth) {
    throw new Error("Gmail account is not connected. Please authorize Gmail in Settings.");
  }

  try {
    await auth.client.getAccessToken();
  } catch (err) {
    throw mapGmailSendError(err);
  }

  const { to, cc } = buildReplyRecipients(params.po, auth.accountEmail, {
    to: params.toOverride,
    cc: params.ccOverride,
  });
  if (!to.length) {
    throw new Error("Recipient (To) email address is missing. Add a To address and try again.");
  }

  const ts = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  const mixedBoundary = `----=_ChithilaMixed_${ts}`;
  const relBoundary = `----=_ChithilaRel_${ts}`;
  const altBoundary = `----=_ChithilaAlt_${ts}`;
  const rfcReplyId = formatRfcMessageId(params.po.rfc_message_id);

  const headers: string[] = [
    `From: "Chithila Transport Services" <${auth.accountEmail}>`,
    `To: ${to.join(", ")}`,
    ...(cc.length ? [`Cc: ${cc.join(", ")}`] : []),
    `Subject: ${encodeMimeHeader(params.subject)}`,
    "MIME-Version: 1.0",
    ...(rfcReplyId
      ? [`In-Reply-To: ${rfcReplyId}`, `References: ${rfcReplyId}`]
      : []),
    `Content-Type: multipart/mixed; boundary="${mixedBoundary}"`,
  ];

  const altParts = [
    `--${altBoundary}`,
    'Content-Type: text/plain; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrapBase64(Buffer.from(params.text, "utf8").toString("base64")),
    "",
    `--${altBoundary}`,
    'Content-Type: text/html; charset="UTF-8"',
    "Content-Transfer-Encoding: base64",
    "",
    wrapBase64(Buffer.from(params.html, "utf8").toString("base64")),
    "",
    `--${altBoundary}--`,
  ];

  const relatedParts = params.inlineLogo
    ? [
        `--${mixedBoundary}`,
        `Content-Type: multipart/related; boundary="${relBoundary}"`,
        "",
        `--${relBoundary}`,
        `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
        "",
        ...altParts,
        "",
        `--${relBoundary}`,
        `Content-Type: ${params.inlineLogo.mimeType}; name="${params.inlineLogo.filename}"`,
        `Content-Disposition: inline; filename="${params.inlineLogo.filename}"`,
        "Content-Transfer-Encoding: base64",
        `Content-ID: <${params.inlineLogo.cid}>`,
        `X-Attachment-Id: ${params.inlineLogo.cid}`,
        "",
        wrapBase64(params.inlineLogo.content.toString("base64")),
        "",
        `--${relBoundary}--`,
      ]
    : [
        `--${mixedBoundary}`,
        `Content-Type: multipart/alternative; boundary="${altBoundary}"`,
        "",
        ...altParts,
      ];

  const attachmentParts =
    params.zipFilename && params.zipBuffer
      ? [
          "",
          `--${mixedBoundary}`,
          `Content-Type: application/zip; name="${params.zipFilename.replace(/["\r\n]/g, "_")}"`,
          `Content-Disposition: attachment; filename="${params.zipFilename.replace(/["\r\n]/g, "_")}"`,
          "Content-Transfer-Encoding: base64",
          "",
          wrapBase64(params.zipBuffer.toString("base64")),
        ]
      : [];

  const mimeBody = [
    ...headers,
    "",
    ...relatedParts,
    ...attachmentParts,
    "",
    `--${mixedBoundary}--`,
  ].join("\r\n");

  const mimeBuffer = Buffer.from(mimeBody, "utf8");
  const useMediaUpload = mimeBuffer.length >= 2_500_000;

  async function dispatch(threadId?: string) {
    if (useMediaUpload) {
      return auth!.gmail.users.messages.send({
        userId: "me",
        requestBody: threadId ? { threadId } : {},
        media: {
          mimeType: "message/rfc822",
          body: Readable.from(mimeBuffer),
        },
      });
    }
    return auth!.gmail.users.messages.send({
      userId: "me",
      requestBody: {
        raw: mimeBuffer.toString("base64url"),
        ...(threadId ? { threadId } : {}),
      },
    });
  }

  try {
    let sent;
    try {
      sent = await dispatch(params.po.gmail_thread_id || undefined);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (params.po.gmail_thread_id && /Requested entity was not found|404|threadId/i.test(msg)) {
        // Thread belonged to a prior mailbox or was deleted; keep In-Reply-To headers and send cleanly
        sent = await dispatch(undefined);
      } else {
        throw err;
      }
    }

    return {
      messageId: sent.data.id || `gmail-${Date.now()}`,
      to,
      cc,
    };
  } catch (err) {
    throw mapGmailSendError(err);
  }
}
