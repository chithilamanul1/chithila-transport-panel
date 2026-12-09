import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  evaluateDeviceHealth,
  listActiveAlerts,
  resolveDeviceAlert,
  sendDiscordAlertMessage,
} from "@/lib/gps";
import { getCompanySettings } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Run real-time health check on fleet devices
    await evaluateDeviceHealth().catch(() => []);
    const alerts = await listActiveAlerts().catch(() => []);

    return NextResponse.json({
      ok: true,
      alerts,
      count: alerts.length,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load GPS alerts" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const action = String(body.action || "").trim();

    if (action === "test_discord") {
      const settings = await getCompanySettings().catch(() => null);
      const targetUrl =
        settings?.discord_webhook_url?.trim() || process.env.DISCORD_WEBHOOK_URL?.trim();

      if (!targetUrl) {
        return NextResponse.json(
          { error: "No Discord Webhook URL configured in Settings or .env.local" },
          { status: 400 }
        );
      }

      const delivered = await sendDiscordAlertMessage({
        title: "🛰️ [CHITHILA TRANSPORT] Discord Notification System Online",
        description:
          "Successfully connected Chithila Transport Fleet Guard to this Discord channel! You will now receive instant alerts if any GPS tracker goes offline or fails.",
        color: 0x3182ce,
        fields: [
          { name: "🛡️ Watchdog Status", value: "Active & Monitoring", inline: true },
          { name: "⚡ VPS Target", value: "transport.seranex.lk", inline: true },
          { name: "🕒 Server Time", value: new Date().toLocaleString("en-LK"), inline: true },
        ],
      });

      if (!delivered) {
        return NextResponse.json(
          { error: "Discord webhook rejected delivery. Please verify the URL." },
          { status: 502 }
        );
      }

      return NextResponse.json({
        ok: true,
        message: "Test alert delivered successfully to your Discord channel!",
      });
    }

    if (action === "resolve" && body.alertId) {
      const ok = await resolveDeviceAlert(String(body.alertId));
      return NextResponse.json({ ok });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process alert action" },
      { status: 500 }
    );
  }
}
