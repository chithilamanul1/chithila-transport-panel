import { NextResponse } from "next/server";
import { handleInboundWhatsAppMessage } from "@/lib/whatsappAssistant";
import { downloadEvolutionMediaBase64, sendEvolutionWhatsApp } from "@/lib/evolution";
import { transcribeSinhalaAudio } from "@/lib/audioTranscription";
import { processInboundWhatsAppPhoto } from "@/lib/visionAssistant";
import { runReminderWatchdog } from "@/lib/secondBrain";
import { saveStoredFile } from "@/lib/storage";
import { createMemory } from "@/lib/db";

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "Chithila AI WhatsApp Assistant Webhook",
    status: "online",
    evolution: {
      url: "https://evo.chithilatransport.lk",
      instance: "chithila-portal",
    },
    version: "2026.12.30-v2-voice-sinhala",
    features: [
      "Sinhala/Singlish Gemini Voice Note Transcription",
      "Air Force Day Pass PDF Generation",
      "Direct Invoice & PO Generator",
      "Second Brain Sinhala Reminders & Expenses",
    ],
  });
}

export async function POST(request: Request) {
  try {
    // Check and trigger due reminders in background
    runReminderWatchdog().catch((err) => console.warn("[Watchdog Background Note]", err));

    const url = new URL(request.url);
    const tokenHeader = request.headers.get("x-evolution-token") || request.headers.get("apikey");
    const tokenQuery = url.searchParams.get("token");
    const incomingToken = (tokenHeader || tokenQuery || "").trim();

    // Verify webhook secret if configured
    const configuredSecret = (process.env.EVOLUTION_WEBHOOK_SECRET || "").trim();
    if (configuredSecret && incomingToken && incomingToken !== configuredSecret) {
      console.warn("[WEBHOOK AUTH FAILED] Provided token did not match EVOLUTION_WEBHOOK_SECRET.");
      return NextResponse.json({ error: "Unauthorized webhook token" }, { status: 401 });
    }

    const payload = await request.json().catch(() => ({}));
    const event = payload.event || payload.type || "";

    // Ignore non-message events (e.g. presence.update, connection.update)
    if (event && !event.toLowerCase().includes("message")) {
      return NextResponse.json({ ok: true, ignored: `event_${event}` });
    }

    // Evolution API payload extraction
    const data = payload.data || payload;
    const key = data.key || {};

    const fromMe = Boolean(key.fromMe);
    if (fromMe) {
      return NextResponse.json({ ok: true, ignored: "from_me" });
    }

    const remoteJid = key.remoteJid || data.remoteJid || data.sender || data.participant || "";
    const altJid = key.remoteJidAlt || data.remoteJidAlt || key.participantAlt || data.participantAlt || "";

    if (!remoteJid) {
      return NextResponse.json({ ok: true, ignored: "no_remote_jid" });
    }

    // Ignore group chats
    if (remoteJid.endsWith("@g.us") || remoteJid.includes("-")) {
      return NextResponse.json({ ok: true, ignored: "group_message" });
    }

    // Extract sender phone, preferring altJid if remoteJid is a WhatsApp LID (@lid)
    let senderPhone = "";
    if (altJid && !altJid.endsWith("@lid")) {
      senderPhone = altJid.replace(/@.*$/, "").replace(/\D/g, "");
    }
    if (!senderPhone) {
      senderPhone = remoteJid.replace(/@.*$/, "").replace(/\D/g, "");
    }

    const replyTarget = remoteJid.endsWith("@lid") ? remoteJid : senderPhone;
    const messageId = key.id || data.id || `wa-${Date.now()}`;

    // Extract text from all potential Evolution message formats
    const messageObj = data.message || {};
    const msgType = String(data.messageType || "").toLowerCase();

    // Silently ignore reactions, stickers, protocol/receipt/system messages & poll updates
    if (
      messageObj.reactionMessage ||
      messageObj.stickerMessage ||
      messageObj.protocolMessage ||
      messageObj.senderKeyDistributionMessage ||
      messageObj.pollUpdateMessage ||
      msgType === "reactionmessage" ||
      msgType === "stickermessage" ||
      msgType === "protocolmessage" ||
      msgType === "senderkeydistributionmessage" ||
      msgType === "pollupdatemessage"
    ) {
      return NextResponse.json({ ok: true, ignored: "non_actionable_message_type" });
    }

    let incomingText =
      messageObj.conversation ||
      messageObj.extendedTextMessage?.text ||
      messageObj.imageMessage?.caption ||
      messageObj.documentMessage?.caption ||
      messageObj.videoMessage?.caption ||
      data.body ||
      "";

    let isVoiceNote = false;
    let voiceTranscript = "";

    // Check for Audio / PTT (Voice Message)
    const isAudio = Boolean(
      messageObj.audioMessage ||
      messageObj.pttMessage ||
      data.messageType === "audioMessage" ||
      data.messageType === "pttMessage"
    );

    const isAudioPlaceholder =
      !incomingText.trim() ||
      incomingText.trim() === "[Audio]" ||
      incomingText.trim() === "[Voice Note]" ||
      incomingText.trim().toLowerCase() === "audio" ||
      incomingText.trim().toLowerCase() === "voice message" ||
      incomingText.trim().toLowerCase() === "audiomessage" ||
      incomingText.trim().toLowerCase() === "pttmessage";

    if (isAudio && isAudioPlaceholder) {
      console.log(`[VOICE MESSAGE DETECTED] From ${senderPhone}, downloading audio for transcription...`);
      const media = await downloadEvolutionMediaBase64(data);
      if (media && media.base64) {
        const transcript = await transcribeSinhalaAudio({
          base64Audio: media.base64,
          mimeType: media.mimeType,
        });

        if (transcript) {
          incomingText = transcript;
          isVoiceNote = true;
          voiceTranscript = transcript;
          console.log(`[VOICE TRANSCRIBED] "${transcript}"`);
        } else {
          const couldNotHearMsg =
            `🎙️ *Could not clearly hear the voice message.*\n\n` +
            `Please record again in a quieter area or type your request (e.g. _Pass for Bandara 8993 tomorrow_ or _Invoice MAS Holdings 45000_).`;
          await sendEvolutionWhatsApp({ to: replyTarget, message: couldNotHearMsg });
          return NextResponse.json({ ok: true, handled: true, reason: "audio_transcription_failed" });
        }
      } else {
        const fetchFailedMsg =
          `🎙️ *Unable to download voice message from WhatsApp.*\n\n` +
          `Please check your internet connection or type your message.`;
        await sendEvolutionWhatsApp({ to: replyTarget, message: fetchFailedMsg });
        return NextResponse.json({ ok: true, handled: true, reason: "audio_download_failed" });
      }
    }

    // Check for Image / Photo (Memorae Vision: Notice -> Calendar, Receipt -> Task, Document -> Pass)
    const isImage = Boolean(
      messageObj.imageMessage ||
      data.messageType === "imageMessage" ||
      (messageObj.documentMessage?.mimetype || "").startsWith("image/")
    );

    if (isImage) {
      console.log(`[PHOTO DETECTED] From ${senderPhone}, downloading image for Memorae Vision analysis & storage...`);
      const media = await downloadEvolutionMediaBase64(data);
      if (media && media.base64) {
        const photoFileName = messageObj.imageMessage?.fileName || `photo-${Date.now()}.jpg`;
        const photoMime = media.mimeType || "image/jpeg";
        const saved = await saveStoredFile({
          folder: "receipts",
          fileName: photoFileName,
          buffer: Buffer.from(media.base64, "base64"),
          contentType: photoMime,
        }).catch(() => null);

        const photoReply = await processInboundWhatsAppPhoto({
          userIdOrPhone: senderPhone,
          userName: "Chithila Personnel",
          base64Image: media.base64,
          mimeType: photoMime,
          caption: incomingText,
          mediaPath: saved?.storagePath,
          fileName: photoFileName,
        });

        if (photoReply) {
          await sendEvolutionWhatsApp({ to: replyTarget, message: photoReply });
          return NextResponse.json({ ok: true, handled: true, type: "photo_processed", reply: photoReply });
        }
      }
    }

    // Check for Document / PDF / Word attachment
    const isDocument = Boolean(
      messageObj.documentMessage ||
      data.messageType === "documentMessage" ||
      (!isImage && (messageObj.documentMessage?.mimetype || "").includes("pdf")) ||
      (!isImage && (messageObj.documentMessage?.mimetype || "").includes("document"))
    );

    if (isDocument) {
      console.log(`[DOCUMENT DETECTED] From ${senderPhone}, downloading document for Second Brain...`);
      const media = await downloadEvolutionMediaBase64(data);
      if (media && media.base64) {
        const docFileName = messageObj.documentMessage?.fileName || `doc-${Date.now()}.pdf`;
        const docMimeType = media.mimeType || messageObj.documentMessage?.mimetype || "application/pdf";
        const saved = await saveStoredFile({
          folder: "documents",
          fileName: docFileName,
          buffer: Buffer.from(media.base64, "base64"),
          contentType: docMimeType,
        }).catch(() => null);

        await createMemory({
          owner_id: senderPhone,
          source_type: "PDF",
          content_text: incomingText ? `Document: ${docFileName} - ${incomingText}` : `Document: ${docFileName}`,
          media_path: saved?.storagePath || null,
          extracted_metadata: {
            fileName: docFileName,
            mimeType: docMimeType,
            isDocument: true,
            caption: incomingText,
          },
          is_archived: false,
        });

        const docAck =
          `📄 *Document Received & Saved to Memory!* ✅\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `• *File Name:* ${docFileName}\n` +
          (incomingText ? `• *Note:* ${incomingText}\n` : "") +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `Saved securely in your Second Brain. Whenever you need it, just ask:\n` +
          `_"Send me the document"_ or _"Receipt eka ewanna"_ and I will send it right back! 🚀`;

        await sendEvolutionWhatsApp({ to: replyTarget, message: docAck });
        return NextResponse.json({ ok: true, handled: true, type: "document_saved", reply: docAck });
      }
    }

    if (!incomingText.trim()) {
      return NextResponse.json({ ok: true, ignored: "empty_text" });
    }

    // Delegate to assistant engine
    const result = await handleInboundWhatsAppMessage({
      messageId,
      remoteJid,
      senderPhone,
      fromMe,
      body: incomingText,
      rawPayload: payload,
      isVoiceNote,
      voiceTranscript,
    });

    return NextResponse.json({
      ok: true,
      messageId,
      sender: senderPhone,
      result,
    });
  } catch (err) {
    console.error("Evolution webhook processing error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Webhook handler failed" },
      { status: 500 }
    );
  }
}
