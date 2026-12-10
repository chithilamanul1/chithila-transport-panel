import { NextResponse } from "next/server";
import { runReminderWatchdog } from "@/lib/secondBrain";
import { listAirforcePasses } from "@/lib/db";
import { sendEvolutionWhatsApp } from "@/lib/evolution";

export async function GET(request: Request) {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  if (expectedSecret) {
    const authHeader = request.headers.get("authorization");
    const urlSecret = new URL(request.url).searchParams.get("secret");
    if (authHeader !== `Bearer ${expectedSecret}` && urlSecret !== expectedSecret) {
      return NextResponse.json({ error: "Unauthorized cron call" }, { status: 401 });
    }
  }

  // 1. Run reminder and critical SMS escalation watchdog
  const reminderResult = await runReminderWatchdog().catch((err) => {
    console.error("runReminderWatchdog error:", err);
    return { processedCount: 0, escalatedCount: 0, error: String(err) };
  });

  // 2. Air Force Pass Cutoff Watchdog (after 18:00 Colombo time, check if tomorrow's passes exist)
  let passAlertSent = false;
  const now = new Date();
  // Get Colombo hour (UTC + 5:30)
  const colomboHours = (now.getUTCHours() + 5.5) % 24;

  if (colomboHours >= 18 && colomboHours < 21) {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().slice(0, 10);

    const passes = await listAirforcePasses().catch(() => []);
    const tomorrowPasses = passes.filter((p) => p.visit_date === tomorrowStr);

    if (tomorrowPasses.length === 0) {
      // Alert Dad that no Air Force pass has been requested for tomorrow yet
      const dadPhone = "94775220563";
      const reminderMsg =
        `⚠️ *Air Force Pass Cut-Off Alert (6:00 PM)*\n\n` +
        `No Air Force entry pass has been generated yet for tomorrow (*${tomorrowStr}*).\n\n` +
        `If a lorry is visiting BIA Air Force tomorrow, reply now with:\n` +
        `_Pass for [driver], lorry [vehicle] tomorrow_`;

      await sendEvolutionWhatsApp({ to: dadPhone, message: reminderMsg }).catch(() => undefined);
      passAlertSent = true;
    }
  }

  return NextResponse.json({
    ok: true,
    timestamp: new Date().toISOString(),
    reminders: reminderResult,
    airforceCutoffAlertSent: passAlertSent,
  });
}
