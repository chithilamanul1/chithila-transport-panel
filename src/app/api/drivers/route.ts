import { NextResponse } from "next/server";
import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { createDriverAccount, listUsers } from "@/lib/db";
import { toPublicUser } from "@/lib/types";

const createDriverSchema = z.object({
  username: z
    .string()
    .min(2)
    .max(32)
    .regex(/^[a-zA-Z0-9._-]+$/, "Username may only contain letters, numbers, ., _, -"),
  full_name: z.string().min(2).max(80),
  phone: z.string().max(30).optional(),
  assigned_vehicle: z.string().max(30).optional(),
  pin: z.string().min(4).max(16),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const drivers = await listUsers("DRIVER");
  return NextResponse.json({ drivers: drivers.map(toPublicUser) });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const parsed = createDriverSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid driver details" },
        { status: 400 }
      );
    }

    const created = await createDriverAccount(parsed.data);
    return NextResponse.json({ ok: true, driver: toPublicUser(created) }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not create driver account" },
      { status: 400 }
    );
  }
}
