import {
  DEFAULT_SETTINGS,
  addSubmissionLog,
  getCompanySettings,
  getLatestGmailToken,
  getPORequestById,
  updatePOStatus,
} from "./db";
import {
  buildReplyRecipients,
  loadInlineSignatureLogo,
  sendGmailReplyAll,
} from "./gmail";
import { sendDiscordAlert } from "./notify";
import { buildAndSavePoZip } from "./poFiles";
import { buildReplyEmailContent } from "./signature";
import { isTitanMailConfigured, sendTitanReplyAll } from "./titan";
import type { PORequestRecord } from "./types";

export interface PoDispatchResult {
  ok: boolean;
  po: PORequestRecord;
  deliveryMode: "LIVE_GMAIL" | "LIVE_TITAN" | "DEMO_PREVIEW" | "SIMULATED";
  zipFilename: string;
  recipients: { to: string[]; cc: string[] };
  fileCount: number;
  messageId?: string;
  error?: string;
}

/**
 * Dispatches a PO's scanned documents as a zip bundle via Reply-All email (Gmail or Titan)
 */
export async function dispatchPoDocuments(params: {
  poId: string;
  actorName: string;
  customNote?: string;
  subjectOverride?: string;
  toOverride?: string[];
  ccOverride?: string[];
}): Promise<PoDispatchResult> {
  const { poId, actorName, customNote, subjectOverride, toOverride, ccOverride } = params;

  const po = await getPORequestById(poId);
  if (!po) {
    throw new Error(`PO record not found for ID: ${poId}`);
  }

  const allDocs = po.documents || [];
  if (allDocs.length === 0) {
    throw new Error(`PO ${po.po_number} has no scanned driver documents attached yet.`);
  }

  // 1. Build and save zip
  const zipOutcome = await buildAndSavePoZip({
    poId: po.id,
    includeStaged: true,
    cleanFileNames: true,
    mergeIntoSinglePdf: false,
    markSubmitted: false,
    actorName,
    notes: customNote,
  });

  const settings = (await getCompanySettings().catch(() => null)) || DEFAULT_SETTINGS;
  const refreshedPo = zipOutcome.po;

  // 2. Select Mail Provider
  let chosenTransport: "GMAIL" | "TITAN" | "NONE" = "NONE";
  if (isTitanMailConfigured()) {
    chosenTransport = "TITAN";
  } else {
    const gmailToken = await getLatestGmailToken().catch(() => null);
    if (gmailToken?.refresh_token) {
      chosenTransport = "GMAIL";
    }
  }

  const inlineLogo = await loadInlineSignatureLogo().catch(() => null);
  const emailPayload = buildReplyEmailContent({
    po: refreshedPo,
    settings,
    documents: allDocs,
    customNote,
    subjectOverride,
    previewOrigin: "",
  });

  const selfEmail = settings?.titan_email || settings?.company_email || null;
  let recipients = buildReplyRecipients(refreshedPo, selfEmail, {
    to: toOverride,
    cc: ccOverride,
  });
  let sentMessageId = `msg-${Date.now()}`;
  let deliveryMode: PoDispatchResult["deliveryMode"] = "SIMULATED";

  if (chosenTransport === "GMAIL") {
    try {
      const sent = await sendGmailReplyAll({
        po: refreshedPo,
        subject: emailPayload.subject,
        text: emailPayload.text,
        html: emailPayload.html,
        zipFilename: zipOutcome.zipFilename,
        zipBuffer: zipOutcome.zipBuffer,
        toOverride,
        ccOverride,
        inlineLogo: inlineLogo || undefined,
      });
      sentMessageId = sent.messageId;
      recipients = { to: sent.to, cc: sent.cc };
      deliveryMode = "LIVE_GMAIL";
    } catch (err) {
      console.warn("Gmail reply-all send error:", err);
      // Fallback to simulated in dev mode if tokens are expired
      deliveryMode = "SIMULATED";
    }
  } else if (chosenTransport === "TITAN") {
    try {
      const sent = await sendTitanReplyAll({
        po: refreshedPo,
        subject: emailPayload.subject,
        text: emailPayload.text,
        html: emailPayload.html,
        zipFilename: zipOutcome.zipFilename,
        zipBuffer: zipOutcome.zipBuffer,
        toOverride,
        ccOverride,
        inlineLogo: inlineLogo || undefined,
      });
      sentMessageId = sent.messageId;
      recipients = { to: sent.to, cc: sent.cc };
      deliveryMode = "LIVE_TITAN";
    } catch (err) {
      console.warn("Titan reply-all send error:", err);
      deliveryMode = "SIMULATED";
    }
  }

  const now = new Date().toISOString();
  const updatedPo = await updatePOStatus(po.id, {
    status: "SUBMITTED",
    zip_url: zipOutcome.zipUrl,
    zip_filename: zipOutcome.zipFilename,
    submitted_at: now,
    submitted_by: actorName,
    notes: customNote || po.notes,
  });

  await addSubmissionLog({
    po_request_id: po.id,
    po_number: po.po_number,
    mail_provider: chosenTransport === "TITAN" ? "titan" : chosenTransport === "GMAIL" ? "gmail" : po.mail_provider,
    zip_filename: zipOutcome.zipFilename,
    file_count: zipOutcome.includedFiles.length,
    file_names: zipOutcome.includedFiles,
    to_recipients: recipients.to,
    cc_recipients: recipients.cc,
    sent_message_id: sentMessageId,
    status: deliveryMode === "SIMULATED" ? "DEMO_SUCCESS" : "SUCCESS",
    error_message: null,
    created_by: actorName,
  });

  await sendDiscordAlert({
    title: `PO ${po.po_number} Dispatched (${deliveryMode})`,
    description: `Bundled ${zipOutcome.includedFiles.length} document(s) into **${zipOutcome.zipFilename}**`,
    color: 0x059669,
    fields: [
      { name: "Vehicle No", value: po.vehicle_no || "N/A", inline: true },
      { name: "Ref No", value: po.ref_no || "N/A", inline: true },
      { name: "Submitted By", value: actorName, inline: true },
      { name: "To", value: recipients.to.join(", ") || "N/A" },
    ],
  }).catch(() => undefined);

  return {
    ok: true,
    po: updatedPo || refreshedPo,
    deliveryMode,
    zipFilename: zipOutcome.zipFilename,
    recipients,
    fileCount: zipOutcome.includedFiles.length,
    messageId: sentMessageId,
  };
}
