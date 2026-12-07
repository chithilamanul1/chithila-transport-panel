import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { deleteClientProfile, listClientProfiles, saveClientProfile } from "@/lib/db";
import type { ClientProfile } from "@/lib/types";

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const profiles = await listClientProfiles();
    return NextResponse.json({ ok: true, profiles });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load client profiles" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const body = (await request.json()) as ClientProfile;
    if (!body.client_name?.trim()) {
      return NextResponse.json({ error: "Client name is required" }, { status: 400 });
    }

    const saved = await saveClientProfile(body);
    return NextResponse.json({ ok: true, profile: saved });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save client profile" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Profile id is required" }, { status: 400 });
  }

  try {
    const deleted = await deleteClientProfile(id);
    if (!deleted) {
      return NextResponse.json({ error: "Profile not found or cannot delete default" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, deletedId: id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete client profile" },
      { status: 500 }
    );
  }
}
