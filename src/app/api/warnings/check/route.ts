import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { checkForWarnings } from "@/lib/db";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  try {
    const body = await request.json();
    const result = await checkForWarnings(body);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to check warnings" },
      { status: 500 }
    );
  }
}
