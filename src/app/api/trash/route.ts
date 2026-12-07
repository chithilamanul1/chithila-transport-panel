import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { emptyTrash, listTrashItems } from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const trash = await listTrashItems();
    return NextResponse.json({ ok: true, ...trash });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load trash" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const result = await emptyTrash();
    return NextResponse.json({ ok: true, emptied: result });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to empty trash" },
      { status: 500 }
    );
  }
}
