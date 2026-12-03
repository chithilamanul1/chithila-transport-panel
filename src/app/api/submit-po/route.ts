import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  addPODocument,
  addSubmissionLog,
  getCompanySettings,
  getLatestGmailToken,
  getPORequestById,
  updatePOStatus,
} from "@/lib/db";
import { buildReplyRecipients, sendGmailReplyAll } from "@/lib/gmail";
import { sendDiscordAlert } from "@/lib/notify";
import { imagesToPdfBuffer, isImageFile } from "@/lib/pdf";
import { buildReplyEmailContent } from "@/lib/signature";
import { readStoredFile, saveStoredFile } from "@/lib/storage";
import { isTitanMailConfigured, sendTitanReplyAll } from "@/lib/titan";
import { DOC_TYPES, type DocType } from "@/lib/types";
import { createPOZip, type ZipInputFile } from "@/lib/zipper";

const MAX_FILE_BYTES = 25 * 1024 * 1024;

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
    const docTypeRaw = String(formData.get("docType") || "OTHER");
    const docType: DocType = DOC_TYPES.some((d) => d.value === docTypeRaw)
      ? (docTypeRaw as DocType)
      : "OTHER";
    const includeStaged = formData.get("includeStaged") !== "false";
    const convertImagesToPdf = formData.get("convertToPdf") !== "false";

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

    for (const file of uploadedFiles) {
      if (file.size > MAX_FILE_BYTES) {
        return NextResponse.json(
          { error: `File "${file.name}" exceeds 25MB limit.` },
          { status: 400 }
        );
      }
    }

    // Persist any newly dropped files onto po_documents (auto-converting scanned photos to PDF if enabled)
    const newZipInputs: ZipInputFile[] = [];
    const scannedImages: Array<{ buffer: Buffer; mimeType: string; fileName: string }> = [];

    for (const file of uploadedFiles) {
      const buffer = Buffer.from(await file.arrayBuffer());
      const mime = file.type || "application/octet-stream";

      if (convertImagesToPdf && isImageFile(mime, file.name)) {
        scannedImages.push({ buffer, mimeType: mime, fileName: file.name });
        continue;
      }

      const stored = await saveStoredFile({
        folder: "uploads",
        poNumber: po.po_number,
        fileName: file.name,
        buffer,
        contentType: mime,
      });

      await addPODocument({
        po_request_id: po.id,
        doc_type: docType,
        file_name: file.name,
        mime_type: mime,
        file_size: file.size,
        storage_path: stored.storagePath,
        file_url: stored.fileUrl,
        source: "ADMIN_PORTAL",
        uploaded_by_id: user.id === "env-admin" ? null : user.id,
        uploaded_by_name: user.full_name,
        notes: customNote,
      });

      newZipInputs.push({ name: file.name, buffer });
    }

    if (scannedImages.length > 0) {
      const pdfBuffer = await imagesToPdfBuffer(scannedImages);
      const pdfName = `Scan_PO_${po.po_number}_${docType}.pdf`;
      const stored = await saveStoredFile({
        folder: "uploads",
        poNumber: po.po_number,
        fileName: pdfName,
        buffer: pdfBuffer,
        contentType: "application/pdf",
      });
      await addPODocument({
        po_request_id: po.id,
        doc_type: docType,
        file_name: pdfName,
        mime_type: "application/pdf",
        file_size: pdfBuffer.length,
        storage_path: stored.storagePath,
        file_url: stored.fileUrl,
        source: "ADMIN_PORTAL",
        uploaded_by_id: user.id === "env-admin" ? null : user.id,
        uploaded_by_name: user.full_name,
        notes: customNote,
      });
      newZipInputs.push({ name: pdfName, buffer: pdfBuffer });
    }

    // Collect staged documents from drivers / WhatsApp / previous admin uploads
    const refreshedPo = (await getPORequestById(po.id))!;
    const allDocs = refreshedPo.documents || [];
    const zipInputs: ZipInputFile[] = [];

    if (includeStaged && allDocs.length > 0) {
      for (const doc of allDocs) {
        try {
          const buf = await readStoredFile(doc.storage_path);
          zipInputs.push({ name: doc.file_name, buffer: buf });
        } catch (err) {
          console.warn(`Could not read staged file ${doc.storage_path}:`, err);
        }
      }
    } else {
      zipInputs.push(...newZipInputs);
    }

    if (zipInputs.length === 0) {
      return NextResponse.json(
        { error: "Please attach or stage at least one document before submitting." },
        { status: 400 }
      );
    }

    // 1. Create strictly named `Po <PO_NUMBER>.zip` in memory
    const zipResult = await createPOZip(po.po_number, zipInputs);

    // 2. Save backup copy of ZIP to Supabase Storage / local disk
    const storedZip = await saveStoredFile({
      folder: "zips",
      poNumber: po.po_number,
      fileName: zipResult.filename,
      buffer: zipResult.buffer,
      contentType: "application/zip",
    });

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
        zipFilename: zipResult.filename,
        zipBuffer: zipResult.buffer,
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
        zipFilename: zipResult.filename,
        zipBuffer: zipResult.buffer,
      });
      sentMessageId = sent.messageId;
      recipients = { to: sent.to, cc: sent.cc };
      deliveryMode = "LIVE_TITAN";
    } else if (!isDemoMode && po.mail_provider !== "demo") {
      // Fallback: if Gmail is connected even on a non-demo PO, try Gmail
      if (gmailToken) {
        const sent = await sendGmailReplyAll({
          po: refreshedPo,
          subject: emailPayload.subject,
          text: emailPayload.text,
          html: emailPayload.html,
          zipFilename: zipResult.filename,
          zipBuffer: zipResult.buffer,
        });
        sentMessageId = sent.messageId;
        recipients = { to: sent.to, cc: sent.cc };
        deliveryMode = "LIVE_GMAIL";
      } else {
        throw new Error(
          "No live email provider connected. Enable DEMO_MODE=true for testing or connect Gmail/Titan in Settings."
        );
      }
    }

    const now = new Date().toISOString();
    const updatedPo = await updatePOStatus(po.id, {
      status: "SUBMITTED",
      zip_url: storedZip.fileUrl,
      zip_filename: zipResult.filename,
      submitted_at: now,
      submitted_by: user.full_name,
      notes: customNote || po.notes,
    });

    await addSubmissionLog({
      po_request_id: po.id,
      po_number: po.po_number,
      mail_provider: po.mail_provider,
      zip_filename: zipResult.filename,
      file_count: zipResult.includedFiles.length,
      file_names: zipResult.includedFiles,
      to_recipients: recipients.to,
      cc_recipients: recipients.cc,
      sent_message_id: sentMessageId,
      status: deliveryMode === "DEMO_PREVIEW" ? "DEMO_SUCCESS" : "SUCCESS",
      error_message: null,
      created_by: user.full_name,
    });

    await sendDiscordAlert({
      title: `PO ${po.po_number} Dispatched (${deliveryMode})`,
      description: `Bundled ${zipResult.includedFiles.length} document(s) into **${zipResult.filename}**`,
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
      zipFilename: zipResult.filename,
      zipUrl: storedZip.fileUrl,
      zipSizeBytes: zipResult.buffer.length,
      includedFiles: zipResult.includedFiles,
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
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
