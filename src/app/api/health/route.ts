import { NextResponse } from "next/server";
import { verifyGmailAccess } from "@/lib/gmail";
import { checkMongoHealth } from "@/lib/mongo";
import { isPostgresConfigured } from "@/lib/pg";
import { isSupabaseConfigured } from "@/lib/supabase";
import { isTitanMailConfigured } from "@/lib/titan";

export async function GET() {
  const [gmailStatus, mongo] = await Promise.all([
    verifyGmailAccess().catch((err) => ({
      connected: false,
      email: null,
      error: err instanceof Error ? err.message : "Gmail check failed",
    })),
    checkMongoHealth(),
  ]);
  return NextResponse.json({
    ok: true,
    service: "chithila-po-portal",
    timestamp: new Date().toISOString(),
    demoMode: process.env.DEMO_MODE === "true",
    mongoConfigured: mongo.configured,
    mongoConnected: mongo.connected,
    mongoError: mongo.error,
    postgresConfigured: isPostgresConfigured(),
    supabaseConfigured: isSupabaseConfigured(),
    gmailConnected: gmailStatus.connected,
    gmailEmail: gmailStatus.email,
    gmailError: gmailStatus.error || null,
    titanConfigured: isTitanMailConfigured(),
    titanEmail: process.env.TITAN_EMAIL || null,
    openRouterConfigured: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    discordConfigured: Boolean(process.env.DISCORD_WEBHOOK_URL?.trim()),
    whatsappBridgeConfigured: Boolean(process.env.WHATSAPP_BRIDGE_URL?.trim()),
  });
}
