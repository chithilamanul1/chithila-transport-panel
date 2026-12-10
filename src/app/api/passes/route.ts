import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { createAirforcePass, listAirforcePasses, logAudit } from "@/lib/db";
import { generateAirForcePassPdf } from "@/lib/airforcePassPdf";
import { saveStoredFile } from "@/lib/storage";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
  }

  try {
    const passes = await listAirforcePasses(200);
    return NextResponse.json({ success: true, passes });
  } catch (err) {
    console.error("GET /api/passes error:", err);
    return NextResponse.json({ error: "Failed to load passes" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { driverName, driverIdCard, vehicleNumber, driverPhone, visitDate, notes } = body || {};

    if (!driverName?.trim() || !driverIdCard?.trim() || !vehicleNumber?.trim() || !visitDate?.trim()) {
      return NextResponse.json(
        { error: "Driver Name, Driver ID Card, Vehicle Number, and Visit Date are required." },
        { status: 400 }
      );
    }

    const cleanDate = visitDate.trim();
    const cleanVehicle = vehicleNumber.trim().toUpperCase();
    const cleanDriver = driverName.trim();
    const cleanId = driverIdCard.trim().toUpperCase();
    const cleanPhone = (driverPhone || "").trim();

    const shortDigits = cleanVehicle.replace(/[^a-zA-Z0-9]/g, "").slice(-4) || "0000";
    const dateCompact = cleanDate.replace(/-/g, "");
    const passRef = `AF-${dateCompact}-${shortDigits}`;

    // 1. Generate PDF on server using private signature and logo
    const { buffer, fileName } = await generateAirForcePassPdf({
      passRef,
      driverName: cleanDriver,
      driverIdCard: cleanId,
      vehicleNumber: cleanVehicle,
      driverPhone: cleanPhone,
      visitDate: cleanDate,
    });

    // 2. Save PDF file into persistent storage
    const { storagePath, fileUrl } = await saveStoredFile({
      folder: "passes",
      poNumber: cleanVehicle,
      fileName,
      buffer,
      contentType: "application/pdf",
    });

    // 3. Create database record
    const pass = await createAirforcePass({
      pass_ref: passRef,
      driver_name: cleanDriver,
      driver_id_card: cleanId,
      vehicle_number: cleanVehicle,
      driver_phone: cleanPhone || null,
      visit_date: cleanDate,
      status: "PDF_READY",
      pdf_path: storagePath,
      pdf_filename: fileName,
      email_to: "passofficebia@gmail.com",
      email_subject: "Day pass Approvel",
      created_by: user.full_name || user.username,
      approved_by: user.full_name || user.username,
      notes: (notes || "").trim() || null,
    });

    // 4. Record immutable audit log
    await logAudit({
      actor_id: user.id,
      actor_name: user.full_name,
      action: "PASS_CREATED",
      target_type: "AIRFORCE_PASS",
      target_id: pass.id,
      metadata: {
        passRef,
        driverName: cleanDriver,
        driverIdCard: cleanId,
        vehicleNumber: cleanVehicle,
        visitDate: cleanDate,
        fileName,
      },
      channel: "WEB",
    });

    return NextResponse.json({
      success: true,
      pass,
      fileUrl,
      downloadUrl: `/api/passes/${pass.id}/download`,
    });
  } catch (err) {
    console.error("POST /api/passes error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create pass" },
      { status: 500 }
    );
  }
}
