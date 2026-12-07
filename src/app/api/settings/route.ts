import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import {
  getCompanySettings,
  getLatestGmailToken,
  listSubmissionLogs,
  listWhatsAppLogs,
  updateCompanySettings,
} from "@/lib/db";
import { isGmailOAuthConfigured } from "@/lib/gmail";
import { checkMongoHealth } from "@/lib/mongo";
import { isPostgresConfigured } from "@/lib/pg";
import { isSupabaseConfigured } from "@/lib/supabase";
import { isTitanMailConfigured } from "@/lib/titan";

const settingsSchema = z.object({
  company_name: z.string().min(2).max(120).optional(),
  signatory_name: z.string().min(2).max(120).optional(),
  signatory_title: z.string().max(120).optional(),
  phone_primary: z.string().max(40).optional(),
  phone_secondary: z.string().max(40).optional(),
  company_email: z.string().max(120).optional(),
  titan_email: z.string().max(120).optional(),
  website_url: z.string().max(160).optional(),
  office_address: z.string().max(240).optional(),
  logo_url: z.string().max(400).optional(),
  accent_color: z.string().max(20).optional(),
  include_doc_list_in_email: z.boolean().optional(),
  ai_enabled: z.boolean().optional(),
  openrouter_model: z.string().max(120).optional(),
  whatsapp_notify_numbers: z.string().max(240).optional(),
  invoice_cheque_payee: z.string().max(160).optional(),
  next_transport_ref_seq: z.number().int().min(1).max(999999).optional(),
  evolution_api_url: z.string().max(300).optional(),
  evolution_api_key: z.string().max(300).optional(),
  evolution_instance_name: z.string().max(100).optional(),
  evolution_enabled: z.boolean().optional(),
  weekly_backup_enabled: z.boolean().optional(),
  weekly_backup_email: z.string().max(160).optional(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const [settings, gmailToken, submissionLogs, whatsappLogs, mongo] = await Promise.all([
    getCompanySettings(),
    getLatestGmailToken(),
    listSubmissionLogs(20),
    listWhatsAppLogs(20),
    checkMongoHealth(),
  ]);

  return NextResponse.json({
    settings,
    integrations: {
      demoMode: process.env.DEMO_MODE === "true",
      mongoConfigured: mongo.configured,
      mongoConnected: mongo.connected,
      mongoError: mongo.error,
      postgresConfigured: isPostgresConfigured(),
      supabaseConfigured: isSupabaseConfigured(),
      gmailOAuthConfigured: isGmailOAuthConfigured(),
      gmailConnectedEmail: gmailToken?.email || null,
      titanConfigured: isTitanMailConfigured(),
      titanEmail: process.env.TITAN_EMAIL || null,
      openRouterConfigured: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
      discordConfigured: Boolean(process.env.DISCORD_WEBHOOK_URL?.trim()),
      whatsappCloudConfigured: Boolean(
        process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
          process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()
      ),
      whatsappBridgeConfigured: Boolean(process.env.WHATSAPP_BRIDGE_SECRET?.trim()),
      evolutionConfigured: Boolean(
        (settings.evolution_api_url || process.env.EVOLUTION_API_URL) &&
          (settings.evolution_api_key || process.env.EVOLUTION_API_KEY)
      ),
      evolutionEnabled: Boolean(settings.evolution_enabled),
    },
    submissionLogs,
    whatsappLogs,
  });
}

export async function PUT(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = settingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid settings payload" },
        { status: 400 }
      );
    }

    const updated = await updateCompanySettings(parsed.data);
    return NextResponse.json({ ok: true, settings: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save settings" },
      { status: 500 }
    );
  }
}
