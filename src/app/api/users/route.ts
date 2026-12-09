import { NextResponse } from "next/server";
import { getPgPool } from "@/lib/pg";
import { z } from "zod";

const createUserSchema = z.object({
  username: z.string().min(1),
  role: z.enum(["ADMIN", "DRIVER", "GPS_VIEWER"]),
  pin: z.string().min(4),
  name: z.string().optional()
});

export async function GET(req: Request) {
  try {
    const pg = getPgPool();
    if (!pg) throw new Error("DB not configured");
    const res = await pg.query("SELECT id, username, role, name FROM users ORDER BY created_at DESC");
    return NextResponse.json({ ok: true, users: res.rows });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const pg = getPgPool();
    if (!pg) throw new Error("DB not configured");
    const body = await req.json();
    const parsed = createUserSchema.parse(body);
    
    // In a real app we'd hash the pin, but auth uses a text match for demo.
    await pg.query(
      "INSERT INTO users (username, role, pin, name) VALUES ($1, $2, $3, $4)",
      [parsed.username, parsed.role, parsed.pin, parsed.name || ""]
    );
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const pg = getPgPool();
    if (!pg) throw new Error("DB not configured");
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) throw new Error("Missing ID");
    await pg.query("DELETE FROM users WHERE id = $1", [id]);
    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err.message }, { status: 500 });
  }
}