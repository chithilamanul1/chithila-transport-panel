import { NextResponse } from "next/server";
import { processWhatsAppAssistantQuery, sendEvolutionWhatsApp } from "@/lib/evolution";

export async function POST(request: Request) {
  try {
    const payload = await request.json().catch(() => ({}));

    // Evolution API structure: payload.data?.message?.conversation or extendedTextMessage?.text
    // or standard evolution webhook format
    const event = payload.event;
    const data = payload.data || payload;

    const fromMe = Boolean(data.key?.fromMe);
    if (fromMe) {
      // Don't reply to our own outgoing messages
      return NextResponse.json({ ok: true, ignored: "fromMe" });
    }

    const sender =
      data.key?.remoteJid ||
      data.sender ||
      data.participant ||
      "";

    // Clean sender: e.g. "94775220563@s.whatsapp.net" -> "94775220563"
    const senderNumber = sender.replace(/@.*$/, "").replace(/\D/g, "");

    const incomingText =
      data.message?.conversation ||
      data.message?.extendedTextMessage?.text ||
      data.body ||
      "";

    if (!senderNumber || !incomingText.trim()) {
      return NextResponse.json({ ok: true, ignored: "no_text_or_sender" });
    }

    // Process query with assistant
    const replyText = await processWhatsAppAssistantQuery(incomingText);

    // Send reply back to user
    await sendEvolutionWhatsApp({
      to: senderNumber,
      message: replyText,
    });

    return NextResponse.json({ ok: true, repliedTo: senderNumber });
  } catch (err) {
    console.error("Evolution webhook error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Webhook handler failed" },
      { status: 500 }
    );
  }
}
