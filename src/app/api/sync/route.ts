import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { syncGmailInbox } from "@/lib/gmail";
import { runAutoMatch } from "@/lib/matcher";
import { syncTitanInbox } from "@/lib/titan";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      force?: boolean;
      background?: boolean;
    };
    const force = Boolean(body.force);
    const background = Boolean(body.background);

    const [gmail, titan] = await Promise.all([
      syncGmailInbox({ force }).catch((err) => ({
        error: err instanceof Error ? err.message : "Gmail sync error",
        connectedEmail: null,
        scannedMessages: 0,
        insertedCount: 0,
        updatedReminders: 0,
        skippedCount: 0,
      })),
      background
        ? Promise.resolve({
            enabled: false,
            email: null,
            scannedMessages: 0,
            insertedCount: 0,
            updatedReminders: 0,
            skippedCount: 0,
          })
        : syncTitanInbox().catch((err) => ({
            error: err instanceof Error ? err.message : "Titan sync error",
            enabled: true,
            email: null,
            scannedMessages: 0,
            insertedCount: 0,
            updatedReminders: 0,
            skippedCount: 0,
          })),
    ]);

    const hasNewPo =
      (gmail.insertedCount || 0) > 0 || (titan.insertedCount || 0) > 0;

    const autoMatch =
      !background || hasNewPo
        ? await runAutoMatch().catch(() => ({
            checked: 0,
            matched: 0,
            stillUnmatched: 0,
          }))
        : { checked: 0, matched: 0, stillUnmatched: 0 };

    return NextResponse.json({
      ok: true,
      gmail,
      titan,
      autoMatch,
      syncedAt: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync failed" },
      { status: 500 }
    );
  }
}
