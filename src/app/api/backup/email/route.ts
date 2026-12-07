import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { sendWeeklyBackupEmail } from "@/lib/backupEmail";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { email?: string };
    const result = await sendWeeklyBackupEmail({ recipientEmail: body.email });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to send backup email" },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  // Can be called by cron or admin
  const user = await getSessionUser();
  const url = new URL(request.url);
  const secret = url.searchParams.get("secret");
  const isCron = secret && secret === process.env.CRON_SECRET;

  if (!isCron && (!user || user.role !== "ADMIN")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await sendWeeklyBackupEmail();
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to run backup" },
      { status: 500 }
    );
  }
}
