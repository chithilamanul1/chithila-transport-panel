import { NextResponse } from "next/server";
import { runMailSyncCycle } from "@/lib/mailSync";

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
  return NextResponse.json({
    ...result,
    timestamp: result.syncedAt,
  });
}
