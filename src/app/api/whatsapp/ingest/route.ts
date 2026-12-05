import { NextResponse } from "next/server";
import { analyzeMessageWithAI } from "@/lib/ai";
import { getSessionUser } from "@/lib/auth";
import {
  addPODocument,
  addWhatsAppLog,
  getCompanySettings,
  getPORequestByNumber,
  listPORequests,
} from "@/lib/db";
import { extractPoFromDocument } from "@/lib/invoiceExtractor";
import { saveStoredFile } from "@/lib/storage";

/**
 * Ingest endpoint for:
 *  1. Self-hosted Baileys / WhatsApp Web bridge on Dokploy (authenticated via x-bridge-secret)
 *  2. Admin manual "Forward Dad's WhatsApp" simulator in Dashboard (authenticated via Admin cookie)
 */
export async function POST(request: Request) {
  const bridgeSecret = process.env.WHATSAPP_BRIDGE_SECRET?.trim();
  const providedSecret = request.headers.get("x-bridge-secret")?.trim();
  const user = await getSessionUser();

  const authorizedBySecret = Boolean(bridgeSecret && providedSecret && bridgeSecret === providedSecret);
  const authorizedByAdmin = Boolean(user && user.role === "ADMIN");

  if (!authorizedBySecret && !authorizedByAdmin) {
    return NextResponse.json({ error: "Unauthorized WhatsApp ingest call" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const senderPhone = String(formData.get("senderPhone") || "WhatsApp");
    const senderName = String(formData.get("senderName") || "Thatha / WhatsApp");
    const messageText = String(formData.get("messageText") || "").trim();
    const explicitPoNumber = String(formData.get("poNumber") || "").trim();
    const files = formData
      .getAll("files")
      .filter((f): f is File => f instanceof File && f.size > 0);

    const [openPOs, settings] = await Promise.all([
      listPORequests({ status: "OPEN" }),
      getCompanySettings(),
    ]);

    const aiResult = await analyzeMessageWithAI({
      text: explicitPoNumber ? `PO ${explicitPoNumber} ${messageText}` : messageText,
      fileNames: files.map((f) => f.name),
      openPOs,
      model: settings.openrouter_model,
      aiEnabled: settings.ai_enabled,
    });

    let targetPoNumber = explicitPoNumber || aiResult.matchedPoNumber;
    const fileBuffers: Array<{ file: File; buffer: Buffer }> = [];
    for (const file of files) {
      fileBuffers.push({ file, buffer: Buffer.from(await file.arrayBuffer()) });
    }

    if (!targetPoNumber && fileBuffers.length > 0) {
      for (const item of fileBuffers) {
        const extracted = await extractPoFromDocument({
          fileName: item.file.name,
          mimeType: item.file.type || "application/octet-stream",
          buffer: item.buffer,
          openPOs,
          model: settings.openrouter_model,
          aiEnabled: settings.ai_enabled,
        });
        if (extracted.poNumber) {
          targetPoNumber = extracted.poNumber;
          if (extracted.detectedDocType && aiResult.detectedDocType === "OTHER") {
            aiResult.detectedDocType = extracted.detectedDocType;
          }
          break;
        }
      }
    }

    const matchedPo = targetPoNumber ? await getPORequestByNumber(targetPoNumber) : null;

    let attachedCount = 0;
    if (matchedPo && fileBuffers.length > 0) {
      for (const { file, buffer } of fileBuffers) {
        const stored = await saveStoredFile({
          folder: "uploads",
          poNumber: matchedPo.po_number,
          fileName: file.name,
          buffer,
          contentType: file.type || "application/octet-stream",
        });

        await addPODocument({
          po_request_id: matchedPo.id,
          doc_type: aiResult.detectedDocType,
          file_name: file.name,
          mime_type: file.type || "application/octet-stream",
          file_size: file.size,
          storage_path: stored.storagePath,
          file_url: stored.fileUrl,
          source: "WHATSAPP",
          uploaded_by_name: senderName,
          notes: messageText,
        });
        attachedCount += 1;
      }
    }

    const log = await addWhatsAppLog({
      sender_phone: senderPhone,
      sender_name: senderName,
      message_text: messageText || `(Sent ${files.length} file(s))`,
      media_count: files.length,
      matched_po_id: matchedPo?.id || null,
      matched_po_number: matchedPo?.po_number || null,
      ai_confidence: aiResult.confidence,
      ai_summary: aiResult.reason,
      status: matchedPo ? "MATCHED" : "UNMATCHED",
    });

    return NextResponse.json({
      ok: true,
      matchedPo,
      attachedCount,
      aiResult,
      log,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "WhatsApp ingest failed" },
      { status: 500 }
    );
  }
}
