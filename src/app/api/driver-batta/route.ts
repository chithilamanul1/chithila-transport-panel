import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  createDriverBattaLog,
  deleteDriverBattaLog,
  listDriverBattaLogs,
} from "@/lib/db";
import type { DriverBattaRecord } from "@/lib/types";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const url = new URL(request.url);
  const driverId = url.searchParams.get("driverId") || undefined;

  try {
    const logs = await listDriverBattaLogs(driverId);
    return NextResponse.json({ ok: true, logs });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load driver batta logs" },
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
    const body = (await request.json()) as Partial<DriverBattaRecord>;
    if (!body.driver_id || !body.driver_name || !body.trip_date) {
      return NextResponse.json(
        { error: "driver_id, driver_name, and trip_date are required" },
        { status: 400 }
      );
    }

    const created = await createDriverBattaLog({
      driver_id: body.driver_id,
      driver_name: body.driver_name,
      trip_date: body.trip_date,
      vehicle_no: body.vehicle_no || "",
      ref_no: body.ref_no || null,
      destination: body.destination || null,
      batta_amount: Number(body.batta_amount) || 0,
      advance_amount: Number(body.advance_amount) || 0,
      notes: body.notes || null,
      payment_status: body.payment_status || "PENDING",
      paid_at: body.paid_at || null,
    });

    return NextResponse.json({ ok: true, log: created });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create batta log" },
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
    return NextResponse.json({ error: "id is required" }, { status: 400 });
  }

  try {
    const deleted = await deleteDriverBattaLog(id);
    if (!deleted) {
      return NextResponse.json({ error: "Log not found" }, { status: 404 });
    }
    return NextResponse.json({ ok: true, deletedId: id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete batta log" },
      { status: 500 }
    );
  }
}
