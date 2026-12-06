import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { listPORequests } from "@/lib/db";
import { buildPOBillingCsv } from "@/lib/exportCsv";
import { filterPORequests, type POFilterParams } from "@/lib/poFilters";
import type { POStatus, PaymentStatus } from "@/lib/types";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const url = new URL(request.url);
  const status = (url.searchParams.get("status") || "ALL") as POStatus | "OPEN" | "ALL";
  const search = url.searchParams.get("search") || "";
  const vehicle = url.searchParams.get("vehicle") || "ALL";
  const source = (url.searchParams.get("source") || "ALL") as POFilterParams["source"];
  const docs = (url.searchParams.get("docs") || "ALL") as POFilterParams["docs"];
  const payment = (url.searchParams.get("payment") || "ALL") as "ALL" | PaymentStatus;
  const dateFrom = url.searchParams.get("dateFrom") || "";
  const dateTo = url.searchParams.get("dateTo") || "";
  const month = url.searchParams.get("month") || "ALL";

  const all = await listPORequests({ status, search });
  const filtered = filterPORequests(all, {
    vehicle,
    source,
    docs,
    payment,
    dateFrom,
    dateTo,
    month,
  });

  const csv = buildPOBillingCsv(filtered);
  const tag =
    month && month !== "ALL"
      ? month
      : dateFrom || dateTo
        ? `${dateFrom || "start"}_to_${dateTo || "today"}`
        : new Date().toISOString().slice(0, 10);
  const filename = `chithila-po-billing-${tag}.csv`;

  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
