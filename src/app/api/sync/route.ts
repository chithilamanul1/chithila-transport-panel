import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { runMailSyncCycle } from "@/lib/mailSync";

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
    const result = await runMailSyncCycle({
      force: Boolean(body.force),
      background: Boolean(body.background),
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Sync failed" },
      { status: 500 }
    );
  }
}
