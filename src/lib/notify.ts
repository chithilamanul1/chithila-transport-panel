import type { CompanySettings, PORequestRecord } from "./types";

export async function sendDiscordAlert(params: {
  title: string;
  description: string;
  color?: number;
  url?: string;
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
}): Promise<void> {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL?.trim();
  if (!webhookUrl) return;

  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "Chithila PO Portal",
        embeds: [
          {
            title: params.title,
            description: params.description,
            url: params.url,
            color: params.color ?? 0x2563eb,
            fields: params.fields || [],
            footer: { text: "Chithila Transport PO Dispatch System • chithilatransport.lk" },
            timestamp: new Date().toISOString(),
          },
        ],
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    console.warn("Discord webhook notification failed:", err);
  }
}

export function canonicalSriLankaNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("0") && digits.length === 10) {
    return `94${digits.slice(1)}`;
  }
  if (digits.length === 9 && digits.startsWith("7")) {
    return `94${digits}`;
  }
  return digits;
}

export function collectNotifyWhatsAppNumbers(settings?: CompanySettings | null): string[] {
  const pool = [
    process.env.ADMIN_WHATSAPP_NUMBER || "",
    "0775220563", // Dad's WhatsApp number
    settings?.whatsapp_notify_numbers || "",
  ]
    .join(",")
    .split(/[,;\n]+/)
    .map((s) => canonicalSriLankaNumber(s.trim()))
    .filter(Boolean);

  return Array.from(new Set(pool));
}

export async function sendWhatsAppMessage(params: {
  to: string | string[];
  message: string;
}): Promise<{ ok: boolean; error?: string }> {
  const bridgeUrl = process.env.WHATSAPP_BRIDGE_URL?.trim();
  if (!bridgeUrl) {
    return { ok: false, error: "WHATSAPP_BRIDGE_URL is not configured" };
  }

  const targets = (Array.isArray(params.to) ? params.to : [params.to])
    .map((t) => canonicalSriLankaNumber(t))
    .filter(Boolean);

  if (!targets.length || !params.message.trim()) {
    return { ok: false, error: "No valid WhatsApp recipient or message" };
  }

  try {
    const res = await fetch(`${bridgeUrl.replace(/\/$/, "")}/send`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(process.env.WHATSAPP_BRIDGE_SECRET
          ? { "x-bridge-secret": process.env.WHATSAPP_BRIDGE_SECRET }
          : {}),
      },
      body: JSON.stringify({
        to: targets,
        message: params.message,
      }),
      signal: AbortSignal.timeout(8000),
    });

    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || `HTTP ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed contacting WhatsApp bridge",
    };
  }
}

export function formatSriLankaDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat("en-LK", {
      timeZone: "Asia/Colombo",
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

export async function notifyNewPORequest(params: {
  po: PORequestRecord;
  isReminder?: boolean;
  settings?: CompanySettings | null;
}): Promise<void> {
  const { po, isReminder = false, settings } = params;
  const appBase = (process.env.NEXT_PUBLIC_APP_URL || "https://chithilatransport.lk").replace(
    /\/$/,
    ""
  );
  const dashboardUrl = `${appBase}/dashboard?po=${encodeURIComponent(po.po_number)}`;
  const requestedTime = formatSriLankaDateTime(po.email_received_at || po.created_at);

  const heading = isReminder
    ? `⚠️ *Hayleys PO Reminder (${po.reminder_count || 1}x)*`
    : "📦 *New Hayleys PO Requested*";

  const waMessage = [
    heading,
    `PO Number: *${po.po_number}*`,
    `Requested Date & Time: *${requestedTime}*`,
    po.vehicle_no ? `Vehicle / Lorry: ${po.vehicle_no}` : "",
    po.ref_no ? `Ref No: ${po.ref_no}` : "",
    po.cusdec_no ? `Cusdec No: ${po.cusdec_no}` : "",
    `Dashboard Link: ${dashboardUrl}`,
  ]
    .filter(Boolean)
    .join("\n");

  const targets = collectNotifyWhatsAppNumbers(settings);

  await Promise.all([
    targets.length > 0
      ? sendWhatsAppMessage({ to: targets, message: waMessage }).catch((err) =>
          console.warn("WhatsApp PO alert warning:", err)
        )
      : Promise.resolve(),
    sendDiscordAlert({
      title: isReminder
        ? `PO Reminder (${po.reminder_count || 1}x): PO ${po.po_number}`
        : `New PO Requested: PO ${po.po_number}`,
      description: `Open in Dashboard: ${dashboardUrl}`,
      url: dashboardUrl,
      color: isReminder ? 0xe11d48 : 0x2563eb,
      fields: [
        { name: "PO Number", value: po.po_number, inline: true },
        { name: "Requested Date & Time", value: requestedTime, inline: true },
        { name: "Vehicle No", value: po.vehicle_no || "N/A", inline: true },
        { name: "Ref No", value: po.ref_no || "N/A", inline: true },
        { name: "Cusdec No", value: po.cusdec_no || "N/A", inline: true },
      ],
    }),
  ]);
}
