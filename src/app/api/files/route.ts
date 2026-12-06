import path from "node:path";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { readStoredFile } from "@/lib/storage";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const filePath = url.searchParams.get("path");
  const download = url.searchParams.get("download") === "1";

  if (!filePath || filePath.includes("..")) {
    return NextResponse.json({ error: "Invalid file path" }, { status: 400 });
  }

  try {
    const buffer = await readStoredFile(filePath);
    const filename = path.posix
      .basename(filePath.replace(/\\/g, "/"))
      .replace(/["\r\n]/g, "_");
    const lower = filename.toLowerCase();

    let contentType = "application/octet-stream";
    if (lower.endsWith(".zip")) contentType = "application/zip";
    else if (lower.endsWith(".pdf")) contentType = "application/pdf";
    else if (lower.endsWith(".png")) contentType = "image/png";
    else if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) contentType = "image/jpeg";
    else if (lower.endsWith(".webp")) contentType = "image/webp";

    const disposition = download || lower.endsWith(".zip") ? "attachment" : "inline";

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `${disposition}; filename="${filename}"`,
        "Content-Length": String(buffer.length),
      },
    });
  } catch {
    return NextResponse.json(
      { error: "File not found. If this file was uploaded before persistent database storage was enabled, please re-upload it once." },
      { status: 404 }
    );
  }
}
