import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { restorePORequest, restoreTripHire } from "@/lib/db";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as { type?: string; id?: string };
    const { type, id } = body;

    if (!id || !type) {
      return NextResponse.json({ error: "Type and id are required" }, { status: 400 });
    }

    if (type === "po") {
      const restored = await restorePORequest(id);
      if (!restored) {
        return NextResponse.json({ error: "PO not found in trash" }, { status: 404 });
      }
      return NextResponse.json({ ok: true, restored, type: "po" });
    }

    if (type === "hire") {
      const restored = await restoreTripHire(id);
      if (!restored) {
        return NextResponse.json({ error: "Hire not found in trash" }, { status: 404 });
      }
      return NextResponse.json({ ok: true, restored, type: "hire" });
    }

    return NextResponse.json({ error: "Invalid type. Must be 'po' or 'hire'" }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to restore item" },
      { status: 500 }
    );
  }
}
