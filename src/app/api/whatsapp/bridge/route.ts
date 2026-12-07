import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  getEvolutionConfig,
  getEvolutionConnectData,
  getEvolutionConnectionStatus,
} from "@/lib/evolution";

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  // Check Evolution API first
  const evoConfig = await getEvolutionConfig();
  if (evoConfig.apiUrl && evoConfig.apiKey && evoConfig.enabled !== false) {
    const evoStatus = await getEvolutionConnectionStatus();
    if (evoStatus.configured) {
      return NextResponse.json({
        configured: true,
        provider: "evolution",
        status: evoStatus.connected ? "connected" : evoStatus.state === "connecting" ? "connecting" : evoStatus.state,
        phoneNumber: evoStatus.ownerPhone || null,
        profileName: evoStatus.profileName || null,
        instanceName: evoStatus.instanceName,
        message: evoStatus.connected
          ? `Connected to WhatsApp via Evolution API (${evoStatus.ownerPhone || evoStatus.instanceName})`
          : evoStatus.error || "Evolution API ready for QR scan or connection.",
      });
    }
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

  // If Evolution API is configured, request connection / QR code
  const evoConfig = await getEvolutionConfig();
  if (evoConfig.apiUrl && evoConfig.apiKey && evoConfig.enabled !== false) {
    const conn = await getEvolutionConnectData();
    if (conn.ok) {
      return NextResponse.json({
        ok: true,
        provider: "evolution",
        status: conn.connected ? "connected" : "connecting",
        qrDataUrl: conn.base64 || null,
        pairingCode: conn.pairingCode || null,
        message: conn.message,
      });
    }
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
