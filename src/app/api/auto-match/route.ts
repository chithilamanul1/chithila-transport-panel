import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getPORequestById, listDriverDailyUploads } from "@/lib/db";
import { linkDailyUploadToPO, runAutoMatch } from "@/lib/matcher";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    month?: string;
    uploadId?: string;
    poId?: string;
  };

  // Manual link of a specific driver daily upload to a PO
  if (body.uploadId && body.poId) {
    const [uploads, po] = await Promise.all([
      listDriverDailyUploads({ status: "ALL" }),
      getPORequestById(body.poId),
    ]);
    const upload = uploads.find((u) => u.id === body.uploadId);
    if (!upload || !po) {
      return NextResponse.json({ error: "Upload or PO not found" }, { status: 404 });
    }
    await linkDailyUploadToPO(upload, po, `Manually linked by ${user.full_name}`);
    return NextResponse.json({ ok: true, mode: "manual", poNumber: po.po_number });
  }

  const result = await runAutoMatch(body.month);
  return NextResponse.json({ ok: true, mode: "auto", ...result });
}
