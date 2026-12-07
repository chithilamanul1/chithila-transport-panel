import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { ensureBookEntriesSeededOnce } from "@/lib/bookSeed";
import {
  createManualPORequest,
  getPORequestById,
  getPORequestByNumber,
  listPORequests,
  listTripHires,
} from "@/lib/db";
import { buildRefLookupBundles } from "@/lib/refMatcher";
import { matchHiresToPOs } from "@/lib/hireMatcher";
import {
  buildAndSavePoZip,
  normalizeDocType,
  persistPoUploadedFiles,
} from "@/lib/poFiles";
import type { DocType, POStatus, PaymentStatus } from "@/lib/types";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  if (user.role === "ADMIN") {
    await ensureBookEntriesSeededOnce().catch(() => undefined);
  }
  const status = (url.searchParams.get("status") || "ALL") as POStatus | "OPEN" | "ALL";
  const search = url.searchParams.get("search") || "";
  const vehicle = url.searchParams.get("vehicle") || "";

  let items = await listPORequests({ status, search, vehicle });
  const hires = await listTripHires("ALL");
  const bundles = buildRefLookupBundles(items, hires);

  // Prioritize the driver's assigned lorry at the top when viewing on /driver
  if (user.role === "DRIVER" && user.assigned_vehicle) {
    const assigned = user.assigned_vehicle.toLowerCase();
    items = [...items].sort((a, b) => {
      const aMatch = a.vehicle_no.toLowerCase() === assigned ? 0 : 1;
      const bMatch = b.vehicle_no.toLowerCase() === assigned ? 0 : 1;
      return aMatch - bMatch;
    });
  }

  return NextResponse.json({ pos: items, bundles });
}

function parseJsonArray<T>(raw: FormDataEntryValue | null): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(String(raw));
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Only Admin / Dispatch accounts can manually add PO records." },
      { status: 403 }
    );
  }

  try {
    const contentType = request.headers.get("content-type") || "";
    let poNumber = "";
    let vendor = "CHITHILA TRANSPORT";
    let vehicleNo = "";
    let refNo = "";
    let cusdecNo = "";
    let cusdecCloseOn = "";
    let containerNo = "";
    let vehicleSize = "";
    let sealNo = "";
    let transportRefNo = "";
    let notes = "";
    let fromEmail = "";
    let invoiceNumber = "";
    let invoiceAmount: number | null = null;
    let paymentStatus: PaymentStatus | undefined = undefined;
    let files: File[] = [];
    let defaultDocType: DocType = "INVOICE";
    let customLabel: string | null = null;
    let fileDocTypes: DocType[] = [];
    let fileCustomLabels: Array<string | null> = [];
    let convertToPdf = true;
    let cleanFileNames = true;
    let mergeIntoSinglePdf = false;
    let createZip = false;
    let markSubmitted = false;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      poNumber = String(formData.get("poNumber") || formData.get("po_number") || "");
      vendor = String(formData.get("vendor") || "CHITHILA TRANSPORT");
      vehicleNo = String(formData.get("vehicleNo") || formData.get("vehicle_no") || "");
      refNo = String(formData.get("refNo") || formData.get("ref_no") || "");
      cusdecNo = String(formData.get("cusdecNo") || formData.get("cusdec_no") || "");
      cusdecCloseOn = String(formData.get("cusdecCloseOn") || formData.get("cusdec_close_on") || "");
      containerNo = String(formData.get("containerNo") || formData.get("container_no") || "");
      vehicleSize = String(formData.get("vehicleSize") || formData.get("vehicle_size") || "");
      sealNo = String(formData.get("sealNo") || formData.get("seal_no") || "");
      transportRefNo = String(
        formData.get("transportRefNo") || formData.get("transport_ref_no") || ""
      );
      notes = String(formData.get("notes") || "");
      fromEmail = String(formData.get("fromEmail") || "");
      invoiceNumber = String(formData.get("invoiceNumber") || "");
      const amtRaw = String(formData.get("invoiceAmount") || "").trim();
      if (amtRaw && !Number.isNaN(Number(amtRaw))) invoiceAmount = Number(amtRaw);
      const payRaw = String(formData.get("paymentStatus") || "").trim();
      if (["UNBILLED", "INVOICED", "PAID"].includes(payRaw)) {
        paymentStatus = payRaw as PaymentStatus;
      }
      defaultDocType = normalizeDocType(formData.get("docType"), "INVOICE");
      customLabel = String(formData.get("customLabel") || "").trim() || null;
      fileDocTypes = parseJsonArray<DocType>(formData.get("fileDocTypes"));
      fileCustomLabels = parseJsonArray<string | null>(formData.get("fileCustomLabels"));
      convertToPdf = formData.get("convertToPdf") !== "false";
      cleanFileNames = formData.get("cleanFileNames") !== "false";
      mergeIntoSinglePdf = formData.get("mergeIntoSinglePdf") === "true";
      createZip = formData.get("createZip") === "true";
      markSubmitted = formData.get("markSubmitted") === "true";
      files = formData
        .getAll("files")
        .filter((f): f is File => f instanceof File && f.size > 0);
    } else {
      const body = (await request.json()) as Record<string, unknown>;
      poNumber = String(body.poNumber || body.po_number || "");
      vendor = String(body.vendor || "CHITHILA TRANSPORT");
      vehicleNo = String(body.vehicleNo || body.vehicle_no || "");
      refNo = String(body.refNo || body.ref_no || "");
      cusdecNo = String(body.cusdecNo || body.cusdec_no || "");
      cusdecCloseOn = String(body.cusdecCloseOn || body.cusdec_close_on || "");
      containerNo = String(body.containerNo || body.container_no || "");
      vehicleSize = String(body.vehicleSize || body.vehicle_size || "");
      sealNo = String(body.sealNo || body.seal_no || "");
      transportRefNo = String(body.transportRefNo || body.transport_ref_no || "");
      notes = String(body.notes || "");
      fromEmail = String(body.fromEmail || "");
      invoiceNumber = String(body.invoiceNumber || "");
      if (body.invoiceAmount !== undefined && body.invoiceAmount !== null && body.invoiceAmount !== "") {
        const n = Number(body.invoiceAmount);
        if (!Number.isNaN(n)) invoiceAmount = n;
      }
      if (body.paymentStatus && ["UNBILLED", "INVOICED", "PAID"].includes(String(body.paymentStatus))) {
        paymentStatus = String(body.paymentStatus) as PaymentStatus;
      }
    }

    const cleanPo = poNumber.trim().replace(/^po[\s.:#-]*/i, "").trim();
    if (!cleanPo) {
      return NextResponse.json({ error: "PO number is required." }, { status: 400 });
    }

    const existing = await getPORequestByNumber(cleanPo);
    if (existing) {
      return NextResponse.json(
        { error: `PO ${cleanPo} already exists on the dashboard.`, existingPo: existing },
        { status: 409 }
      );
    }

    const created = await createManualPORequest({
      po_number: cleanPo,
      vendor,
      vehicle_no: vehicleNo,
      ref_no: refNo,
      cusdec_no: cusdecNo,
      cusdec_close_on: cusdecCloseOn,
      container_no: containerNo,
      vehicle_size: vehicleSize,
      seal_no: sealNo,
      notes,
      from_email: fromEmail,
      invoice_number: invoiceNumber || null,
      invoice_amount: invoiceAmount,
      payment_status: paymentStatus,
      transport_ref_no: transportRefNo.trim() || null,
    });

    let uploadedCount = 0;
    let zipInfo: {
      zipFilename: string;
      zipUrl: string;
      zipSizeBytes: number;
      includedFiles: string[];
    } | null = null;

    if (files.length > 0) {
      const persisted = await persistPoUploadedFiles({
        po: created,
        files,
        defaultDocType,
        customLabel,
        fileDocTypes,
        fileCustomLabels,
        notes,
        convertToPdf,
        source: "ADMIN_PORTAL",
        uploadedById: user.id === "env-admin" ? null : user.id,
        uploadedByName: user.full_name,
      });
      uploadedCount = persisted.uploaded.length;

      if (createZip) {
        const zipped = await buildAndSavePoZip({
          poId: created.id,
          includeStaged: true,
          fallbackZipInputs: persisted.zipInputs,
          cleanFileNames,
          mergeIntoSinglePdf,
          markSubmitted,
          actorName: user.full_name,
          notes,
        });
        zipInfo = {
          zipFilename: zipped.zipFilename,
          zipUrl: zipped.zipUrl,
          zipSizeBytes: zipped.zipSizeBytes,
          includedFiles: zipped.includedFiles,
        };
      }
    }

    await matchHiresToPOs().catch(() => undefined);
    const finalPo = (await getPORequestById(created.id)) || created;

    return NextResponse.json(
      {
        ok: true,
        po: finalPo,
        uploadedCount,
        zip: zipInfo,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create manual PO" },
      { status: 500 }
    );
  }
}
