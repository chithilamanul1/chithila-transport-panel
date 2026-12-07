import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  createDriverDailyUpload,
  deleteDriverDailyUpload,
  getCompanySettings,
  listDriverDailyUploads,
  listPORequests,
} from "@/lib/db";
import { extractPoFromDocument } from "@/lib/invoiceExtractor";
import { runAutoMatch } from "@/lib/matcher";
import { sendDiscordAlert } from "@/lib/notify";
import { imagesToPdfBuffer, isImageFile } from "@/lib/pdf";
import { deleteStoredFile, saveStoredFile } from "@/lib/storage";
import { DOC_TYPES, type DocType } from "@/lib/types";

const MAX_FILE_BYTES = 25 * 1024 * 1024;

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const month = url.searchParams.get("month") || undefined;
  const status = (url.searchParams.get("status") || "ALL") as
    | "UNMATCHED"
    | "MATCHED"
    | "SUBMITTED"
    | "ALL";

  const logs = await listDriverDailyUploads({
    month,
    driverId: user.role === "DRIVER" ? user.id : undefined,
    status,
  });

  return NextResponse.json({ uploads: logs });
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const tripDate =
      String(formData.get("tripDate") || "").trim() ||
      new Date().toISOString().slice(0, 10);
    const vehicleNo =
      String(formData.get("vehicleNo") || user.assigned_vehicle || "")
        .trim()
        .toUpperCase() || "UNSPECIFIED";
    const docTypeRaw = String(formData.get("docType") || "OTHER");
    const docType: DocType = DOC_TYPES.some((d) => d.value === docTypeRaw)
      ? (docTypeRaw as DocType)
      : "OTHER";
    const customLabel = String(formData.get("customLabel") || "").trim() || null;
    const explicitPoNumber = String(formData.get("poNumber") || "")
      .trim()
      .replace(/^po[\s.:#-]*/i, "")
      .trim();
    let notes = String(formData.get("notes") || "").trim();
    const convertImagesToPdf = formData.get("convertToPdf") !== "false";
    const tripStartedAt = String(formData.get("tripStartedAt") || "").trim() || null;
    const tripFinishedAt = String(formData.get("tripFinishedAt") || "").trim() || null;
    const waitingHours = formData.get("waitingHours") ? Number(formData.get("waitingHours")) : null;
    const battaAmount = formData.get("battaAmount") ? Number(formData.get("battaAmount")) : null;
    const advanceAmount = formData.get("advanceAmount") ? Number(formData.get("advanceAmount")) : null;

    const files = formData
      .getAll("files")
      .filter((entry): entry is File => entry instanceof File && entry.size > 0);

    if (!files.length) {
      return NextResponse.json(
        { error: "Please scan or select at least one photo or PDF." },
        { status: 400 }
      );
    }

    for (const file of files) {
      if (file.size > MAX_FILE_BYTES) {
        return NextResponse.json(
          { error: `File "${file.name}" exceeds 25MB limit.` },
          { status: 400 }
        );
      }
    }

    const imageEntries: Array<{ buffer: Buffer; mimeType: string; fileName: string }> = [];
    const directFiles: Array<{ buffer: Buffer; mimeType: string; fileName: string }> = [];
    let detectedInvoicePo = explicitPoNumber;

    const settings = docType === "INVOICE" && !detectedInvoicePo ? await getCompanySettings() : null;
    const openPOs = docType === "INVOICE" && !detectedInvoicePo ? await listPORequests({ status: "OPEN" }) : [];

    for (const file of files) {
      const buf = Buffer.from(await file.arrayBuffer());
      const mime = file.type || "application/octet-stream";
      if (!detectedInvoicePo && docType === "INVOICE" && settings) {
        const extracted = await extractPoFromDocument({
          fileName: file.name,
          mimeType: mime,
          buffer: buf,
          openPOs,
          model: settings.openrouter_model,
          aiEnabled: settings.ai_enabled,
        });
        if (extracted.poNumber) {
          detectedInvoicePo = extracted.poNumber;
        }
      }
      if (convertImagesToPdf && isImageFile(mime, file.name)) {
        imageEntries.push({ buffer: buf, mimeType: mime, fileName: file.name });
      } else {
        directFiles.push({ buffer: buf, mimeType: mime, fileName: file.name });
      }
    }

    if (detectedInvoicePo && !notes.includes(detectedInvoicePo)) {
      notes = notes ? `${notes} (PO ${detectedInvoicePo})` : `PO ${detectedInvoicePo}`;
    }

    const createdUploads = [];

    // Bundle all scanned image pages into one clean PDF automatically (replaces CamScanner!)
    if (imageEntries.length > 0) {
      const pdfBuffer = await imagesToPdfBuffer(imageEntries);
      const timeTag = new Date().toISOString().slice(11, 16).replace(":", "");
      const safePlate = vehicleNo.replace(/[^A-Z0-9-]/g, "");
      const pdfName = `Scan_${tripDate}_${safePlate}_${docType}_${timeTag}.pdf`;

      const stored = await saveStoredFile({
        folder: "uploads",
        poNumber: `daily-${tripDate}`,
        fileName: pdfName,
        buffer: pdfBuffer,
        contentType: "application/pdf",
      });

      const rec = await createDriverDailyUpload({
        trip_date: tripDate,
        driver_id: user.id === "env-admin" ? null : user.id,
        driver_name: user.full_name,
        vehicle_no: vehicleNo,
        doc_type: docType,
        custom_label: customLabel,
        file_name: pdfName,
        mime_type: "application/pdf",
        file_size: pdfBuffer.length,
        storage_path: stored.storagePath,
        file_url: stored.fileUrl,
        notes,
        trip_started_at: tripStartedAt,
        trip_finished_at: tripFinishedAt,
        waiting_hours: waitingHours,
        batta_amount: battaAmount,
        advance_amount: advanceAmount,
      });
      createdUploads.push(rec);
    }

    for (const df of directFiles) {
      const stored = await saveStoredFile({
        folder: "uploads",
        poNumber: `daily-${tripDate}`,
        fileName: df.fileName,
        buffer: df.buffer,
        contentType: df.mimeType,
      });
      const rec = await createDriverDailyUpload({
        trip_date: tripDate,
        driver_id: user.id === "env-admin" ? null : user.id,
        driver_name: user.full_name,
        vehicle_no: vehicleNo,
        doc_type: docType,
        custom_label: customLabel,
        file_name: df.fileName,
        mime_type: df.mimeType,
        file_size: df.buffer.length,
        storage_path: stored.storagePath,
        file_url: stored.fileUrl,
        notes,
        trip_started_at: tripStartedAt,
        trip_finished_at: tripFinishedAt,
        waiting_hours: waitingHours,
        batta_amount: battaAmount,
        advance_amount: advanceAmount,
      });
      createdUploads.push(rec);
    }

    // Attempt immediate auto-match if the Hayleys PO email is already in the system
    const matchStats = await runAutoMatch(tripDate.slice(0, 7)).catch(() => ({
      checked: 0,
      matched: 0,
      stillUnmatched: createdUploads.length,
    }));

    await sendDiscordAlert({
      title: `Daily Driver Scan Uploaded (${vehicleNo})`,
      description: `**${user.full_name}** uploaded ${createdUploads.length} PDF(s) for **${tripDate}** (${docType}).`,
      color: matchStats.matched > 0 ? 0x059669 : 0x2563eb,
      fields: [
        { name: "Auto-Matched to PO", value: String(matchStats.matched), inline: true },
        { name: "Files", value: createdUploads.map((c) => c.file_name).join(", ") },
      ],
    });

    return NextResponse.json({
      ok: true,
      uploads: createdUploads,
      matchStats,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Daily upload failed" },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const id = new URL(request.url).searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "id parameter is required" }, { status: 400 });
  }

  const removed = await deleteDriverDailyUpload(id);
  if (!removed) {
    return NextResponse.json({ error: "Upload not found" }, { status: 404 });
  }
  await deleteStoredFile(removed.storage_path).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
