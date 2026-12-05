import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getCompanySettings, getPORequestByNumber, listPORequests } from "@/lib/db";
import { extractPoFromDocument } from "@/lib/invoiceExtractor";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!(file instanceof File) || file.size === 0) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const [openPOs, settings] = await Promise.all([
      listPORequests({ status: "ALL" }),
      getCompanySettings(),
    ]);

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await extractPoFromDocument({
      fileName: file.name,
      mimeType: file.type || "application/octet-stream",
      buffer,
      openPOs,
      model: settings.openrouter_model,
      aiEnabled: settings.ai_enabled,
    });

    const existingPo = result.poNumber
      ? await getPORequestByNumber(result.poNumber)
      : null;

    return NextResponse.json({
      ok: true,
      ...result,
      existingPo,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to inspect invoice" },
      { status: 500 }
    );
  }
}
