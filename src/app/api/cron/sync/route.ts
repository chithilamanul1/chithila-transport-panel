import { NextResponse } from "next/server";
import { syncGmailInbox } from "@/lib/gmail";
import { runAutoMatch } from "@/lib/matcher";
import { syncTitanInbox } from "@/lib/titan";

export async function GET(request: Request) {
  const expectedSecret = process.env.CRON_SECRET?.trim();
  if (expectedSecret) {
    const authHeader = request.headers.get("authorization");
    const urlSecret = new URL(request.url).searchParams.get("secret");
    if (authHeader !== `Bearer ${expectedSecret}` && urlSecret !== expectedSecret) {
      return NextResponse.json({ error: "Unauthorized cron call" }, { status: 401 });
    }
  }

  const [gmail, titan] = await Promise.all([
    syncGmailInbox().catch((err) => ({ error: String(err) })),
    syncTitanInbox().catch((err) => ({ error: String(err) })),
  ]);

  const autoMatch = await runAutoMatch().catch((err) => ({ error: String(err) }));

  return NextResponse.json({
    ok: true,
    gmail,
    titan,
    autoMatch,
    timestamp: new Date().toISOString(),
  });
}
