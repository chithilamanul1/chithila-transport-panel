import { NextResponse } from "next/server";
import { handleInboundWhatsAppMessage } from "@/lib/whatsappAssistant";

export async function POST(request: Request) {
  try {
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
    if (!remoteJid) {
      return NextResponse.json({ ok: true, ignored: "no_remote_jid" });
    }

    // Ignore group chats
    if (remoteJid.endsWith("@g.us") || remoteJid.includes("-")) {
      return NextResponse.json({ ok: true, ignored: "group_message" });
    }

    const senderPhone = remoteJid.replace(/@.*$/, "").replace(/\D/g, "");
    const messageId = key.id || data.id || `wa-${Date.now()}`;

    // Extract text from all potential Evolution message formats
    const messageObj = data.message || {};
    const incomingText =
      messageObj.conversation ||
      messageObj.extendedTextMessage?.text ||
      messageObj.imageMessage?.caption ||
      messageObj.documentMessage?.caption ||
      messageObj.videoMessage?.caption ||
      data.body ||
      "";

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
