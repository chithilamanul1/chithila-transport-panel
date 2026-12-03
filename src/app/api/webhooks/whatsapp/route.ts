import { NextResponse } from "next/server";
import { analyzeMessageWithAI } from "@/lib/ai";
import {
  addPODocument,
  addWhatsAppLog,
  getCompanySettings,
  getPORequestByNumber,
  listPORequests,
} from "@/lib/db";
import { saveStoredFile } from "@/lib/storage";

/**
 * Meta WhatsApp Cloud API webhook verification (GET)
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token");
  const challenge = url.searchParams.get("hub.challenge");

  const expected = process.env.WHATSAPP_VERIFY_TOKEN || "chithila_wa_verify_2026";
  if (mode === "subscribe" && token === expected && challenge) {
    return new Response(challenge, { status: 200 });
  }
  return NextResponse.json({ error: "Verification failed" }, { status: 403 });
}

async function downloadMetaMedia(mediaId: string): Promise<{
  buffer: Buffer;
  mimeType: string;
  fileName: string;
} | null> {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  if (!token) return null;

  const metaRes = await fetch(`https://graph.facebook.com/v20.0/${mediaId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!metaRes.ok) return null;
  const metaJson = (await metaRes.json()) as { url?: string; mime_type?: string };
  if (!metaJson.url) return null;

  const fileRes = await fetch(metaJson.url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!fileRes.ok) return null;

  const buffer = Buffer.from(await fileRes.arrayBuffer());
  const mimeType = metaJson.mime_type || "application/octet-stream";
  const ext = mimeType.includes("pdf")
    ? "pdf"
    : mimeType.includes("png")
      ? "png"
      : "jpg";

  return {
    buffer,
    mimeType,
    fileName: `WhatsApp-${mediaId.slice(-8)}.${ext}`,
  };
}

/**
 * Meta WhatsApp Cloud API inbound messages webhook (POST)
 */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      entry?: Array<{
        changes?: Array<{
          value?: {
            contacts?: Array<{ profile?: { name?: string }; wa_id?: string }>;
            messages?: Array<{
              from?: string;
              type?: string;
              text?: { body?: string };
              document?: { id?: string; filename?: string; caption?: string };
              image?: { id?: string; caption?: string };
            }>;
          };
        }>;
      }>;
    };

    const [openPOs, settings] = await Promise.all([
      listPORequests({ status: "OPEN" }),
      getCompanySettings(),
    ]);

    let processed = 0;

    for (const entry of body.entry || []) {
      for (const change of entry.changes || []) {
        const val = change.value;
        const contactName = val?.contacts?.[0]?.profile?.name || null;

        for (const msg of val?.messages || []) {
          processed += 1;
          const senderPhone = msg.from || "unknown";
          const captionOrText =
            msg.text?.body || msg.document?.caption || msg.image?.caption || "";
          const fileNameHint = msg.document?.filename ? [msg.document.filename] : [];

          const aiResult = await analyzeMessageWithAI({
            text: captionOrText,
            fileNames: fileNameHint,
            openPOs,
            model: settings.openrouter_model,
            aiEnabled: settings.ai_enabled,
          });

          const matchedPo = aiResult.matchedPoNumber
            ? await getPORequestByNumber(aiResult.matchedPoNumber)
            : null;

          let mediaAttached = 0;
          const mediaId = msg.document?.id || msg.image?.id;

          if (matchedPo && mediaId) {
            const downloaded = await downloadMetaMedia(mediaId);
            if (downloaded) {
              const actualName = msg.document?.filename || downloaded.fileName;
              const stored = await saveStoredFile({
                folder: "uploads",
                poNumber: matchedPo.po_number,
                fileName: actualName,
                buffer: downloaded.buffer,
                contentType: downloaded.mimeType,
              });

              await addPODocument({
                po_request_id: matchedPo.id,
                doc_type: aiResult.detectedDocType,
                file_name: actualName,
                mime_type: downloaded.mimeType,
                file_size: downloaded.buffer.length,
                storage_path: stored.storagePath,
                file_url: stored.fileUrl,
                source: "WHATSAPP",
                uploaded_by_name: contactName || senderPhone,
                notes: captionOrText,
              });
              mediaAttached = 1;
            }
          }

          await addWhatsAppLog({
            sender_phone: senderPhone,
            sender_name: contactName,
            message_text: captionOrText || msg.document?.filename || `[${msg.type || "media"}]`,
            media_count: mediaAttached || (mediaId ? 1 : 0),
            matched_po_id: matchedPo?.id || null,
            matched_po_number: matchedPo?.po_number || null,
            ai_confidence: aiResult.confidence,
            ai_summary: aiResult.reason,
            status: matchedPo ? "MATCHED" : "UNMATCHED",
          });
        }
      }
    }

    return NextResponse.json({ ok: true, processed });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Webhook processing error" },
      { status: 500 }
    );
  }
}
