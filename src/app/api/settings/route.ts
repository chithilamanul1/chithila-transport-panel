import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import type { CompanySettings } from "@/lib/types";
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
  company_name: z.string().max(120).optional().nullable(),
  signatory_name: z.string().max(120).optional().nullable(),
  signatory_title: z.string().max(120).optional().nullable(),
  phone_primary: z.string().max(120).optional().nullable(),
  phone_secondary: z.string().max(120).optional().nullable(),
  company_email: z.string().max(120).optional().nullable(),
  titan_email: z.string().max(120).optional().nullable(),
  website_url: z.string().max(200).optional().nullable(),
  office_address: z.string().max(300).optional().nullable(),
  logo_url: z.string().max(500).optional().nullable(),
  accent_color: z.string().max(30).optional().nullable(),
  include_doc_list_in_email: z.boolean().optional().nullable(),
  ai_enabled: z.boolean().optional().nullable(),
  openrouter_model: z.string().max(120).optional().nullable(),
  whatsapp_notify_numbers: z.string().max(300).optional().nullable(),
  invoice_cheque_payee: z.string().max(160).optional().nullable(),
  next_transport_ref_seq: z.coerce.number().int().min(1).max(999999).optional().nullable(),
  evolution_api_url: z.string().max(500).optional().nullable(),
  evolution_api_key: z.string().max(500).optional().nullable(),
  evolution_instance_name: z.string().max(150).optional().nullable(),
  evolution_enabled: z.boolean().optional().nullable(),
  weekly_backup_enabled: z.boolean().optional().nullable(),
  weekly_backup_email: z.string().max(160).optional().nullable(),
  aks_gps_enabled: z.boolean().optional().nullable(),
  aks_gps_api_url: z.string().max(500).optional().nullable(),
  aks_gps_api_key: z.string().max(500).optional().nullable(),
  aks_gps_account: z.string().max(200).optional().nullable(),
  aks_gps_device_mappings: z.string().max(10000).optional().nullable(),
  gps_simulation_enabled: z.boolean().optional().nullable(),
  google_maps_api_key: z.string().max(300).optional().nullable(),
  discord_webhook_url: z.string().max(1000).optional().nullable(),
  discord_notifications_enabled: z.boolean().optional().nullable(),
  device_failure_alerts_enabled: z.boolean().optional().nullable(),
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
      discordConfigured: Boolean(
        settings.discord_webhook_url?.trim() || process.env.DISCORD_WEBHOOK_URL?.trim()
      ),
      googleMapsConfigured: Boolean(
        settings.google_maps_api_key?.trim() || process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim()
      ),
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
      aksGpsConfigured: Boolean(settings.aks_gps_api_url?.trim() || settings.aks_gps_enabled),
      aksGpsEnabled: Boolean(settings.aks_gps_enabled),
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

    const sanitizedData: Partial<Omit<CompanySettings, "id" | "updated_at">> = {};
    for (const [key, value] of Object.entries(parsed.data)) {
      if (value !== null && value !== undefined) {
        (sanitizedData as Record<string, unknown>)[key] = value;
      }
    }
    if (sanitizedData.weekly_backup_email === "admin") {
      sanitizedData.weekly_backup_email = "";
    }
    if (sanitizedData.aks_gps_account === "admin" && !body.aks_gps_enabled) {
      // Guard against browser autofill putting portal username into AKS account when untouched
    }

    const updated = await updateCompanySettings(sanitizedData);
    return NextResponse.json({ ok: true, settings: updated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save settings" },
      { status: 500 }
    );
  }
}
