import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  addSubmissionLog,
  getCompanySettings,
  getLatestGmailToken,
  getPORequestById,
  updatePOStatus,
} from "@/lib/db";
import { buildReplyRecipients, sendGmailReplyAll } from "@/lib/gmail";
import { sendDiscordAlert } from "@/lib/notify";
import {
  buildAndSavePoZip,
  normalizeDocType,
  persistPoUploadedFiles,
} from "@/lib/poFiles";
import { buildReplyEmailContent } from "@/lib/signature";
import { isTitanMailConfigured, sendTitanReplyAll } from "@/lib/titan";
import type { DocType } from "@/lib/types";

function parseJsonArray<T>(raw: FormDataEntryValue | null): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Only Admin / Dispatch accounts can submit final Reply-All emails to Hayleys." },
      { status: 403 }
    );
  }

  try {
    const formData = await request.formData();
    const poId = String(formData.get("poId") || "").trim();
    const customNote = String(formData.get("notes") || "").trim();
    const docType = normalizeDocType(formData.get("docType"), "OTHER");
    const customLabel = String(formData.get("customLabel") || "").trim() || null;
    const fileDocTypes = parseJsonArray<DocType>(formData.get("fileDocTypes"));
    const fileCustomLabels = parseJsonArray<string | null>(formData.get("fileCustomLabels"));
    const includeStaged = formData.get("includeStaged") !== "false";
    const convertImagesToPdf = formData.get("convertToPdf") !== "false";
    const cleanFileNames = formData.get("cleanFileNames") !== "false";
    const mergeIntoSinglePdf = formData.get("mergeIntoSinglePdf") === "true";

    if (!poId) {
      return NextResponse.json({ error: "poId is required" }, { status: 400 });
    }

    const po = await getPORequestById(poId);
    if (!po) {
      return NextResponse.json({ error: "PO record not found" }, { status: 404 });
    }

    const uploadedFiles = formData
      .getAll("files")
      .filter((f): f is File => f instanceof File && f.size > 0);

    let newZipInputs: Array<{ name: string; buffer: Buffer }> = [];
    if (uploadedFiles.length > 0) {
      const persisted = await persistPoUploadedFiles({
        po,
        files: uploadedFiles,
        defaultDocType: docType,
        customLabel,
        fileDocTypes,
        fileCustomLabels,
        notes: customNote,
        convertToPdf: convertImagesToPdf,
        source: "ADMIN_PORTAL",
        uploadedById: user.id === "env-admin" ? null : user.id,
        uploadedByName: user.full_name,
      });
      newZipInputs = persisted.zipInputs;
    }

    // 1 & 2. Create `Po <PO_NUMBER>.zip` and save to storage
    const zipOutcome = await buildAndSavePoZip({
      poId: po.id,
      includeStaged,
      fallbackZipInputs: newZipInputs,
      cleanFileNames,
      mergeIntoSinglePdf,
      markSubmitted: false,
      actorName: user.full_name,
      notes: customNote,
    });

    const refreshedPo = zipOutcome.po;
    const allDocs = refreshedPo.documents || [];

    const isDemoMode = process.env.DEMO_MODE === "true";
    const gmailToken = await getLatestGmailToken();
    const canSendLiveGmail = po.mail_provider === "gmail" && Boolean(gmailToken) && !isDemoMode;
    const canSendLiveTitan = po.mail_provider === "titan" && isTitanMailConfigured() && !isDemoMode;

    // 3. Build rich HTML + plain-text Reply-All email with company signature
    const settings = await getCompanySettings();
    const emailPayload = buildReplyEmailContent({
      po: refreshedPo,
      settings,
      documents: allDocs,
      customNote,
      previewOrigin: !canSendLiveGmail && !canSendLiveTitan ? "" : undefined,
    });

    let sentMessageId = `demo-msg-${Date.now()}`;
    let recipients = buildReplyRecipients(po, gmailToken?.email || settings.company_email);
    let deliveryMode: "LIVE_GMAIL" | "LIVE_TITAN" | "DEMO_PREVIEW" = "DEMO_PREVIEW";

    if (canSendLiveGmail) {
      const sent = await sendGmailReplyAll({
        po: refreshedPo,
        subject: emailPayload.subject,
        text: emailPayload.text,
        html: emailPayload.html,
        zipFilename: zipOutcome.zipFilename,
        zipBuffer: zipOutcome.zipBuffer,
      });
      sentMessageId = sent.messageId;
      recipients = { to: sent.to, cc: sent.cc };
      deliveryMode = "LIVE_GMAIL";
    } else if (canSendLiveTitan) {
      const sent = await sendTitanReplyAll({
        po: refreshedPo,
        subject: emailPayload.subject,
        text: emailPayload.text,
        html: emailPayload.html,
        zipFilename: zipOutcome.zipFilename,
        zipBuffer: zipOutcome.zipBuffer,
      });
      sentMessageId = sent.messageId;
      recipients = { to: sent.to, cc: sent.cc };
      deliveryMode = "LIVE_TITAN";
    } else if (!isDemoMode && po.mail_provider !== "demo") {
      if (gmailToken) {
        const sent = await sendGmailReplyAll({
          po: refreshedPo,
          subject: emailPayload.subject,
          text: emailPayload.text,
          html: emailPayload.html,
          zipFilename: zipOutcome.zipFilename,
          zipBuffer: zipOutcome.zipBuffer,
        });
        sentMessageId = sent.messageId;
        recipients = { to: sent.to, cc: sent.cc };
        deliveryMode = "LIVE_GMAIL";
      } else {
        throw new Error(
          "No live email provider connected. Use Create ZIP Only for manual sending, or connect Gmail/Titan in Settings."
        );
      }
    }

    const now = new Date().toISOString();
    const updatedPo = await updatePOStatus(po.id, {
      status: "SUBMITTED",
      zip_url: zipOutcome.zipUrl,
      zip_filename: zipOutcome.zipFilename,
      submitted_at: now,
      submitted_by: user.full_name,
      notes: customNote || po.notes,
    });

    await addSubmissionLog({
      po_request_id: po.id,
      po_number: po.po_number,
      mail_provider: po.mail_provider,
      zip_filename: zipOutcome.zipFilename,
      file_count: zipOutcome.includedFiles.length,
      file_names: zipOutcome.includedFiles,
      to_recipients: recipients.to,
      cc_recipients: recipients.cc,
      sent_message_id: sentMessageId,
      status: deliveryMode === "DEMO_PREVIEW" ? "DEMO_SUCCESS" : "SUCCESS",
      error_message: null,
      created_by: user.full_name,
    });

    await sendDiscordAlert({
      title: `PO ${po.po_number} Dispatched (${deliveryMode})`,
      description: `Bundled ${zipOutcome.includedFiles.length} document(s) into **${zipOutcome.zipFilename}**`,
      color: 0x059669,
      fields: [
        { name: "Vehicle No", value: po.vehicle_no || "N/A", inline: true },
        { name: "Ref No", value: po.ref_no || "N/A", inline: true },
        { name: "Submitted By", value: user.full_name, inline: true },
        { name: "To", value: recipients.to.join(", ") || "N/A" },
      ],
    });

    return NextResponse.json({
      ok: true,
      deliveryMode,
      zipFilename: zipOutcome.zipFilename,
      zipUrl: zipOutcome.zipUrl,
      zipSizeBytes: zipOutcome.zipSizeBytes,
      includedFiles: zipOutcome.includedFiles,
      emailPreview: {
        subject: emailPayload.subject,
        to: recipients.to,
        cc: recipients.cc,
        threadId: po.gmail_thread_id,
        inReplyTo: po.rfc_message_id,
        text: emailPayload.text,
        html: emailPayload.html,
      },
      po: updatedPo,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to submit PO";
    const status =
      message.includes("Please attach") ||
      message.includes("Unsupported file type") ||
      message.includes("exceeds the 25MB")
        ? 400
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
