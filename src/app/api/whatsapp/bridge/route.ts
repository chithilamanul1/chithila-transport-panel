import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const bridgeUrl = process.env.WHATSAPP_BRIDGE_URL?.trim();
  if (!bridgeUrl) {
    return NextResponse.json({
      configured: false,
      status: "unconfigured",
      message:
        "WHATSAPP_BRIDGE_URL is not configured. Set WHATSAPP_BRIDGE_URL=http://127.0.0.1:3002 (local) or http://whatsapp-bridge:3001 (Dokploy).",
    });
  }

  try {
    const res = await fetch(`${bridgeUrl.replace(/\/$/, "")}/status`, {
      headers: process.env.WHATSAPP_BRIDGE_SECRET
        ? { "x-bridge-secret": process.env.WHATSAPP_BRIDGE_SECRET }
        : {},
      signal: AbortSignal.timeout(4000),
    });
    const data = await res.json();
    return NextResponse.json({ configured: true, ...data });
  } catch (err) {
    return NextResponse.json({
      configured: true,
      status: "offline",
      message: err instanceof Error ? err.message : "Could not reach WhatsApp bridge service",
    });
  }
}

export async function POST() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const bridgeUrl = process.env.WHATSAPP_BRIDGE_URL?.trim();
  if (!bridgeUrl) {
    return NextResponse.json({ error: "WHATSAPP_BRIDGE_URL not configured" }, { status: 400 });
  }

  try {
    const res = await fetch(`${bridgeUrl.replace(/\/$/, "")}/reset`, {
      method: "POST",
      headers: process.env.WHATSAPP_BRIDGE_SECRET
        ? { "x-bridge-secret": process.env.WHATSAPP_BRIDGE_SECRET }
        : {},
      signal: AbortSignal.timeout(5000),
    });
    const data = await res.json();
    return NextResponse.json({ ok: true, ...data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not reset WhatsApp bridge" },
      { status: 500 }
    );
  }
}
