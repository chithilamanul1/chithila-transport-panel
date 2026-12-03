import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { deleteDriverAccount, updateDriverAccount } from "@/lib/db";
import { toPublicUser } from "@/lib/types";

const updateSchema = z.object({
  full_name: z.string().min(2).max(80).optional(),
  phone: z.string().max(30).nullable().optional(),
  assigned_vehicle: z.string().max(30).nullable().optional(),
  is_active: z.boolean().optional(),
  pin: z.string().min(4).max(16).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const { id } = await context.params;
  const body = await request.json();
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid update payload" },
      { status: 400 }
    );
  }

  const updated = await updateDriverAccount(id, parsed.data);
  if (!updated) {
    return NextResponse.json({ error: "Driver not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true, driver: toPublicUser(updated) });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const { id } = await context.params;
  const deleted = await deleteDriverAccount(id);
  if (!deleted) {
    return NextResponse.json({ error: "Driver not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
