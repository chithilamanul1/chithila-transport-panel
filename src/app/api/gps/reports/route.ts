import { NextResponse } from "next/server";
import { getPgPool } from "@/lib/pg";
import { getMongoDb } from "@/lib/mongo";
import type { GpsHistoryPoint, GpsTripReport, GpsStopReport, GpsEventReport } from "@/lib/types";

export const dynamic = "force-dynamic";

// Helper: Haversine distance
function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371; // km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const reportType = searchParams.get("type") || "combined";
    const vehicleNo = searchParams.get("device") || "";
    const fromStr = searchParams.get("from");
    const toStr = searchParams.get("to");

    if (!vehicleNo || !fromStr || !toStr) {
      return NextResponse.json(
        { ok: false, error: "Missing parameters. Need device, from, to." },
        { status: 400 }
      );
    }

        let points: GpsHistoryPoint[] = [];
    
    // Try MongoDB first (Primary)
    const mongo = await getMongoDb();
    if (mongo) {
      points = await mongo
        .collection<GpsHistoryPoint>("gps_history_points")
        .find({
          vehicle_no: vehicleNo,
          recorded_at: {
            $gte: new Date(fromStr).toISOString(),
            $lte: new Date(toStr + "T23:59:59.999Z").toISOString()
          }
        })
        .sort({ recorded_at: 1 })
        .toArray();
    } else {
      // Fallback to PostgreSQL
      const pg = getPgPool();
      if (pg) {
        const res = await pg.query<GpsHistoryPoint>(
          `SELECT latitude, longitude, speed::float, heading::float, ignition, recorded_at
           FROM gps_history_points
           WHERE vehicle_no = $1 AND recorded_at >= $2 AND recorded_at <= $3
           ORDER BY recorded_at ASC`,
          [vehicleNo, new Date(fromStr).toISOString(), new Date(toStr + "T23:59:59.999Z").toISOString()]
        );
        points = res.rows;
      }
    }

    let resultData: any = [];

    // 2. Process based on report type
    if (reportType === "positions") {
      resultData = points;
    } else if (reportType === "trips" || reportType === "stops" || reportType === "combined") {
      const trips: GpsTripReport[] = [];
      const stops: GpsStopReport[] = [];
      
      let isMoving = false;
      let currentTrip: Partial<GpsTripReport> | null = null;
      let currentStop: Partial<GpsStopReport> | null = null;
      let lastPt: GpsHistoryPoint | null = null;
      
      // Basic Logic: Speed > 2 = Moving. Stop = Speed <= 2.
      const SPEED_THRESHOLD = 2.0;

      for (const pt of points) {
        if (!lastPt) {
          lastPt = pt;
          if (pt.speed > SPEED_THRESHOLD) {
            isMoving = true;
            currentTrip = { vehicle_no: vehicleNo, start_time: pt.recorded_at, distance_km: 0, max_speed: pt.speed, average_speed: pt.speed, latitude: pt.latitude, longitude: pt.longitude } as any;
          } else {
            isMoving = false;
            currentStop = { vehicle_no: vehicleNo, start_time: pt.recorded_at, latitude: pt.latitude, longitude: pt.longitude };
          }
          continue;
        }

        const dist = calculateDistance(lastPt.latitude, lastPt.longitude, pt.latitude, pt.longitude);
        
        if (isMoving) {
          if (pt.speed <= SPEED_THRESHOLD && !pt.ignition) {
            // End Trip
            isMoving = false;
            if (currentTrip) {
              currentTrip.end_time = pt.recorded_at;
              currentTrip.duration_ms = new Date(pt.recorded_at).getTime() - new Date(currentTrip.start_time!).getTime();
              currentTrip.spent_fuel_l = (currentTrip.distance_km || 0) / 4; // 4km per liter approx
              if ((currentTrip.distance_km || 0) > 0.5) { // Filter micro-movements
                trips.push(currentTrip as GpsTripReport);
              }
            }
            // Start Stop
            currentStop = { vehicle_no: vehicleNo, start_time: pt.recorded_at, latitude: pt.latitude, longitude: pt.longitude };
          } else {
            // Continue Trip
            if (currentTrip) {
              currentTrip.distance_km = (currentTrip.distance_km || 0) + dist;
              if (pt.speed > (currentTrip.max_speed || 0)) currentTrip.max_speed = pt.speed;
            }
          }
        } else {
          if (pt.speed > SPEED_THRESHOLD) {
            // End Stop
            isMoving = true;
            if (currentStop) {
              currentStop.end_time = pt.recorded_at;
              currentStop.duration_ms = new Date(pt.recorded_at).getTime() - new Date(currentStop.start_time!).getTime();
              if (currentStop.duration_ms > 3 * 60 * 1000) { // Stops > 3 mins
                stops.push(currentStop as GpsStopReport);
              }
            }
            // Start Trip
            currentTrip = { vehicle_no: vehicleNo, start_time: pt.recorded_at, distance_km: 0, max_speed: pt.speed, average_speed: pt.speed, latitude: pt.latitude, longitude: pt.longitude } as any;
          }
        }
        lastPt = pt;
      }

      // Close open states at end of period
      if (currentTrip && !currentTrip.end_time && lastPt) {
         currentTrip.end_time = lastPt.recorded_at;
         currentTrip.duration_ms = new Date(lastPt.recorded_at).getTime() - new Date(currentTrip.start_time!).getTime();
         currentTrip.spent_fuel_l = (currentTrip.distance_km || 0) / 4;
         if ((currentTrip.distance_km || 0) > 0.5) trips.push(currentTrip as GpsTripReport);
      }
      if (currentStop && !currentStop.end_time && lastPt) {
         currentStop.end_time = lastPt.recorded_at;
         currentStop.duration_ms = new Date(lastPt.recorded_at).getTime() - new Date(currentStop.start_time!).getTime();
         if (currentStop.duration_ms > 3 * 60 * 1000) stops.push(currentStop as GpsStopReport);
      }

      if (reportType === "trips") resultData = trips;
      if (reportType === "stops") resultData = stops;
      if (reportType === "combined") resultData = { trips, stops, route: points };
      
    } else if (reportType === "events") {
      // Re-calculate events from history (Ignition ON/OFF)
      const events: GpsEventReport[] = [];
      let lastIgn = false;
      for (const pt of points) {
        if (pt.ignition !== lastIgn) {
          events.push({
            id: Math.random().toString(),
            vehicle_no: vehicleNo,
            event_time: pt.recorded_at,
            type: pt.ignition ? "IGNITION_ON" : "IGNITION_OFF",
            latitude: pt.latitude,
            longitude: pt.longitude,
            attributes: {}
          });
          lastIgn = pt.ignition;
        }
      }
      resultData = events;
    }

    return NextResponse.json({ ok: true, data: resultData });
  } catch (error: any) {
    console.error("GPS Reports API error:", error);
    return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
  }
}
