import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { listPORequests } from "@/lib/db";
import type { POStatus } from "@/lib/types";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const status = (url.searchParams.get("status") || "ALL") as POStatus | "OPEN" | "ALL";
  const search = url.searchParams.get("search") || "";
  const vehicle = url.searchParams.get("vehicle") || "";

  let items = await listPORequests({ status, search, vehicle });

  // Prioritize the driver's assigned lorry at the top when viewing on /driver
  if (user.role === "DRIVER" && user.assigned_vehicle) {
    const assigned = user.assigned_vehicle.toLowerCase();
    items = [...items].sort((a, b) => {
      const aMatch = a.vehicle_no.toLowerCase() === assigned ? 0 : 1;
      const bMatch = b.vehicle_no.toLowerCase() === assigned ? 0 : 1;
      return aMatch - bMatch;
    });
  }

  return NextResponse.json({ pos: items });
}
