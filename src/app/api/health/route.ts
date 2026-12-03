import { NextResponse } from "next/server";
import { getLatestGmailToken } from "@/lib/db";
import { isMongoConfigured } from "@/lib/mongo";
import { isPostgresConfigured } from "@/lib/pg";
import { isSupabaseConfigured } from "@/lib/supabase";
import { isTitanMailConfigured } from "@/lib/titan";

export async function GET() {
  const gmailToken = await getLatestGmailToken().catch(() => null);
  return NextResponse.json({
    ok: true,
    service: "chithila-po-portal",
    timestamp: new Date().toISOString(),
    demoMode: process.env.DEMO_MODE === "true",
    mongoConfigured: isMongoConfigured(),
    postgresConfigured: isPostgresConfigured(),
    supabaseConfigured: isSupabaseConfigured(),
    gmailConnected: Boolean(gmailToken),
    titanConfigured: isTitanMailConfigured(),
    openRouterConfigured: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
    discordConfigured: Boolean(process.env.DISCORD_WEBHOOK_URL?.trim()),
  });
}
