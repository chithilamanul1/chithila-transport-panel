import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { processWhatsAppAssistantQuery, sendEvolutionWhatsApp } from "@/lib/evolution";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q") || "help";
  const reply = await processWhatsAppAssistantQuery(q);
  return NextResponse.json({ ok: true, query: q, reply });
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { message?: string; query?: string; phone?: string };
    const query = body.message || body.query || "help";
    const reply = await processWhatsAppAssistantQuery(query);

    if (body.phone) {
      await sendEvolutionWhatsApp({
        to: body.phone,
        message: reply,
      }).catch((e) => console.warn("Failed sending WhatsApp assistant response:", e));
    }

    return NextResponse.json({ ok: true, query, reply });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process query" },
      { status: 500 }
    );
  }
}
