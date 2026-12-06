import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  getCompanySettings,
  listDriverDailyUploads,
  listPORequests,
  listSubmissionLogs,
  listTripHires,
  listWhatsAppLogs,
  lookupByReferenceNumber,
} from "@/lib/db";
import { buildRefBookLedgerCsv } from "@/lib/exportCsv";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const url = new URL(request.url);
  const format = (url.searchParams.get("format") || "json").toLowerCase();
  const dateTag = new Date().toISOString().slice(0, 10);

  if (format === "csv") {
    const bundles = await lookupByReferenceNumber("");
    const csv = buildRefBookLedgerCsv(bundles);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="chithila-ref-book-${dateTag}.csv"`,
      },
    });
  }

  const [
    settings,
    tripHires,
    poRequests,
    driverDailyUploads,
    submissionLogs,
    whatsappLogs,
  ] = await Promise.all([
    getCompanySettings(),
    listTripHires("ALL"),
    listPORequests({ status: "ALL" }),
    listDriverDailyUploads({ status: "ALL" }),
    listSubmissionLogs(500),
    listWhatsAppLogs(500),
  ]);

  const snapshot = {
    exportedAt: new Date().toISOString(),
    exportedBy: user.full_name,
    counts: {
      tripHires: tripHires.length,
      poRequests: poRequests.length,
      driverDailyUploads: driverDailyUploads.length,
      submissionLogs: submissionLogs.length,
      whatsappLogs: whatsappLogs.length,
    },
    companySettings: settings,
    tripHires,
    poRequests,
    driverDailyUploads,
    submissionLogs,
    whatsappLogs,
  };

  return new NextResponse(JSON.stringify(snapshot, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="chithila-full-backup-${dateTag}.json"`,
    },
  });
}
