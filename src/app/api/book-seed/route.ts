import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { syncHistoricalBookEntries } from "@/lib/bookSeed";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as { force?: boolean };
    const result = await syncHistoricalBookEntries({ force: Boolean(body.force) });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed importing book entries" },
      { status: 500 }
    );
  }
}
