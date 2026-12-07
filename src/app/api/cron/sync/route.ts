import { NextResponse } from "next/server";
import { runMailSyncCycle } from "@/lib/mailSync";
import { sendWeeklyBackupEmail } from "@/lib/backupEmail";

export async function GET(request: Request) {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  if (expectedSecret) {
    const authHeader = request.headers.get("authorization");
    const urlSecret = new URL(request.url).searchParams.get("secret");
    if (authHeader !== `Bearer ${expectedSecret}` && urlSecret !== expectedSecret) {
      return NextResponse.json({ error: "Unauthorized cron call" }, { status: 401 });
    }
  }

  const result = await runMailSyncCycle({ force: false, background: false });

  // If Sunday (0), trigger automated weekly backup email
  const isSunday = new Date().getDay() === 0;
  if (isSunday) {
    sendWeeklyBackupEmail().catch((err) => console.warn("Sunday auto-backup email skipped or failed:", err));
  }

  return NextResponse.json({
    ...result,
    timestamp: result.syncedAt,
    sundayBackupTriggered: isSunday,
  });
}
