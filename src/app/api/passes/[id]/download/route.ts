import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getAirforcePassById } from "@/lib/db";
import { readStoredFile } from "@/lib/storage";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
  }

  const { id } = await params;
  const pass = await getAirforcePassById(id);
  if (!pass || !pass.pdf_path) {
    return NextResponse.json({ error: "Pass PDF not found." }, { status: 404 });
  }

  try {
    const pdfBuffer = await readStoredFile(pass.pdf_path);
    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${pass.pdf_filename || "airforce_pass.pdf"}"`,
        "Content-Length": String(pdfBuffer.length),
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (err) {
    console.error(`Failed to read pass PDF for ${id}:`, err);
    return NextResponse.json({ error: "Failed to load PDF file." }, { status: 500 });
  }
}
