import { NextResponse } from "next/server";
import { getCompanySettings } from "@/lib/db";
import {
  advanceSimulationStep,
  listGpsVehicles,
  parseDeviceMappings,
  SRI_LANKA_GEOFENCES,
  upsertGpsPosition,
} from "@/lib/gps";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [vehicles, settings] = await Promise.all([
      listGpsVehicles(),
      getCompanySettings().catch(() => null),
    ]);

    const deviceMappings = parseDeviceMappings(settings?.aks_gps_device_mappings);

    return NextResponse.json({
      ok: true,
      vehicles,
      geofences: SRI_LANKA_GEOFENCES,
      settings: {
        aks_gps_enabled: settings?.aks_gps_enabled ?? true,
        aks_gps_api_url: settings?.aks_gps_api_url || "",
        aks_gps_account: settings?.aks_gps_account || "AK-89078",
        device_mappings: deviceMappings,
        gps_simulation_enabled: settings?.gps_simulation_enabled ?? false,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error("GPS Vehicles API GET error:", error);
    return NextResponse.json(
      { ok: false, error: error?.message || "Failed to load GPS fleet positions" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "").toLowerCase();

    if (action === "simulate" || action === "tick") {
      const updatedVehicles = await advanceSimulationStep();
      return NextResponse.json({
        ok: true,
        action: "simulated",
        vehicles: updatedVehicles,
        timestamp: new Date().toISOString(),
      });
    }

    const vehiclePlate = String(body.vehicleNo || body.vehicle_no || "");
    if (!vehiclePlate || typeof body.latitude !== "number" || typeof body.longitude !== "number") {
      return NextResponse.json(
        { ok: false, error: "Missing required fields: vehicle_no / vehicleNo, latitude, longitude" },
        { status: 400 }
      );
    }

    const saved = await upsertGpsPosition({
      vehicle_no: vehiclePlate,
      device_id: body.device_id ? String(body.device_id) : (body.deviceId ? String(body.deviceId) : undefined),
      latitude: Number(body.latitude),
      longitude: Number(body.longitude),
      speed: Number(body.speed || 0),
      heading: Number(body.heading || 0),
      status: body.status || "IDLE",
      driver_name: body.driver_name ? String(body.driver_name) : (body.driverName ? String(body.driverName) : undefined),
      battery: typeof body.battery === "number" ? body.battery : (typeof body.batteryLevel === "number" ? body.batteryLevel : 100),
      ignition: typeof body.ignition === "boolean" ? body.ignition : (body.speed || 0) > 0,
      odometer: typeof body.odometer === "number" ? body.odometer : (typeof body.odometerKm === "number" ? body.odometerKm : undefined),
      metadata: { source: "manual_api" },
    });

    return NextResponse.json({
      ok: true,
      vehicle: saved,
      timestamp: new Date().toISOString(),
    });
  } catch (error: any) {
    console.error("GPS Vehicles API POST error:", error);
    return NextResponse.json(
      { ok: false, error: error?.message || "Failed to update GPS vehicle position" },
      { status: 500 }
    );
  }
}
