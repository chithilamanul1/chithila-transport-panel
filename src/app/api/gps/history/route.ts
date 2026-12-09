import { NextResponse } from "next/server";
import { getGpsHistory } from "@/lib/gps";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const vehicleNo = searchParams.get("vehicleNo") || "";
    const dateStr = searchParams.get("date"); // YYYY-MM-DD
    const limitParam = parseInt(searchParams.get("limit") || "100", 10);
    const limit = isNaN(limitParam) ? 100 : Math.min(Math.max(limitParam, 5), 5000);

    if (!vehicleNo) {
      return NextResponse.json(
        { ok: false, error: "Missing required query parameter: vehicleNo" },
        { status: 400 }
      );
    }

    const points = await getGpsHistory(vehicleNo, limit, dateStr || undefined);

    return NextResponse.json({
      ok: true,
      vehicleNo,
      date: dateStr || "recent",
      count: points.length,
      points,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error("GPS History API GET error:", error);
    return NextResponse.json(
      { ok: false, error: error?.message || "Failed to load GPS history points" },
      { status: 500 }
    );
  }
}