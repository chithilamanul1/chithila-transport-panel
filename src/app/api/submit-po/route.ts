import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  addSubmissionLog,
  getCompanySettings,
  getLatestGmailToken,
  getPORequestById,
  updatePOStatus,
} from "@/lib/db";
import {
  buildReplyRecipients,
  loadInlineSignatureLogo,
  sendGmailReplyAll,
} from "@/lib/gmail";
import { sendDiscordAlert } from "@/lib/notify";
import { parseEmailAddresses } from "@/lib/parser";
import {
  buildAndSavePoZip,
  normalizeDocType,
  persistPoUploadedFiles,
} from "@/lib/poFiles";
import { buildReplyEmailContent } from "@/lib/signature";
import { isTitanMailConfigured, sendTitanReplyAll } from "@/lib/titan";
import type { DocType } from "@/lib/types";

const MAX_EMAIL_ZIP_BYTES = 18 * 1024 * 1024;

function parseJsonArray<T>(raw: FormDataEntryValue | null): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function parseRecipientField(raw: FormDataEntryValue | null): string[] | undefined {
  if (raw === null || raw === undefined) return undefined;
  const str = String(raw).trim();
  if (!str) return undefined;
  if (str.startsWith("[")) {
    try {
      const arr = JSON.parse(str);
      if (Array.isArray(arr)) {
        const parsed = arr.flatMap((v) => parseEmailAddresses(String(v)));
        return parsed.length ? parsed : undefined;
      }
    } catch {
      // Fall through to string extraction
    }
  }
  const emails = parseEmailAddresses(str);
  return emails.length ? emails : undefined;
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
    const deliveryProviderRaw = String(formData.get("deliveryProvider") || "auto").toLowerCase();
    const deliveryProvider: "auto" | "gmail" | "titan" =
      deliveryProviderRaw === "gmail" || deliveryProviderRaw === "titan"
        ? deliveryProviderRaw
        : "auto";
    const toOverride = parseRecipientField(formData.get("toEmails"));
    const ccOverride = parseRecipientField(formData.get("ccEmails"));
    const subjectOverride = String(formData.get("subject") || "").trim() || undefined;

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

    // 1 & 2. Create `Po <PO_NUMBER>.zip` and persist to GridFS / DB / disk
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
    const titanReady = isTitanMailConfigured();
    const settings = await getCompanySettings();
    const inlineLogo = isDemoMode ? undefined : await loadInlineSignatureLogo();

    // Decide transport provider
    let chosenTransport: "GMAIL" | "TITAN" | "DEMO" = "DEMO";
    if (!isDemoMode) {
      if (deliveryProvider === "gmail") {
        if (!gmailToken) {
          throw new Error("Gmail is not connected yet. Open Settings and connect your Gmail account first.");
        }
        chosenTransport = "GMAIL";
      } else if (deliveryProvider === "titan") {
        if (!titanReady) {
          throw new Error("Titan Mail is not configured on this server.");
        }
        chosenTransport = "TITAN";
      } else if (po.mail_provider === "titan" && titanReady) {
        chosenTransport = "TITAN";
      } else if (po.mail_provider === "gmail" && gmailToken) {
        chosenTransport = "GMAIL";
      } else if (gmailToken) {
        chosenTransport = "GMAIL";
      } else if (titanReady) {
        chosenTransport = "TITAN";
      } else {
        throw new Error(
          "No live email provider is connected. Connect Gmail in Settings (or enable Titan Mail), or download the ZIP directly."
        );
      }
    }

    const emailPayload = buildReplyEmailContent({
      po: refreshedPo,
      settings,
      documents: allDocs,
      customNote,
      subjectOverride,
      logoCid: chosenTransport === "DEMO" ? undefined : inlineLogo?.cid,
      previewOrigin: chosenTransport === "DEMO" ? "" : undefined,
    });

    const selfEmail =
      chosenTransport === "TITAN"
        ? process.env.TITAN_EMAIL || settings.titan_email
        : gmailToken?.email || settings.company_email;

    let recipients = buildReplyRecipients(refreshedPo, selfEmail, {
      to: toOverride,
      cc: ccOverride,
    });

    if (chosenTransport !== "DEMO" && zipOutcome.zipSizeBytes > MAX_EMAIL_ZIP_BYTES) {
      const mb = (zipOutcome.zipSizeBytes / (1024 * 1024)).toFixed(1);
      const errMsg = `ZIP file (${mb} MB) exceeds the 18 MB safe email attachment limit. Download "${zipOutcome.zipFilename}" from the PO card or enable "Combine All into 1 PDF" / smaller scans.`;
      await addSubmissionLog({
        po_request_id: po.id,
        po_number: po.po_number,
        mail_provider: chosenTransport === "TITAN" ? "titan" : "gmail",
        zip_filename: zipOutcome.zipFilename,
        file_count: zipOutcome.includedFiles.length,
        file_names: zipOutcome.includedFiles,
        to_recipients: recipients.to,
        cc_recipients: recipients.cc,
        sent_message_id: null,
        status: "FAILED",
        error_message: errMsg,
        created_by: user.full_name,
      }).catch(() => undefined);

      return NextResponse.json(
        {
          error: errMsg,
          zipFilename: zipOutcome.zipFilename,
          zipUrl: zipOutcome.zipUrl,
        },
        { status: 400 }
      );
    }

    let sentMessageId = `demo-msg-${Date.now()}`;
    let deliveryMode: "LIVE_GMAIL" | "LIVE_TITAN" | "DEMO_PREVIEW" = "DEMO_PREVIEW";

    try {
      if (chosenTransport === "GMAIL") {
        const sent = await sendGmailReplyAll({
          po: refreshedPo,
          subject: emailPayload.subject,
          text: emailPayload.text,
          html: emailPayload.html,
          zipFilename: zipOutcome.zipFilename,
          zipBuffer: zipOutcome.zipBuffer,
          toOverride,
          ccOverride,
          inlineLogo,
        });
        sentMessageId = sent.messageId;
        recipients = { to: sent.to, cc: sent.cc };
        deliveryMode = "LIVE_GMAIL";
      } else if (chosenTransport === "TITAN") {
        const sent = await sendTitanReplyAll({
          po: refreshedPo,
          subject: emailPayload.subject,
          text: emailPayload.text,
          html: emailPayload.html,
          zipFilename: zipOutcome.zipFilename,
          zipBuffer: zipOutcome.zipBuffer,
          toOverride,
          ccOverride,
          inlineLogo,
        });
        sentMessageId = sent.messageId;
        recipients = { to: sent.to, cc: sent.cc };
        deliveryMode = "LIVE_TITAN";
      }
    } catch (sendErr) {
      const sendMessage = sendErr instanceof Error ? sendErr.message : "Email sending failed";
      await addSubmissionLog({
        po_request_id: po.id,
        po_number: po.po_number,
        mail_provider: chosenTransport === "TITAN" ? "titan" : "gmail",
        zip_filename: zipOutcome.zipFilename,
        file_count: zipOutcome.includedFiles.length,
        file_names: zipOutcome.includedFiles,
        to_recipients: recipients.to,
        cc_recipients: recipients.cc,
        sent_message_id: null,
        status: "FAILED",
        error_message: sendMessage,
        created_by: user.full_name,
      }).catch(() => undefined);

      return NextResponse.json(
        {
          error: `${sendMessage} (Your ZIP "${zipOutcome.zipFilename}" was saved safely.)`,
          zipFilename: zipOutcome.zipFilename,
          zipUrl: zipOutcome.zipUrl,
        },
        { status: /missing|expired|not connected|permission/i.test(sendMessage) ? 400 : 502 }
      );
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
      mail_provider: chosenTransport === "TITAN" ? "titan" : chosenTransport === "GMAIL" ? "gmail" : po.mail_provider,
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

    const previewPayload = buildReplyEmailContent({
      po: refreshedPo,
      settings,
      documents: allDocs,
      customNote,
      subjectOverride,
      previewOrigin: "",
    });

    return NextResponse.json({
      ok: true,
      deliveryMode,
      zipFilename: zipOutcome.zipFilename,
      zipUrl: zipOutcome.zipUrl,
      zipSizeBytes: zipOutcome.zipSizeBytes,
      includedFiles: zipOutcome.includedFiles,
      emailPreview: {
        subject: previewPayload.subject,
        to: recipients.to,
        cc: recipients.cc,
        threadId: po.gmail_thread_id,
        inReplyTo: po.rfc_message_id,
        text: previewPayload.text,
        html: previewPayload.html,
      },
      po: updatedPo,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to submit PO";
    const status =
      message.includes("Please attach") ||
      message.includes("Unsupported file type") ||
      message.includes("exceeds the 25MB") ||
      message.includes("not connected") ||
      message.includes("Recipient")
        ? 400
        : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
