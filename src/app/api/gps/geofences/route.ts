import { NextResponse } from "next/server";
import { getPgPool } from "@/lib/pg";

export async function POST(req: Request) {
  try {
    const pg = getPgPool();
    if (!pg) throw new Error("Database not configured");
    
    const body = await req.json();
    await pg.query(
      `INSERT INTO gps_geofences (name, type, latitude, longitude, radius_meters) VALUES ($1, $2, $3, $4, $5)`,
      [body.name, body.type || 'CUSTOM', body.latitude, body.longitude, body.radius || 1000]
    );
    
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const pg = getPgPool();
    if (!pg) throw new Error("Database not configured");
    
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    
    if (id) {
      await pg.query(`DELETE FROM gps_geofences WHERE id = $1`, [id]);
    }
    
    return NextResponse.json({ ok: true });
  } catch (error: any) {
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}