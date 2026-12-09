import { getMongoDb } from "./mongo";
import { getPgPool } from "./pg";
import { getCompanySettings, listPORequests, listTripHires } from "./db";
import type {
  AksDeviceMapping,
  GpsDeviceAlert,
  GpsGeofence,
  GpsHistoryPoint,
  GpsVehiclePosition,
  GpsVehicleStatus,
} from "./types";

export const SRI_LANKA_GEOFENCES: GpsGeofence[] = [
  {
    id: "advantis-fz",
    name: "Advantis Free Zone (Katunayake)",
    category: "FREE_ZONE",
    latitude: 7.1818,
    longitude: 79.8885,
    radiusMeters: 800,
    description: "Main Hayleys / Advantis Free Zone Hub IPZ Katunayake",
  },
  {
    id: "bia-cargo",
    name: "BIA Colombo Airport Cargo",
    category: "PORT",
    latitude: 7.1808,
    longitude: 79.8841,
    radiusMeters: 1000,
    description: "Bandaranaike International Airport Cargo Terminal",
  },
  {
    id: "colombo-port",
    name: "Colombo Port (JCT / SAGT / CICT)",
    category: "PORT",
    latitude: 6.9497,
    longitude: 79.8524,
    radiusMeters: 1200,
    description: "Colombo Harbour container terminals & Customs Gate",
  },
  {
    id: "biyagama-epz",
    name: "Biyagama Export Processing Zone (EPZ)",
    category: "FREE_ZONE",
    latitude: 6.9535,
    longitude: 79.995,
    radiusMeters: 1500,
    description: "BOI Export Processing Zone Biyagama",
  },
  {
    id: "peliyagoda-hub",
    name: "Peliyagoda Logistics & E03 Interchange",
    category: "TERMINAL",
    latitude: 6.9642,
    longitude: 79.886,
    radiusMeters: 900,
    description: "Central expressway logistics junction & container yard",
  },
  {
    id: "seeduwa-hq",
    name: "Chithila Transport HQ (Seeduwa)",
    category: "OFFICE",
    latitude: 7.1278,
    longitude: 79.8845,
    radiusMeters: 400,
    description: "No. 20/A Amuna Road, Seeduwa Fleet Depot",
  },
  {
    id: "kandy-terminal",
    name: "Kandy Logistics Depot (Peradeniya)",
    category: "TERMINAL",
    latitude: 7.265,
    longitude: 80.598,
    radiusMeters: 1000,
    description: "Central Province transport reception yard",
  },
];

// Sri Lanka transit waypoints for realistic simulation along E03 Expressway & Port Corridor
const SIMULATION_CORRIDORS: Record<
  string,
  {
    driver: string;
    waypoints: Array<{ lat: number; lon: number; speed: number; heading: number; ignition: boolean }>;
  }
> = {
  "DAC-1694": {
    driver: "Kasun",
    waypoints: [
      { lat: 6.958, lon: 79.865, speed: 42, heading: 15, ignition: true },
      { lat: 6.972, lon: 79.878, speed: 58, heading: 25, ignition: true },
      { lat: 7.025, lon: 79.892, speed: 72, heading: 10, ignition: true },
      { lat: 7.095, lon: 79.889, speed: 68, heading: 355, ignition: true },
      { lat: 7.155, lon: 79.886, speed: 55, heading: 5, ignition: true },
      { lat: 7.1818, lon: 79.8885, speed: 12, heading: 70, ignition: true }, // Advantis FZ
      { lat: 7.182, lon: 79.889, speed: 0, heading: 90, ignition: false }, // Parked at dock
    ],
  },
  "41-4239": {
    driver: "Nimal",
    waypoints: [
      { lat: 7.1818, lon: 79.8885, speed: 0, heading: 180, ignition: false },
      { lat: 7.152, lon: 79.886, speed: 48, heading: 185, ignition: true },
      { lat: 7.095, lon: 79.889, speed: 70, heading: 175, ignition: true },
      { lat: 7.025, lon: 79.892, speed: 65, heading: 180, ignition: true },
      { lat: 6.9642, lon: 79.886, speed: 38, heading: 140, ignition: true }, // Peliyagoda
      { lat: 6.9535, lon: 79.995, speed: 32, heading: 100, ignition: true }, // Biyagama EPZ
      { lat: 6.954, lon: 79.996, speed: 0, heading: 90, ignition: true }, // Idle
    ],
  },
  "DAF-5521": {
    driver: "Sunil",
    waypoints: [
      { lat: 6.9497, lon: 79.8524, speed: 0, heading: 220, ignition: false }, // Colombo Port JCT
      { lat: 6.952, lon: 79.858, speed: 18, heading: 45, ignition: true },
      { lat: 6.9642, lon: 79.886, speed: 45, heading: 30, ignition: true }, // Peliyagoda
      { lat: 7.045, lon: 79.891, speed: 62, heading: 5, ignition: true },
      { lat: 7.1278, lon: 79.8845, speed: 20, heading: 350, ignition: true }, // Seeduwa
    ],
  },
  "WP LY-8820": {
    driver: "Chaminda",
    waypoints: [
      { lat: 7.1278, lon: 79.8845, speed: 0, heading: 0, ignition: false }, // Parked at Seeduwa HQ
      { lat: 7.135, lon: 79.884, speed: 35, heading: 10, ignition: true },
      { lat: 7.165, lon: 79.882, speed: 50, heading: 355, ignition: true },
      { lat: 7.1808, lon: 79.8841, speed: 15, heading: 40, ignition: true }, // BIA Cargo
    ],
  },
  "WP DAD-3312": {
    driver: "Samantha",
    waypoints: [
      { lat: 6.9497, lon: 79.8524, speed: 0, heading: 180, ignition: false }, // Colombo Port
    ],
  },
  "AK-89078": {
    driver: "Chithila Fleet",
    waypoints: [
      { lat: 7.101593, lon: 79.888493, speed: 0, heading: 225, ignition: false }, // Seeduwa / Muthuwadiya
      { lat: 7.1278, lon: 79.8845, speed: 28, heading: 350, ignition: true }, // Seeduwa HQ
      { lat: 7.1818, lon: 79.8885, speed: 45, heading: 10, ignition: true }, // Advantis FZ
    ],
  },
};

// In-memory cache for fast polling fallback
let memoryPositions: Map<string, GpsVehiclePosition> = new Map();
let memoryHistory: Map<string, GpsHistoryPoint[]> = new Map();
let memoryAlerts: Map<string, GpsDeviceAlert> = new Map();
let lastDiscordAlertSent: Map<string, number> = new Map();
let simStepIndex = 0;

export const DEFAULT_BUILTIN_MAPPINGS: AksDeviceMapping[] = [
  { device_id: "9210089078", vehicle_no: "AK-89078", driver_name: "Chithila Fleet" },
  { device_id: "9210089849", vehicle_no: "AK-89078", driver_name: "Chithila Fleet" },
  { device_id: "AK-89078", vehicle_no: "AK-89078", driver_name: "Chithila Fleet" },
];

/**
 * Parses AKS GPS device mappings from settings JSON string
 */
export function parseDeviceMappings(raw?: string): AksDeviceMapping[] {
  let list: AksDeviceMapping[] = [];
  if (raw?.trim()) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      // ignore
    }
  }
  // Merge with built-in mappings so AK-89078 & ST-901 / GT23 device IDs work seamlessly out of the box
  const merged = [...list];
  for (const def of DEFAULT_BUILTIN_MAPPINGS) {
    if (!merged.some((m) => m.device_id.trim().toLowerCase() === def.device_id.toLowerCase())) {
      merged.push(def);
    }
  }
  return merged;
}

/**
 * Returns all active vehicle positions with enriched driver & trip context
 */
export async function listGpsVehicles(): Promise<GpsVehiclePosition[]> {
  const settings = await getCompanySettings().catch(() => null);
  const pg = getPgPool();
  let vehicles: GpsVehiclePosition[] = [];

  if (pg) {
    try {
      const res = await pg.query<GpsVehiclePosition>(
        `SELECT id, vehicle_no, device_id, driver_name, latitude, longitude,
                speed::float, heading::float, altitude::float, ignition, battery::float,
                satellites, address, status, odometer::float, last_update,
                active_ref_no, active_po_number, metadata
         FROM gps_vehicle_positions
         ORDER BY vehicle_no ASC`
      );
      vehicles = res.rows;
    } catch {
      // Fall through to memory or seeding
    }
  } else {
    const mongo = await getMongoDb();
    if (mongo) {
      try {
        vehicles = await mongo
          .collection<GpsVehiclePosition>("gps_vehicle_positions")
          .find({})
          .sort({ vehicle_no: 1 })
          .toArray();
      } catch {
        // Fall through
      }
    }
  }

  // If no DB vehicles yet or simulation is active and few records, seed initial realistic fleet
  if (vehicles.length === 0) {
    if (memoryPositions.size === 0) {
      seedDefaultFleet();
    }
    vehicles = Array.from(memoryPositions.values());
  }

  // Enrich with current day active PO / Hire for that lorry
  const openPos = await listPORequests().catch(() => []);
  const hires = await listTripHires().catch(() => []);

  return vehicles.map((v) => {
    const normPlate = v.vehicle_no.trim().toUpperCase().replace(/\s+/g, "-");
    const activeHire = hires.find((h) => {
      const hPlate = h.vehicle_no?.trim().toUpperCase().replace(/\s+/g, "-");
      return hPlate && (hPlate === normPlate || hPlate.includes(normPlate) || normPlate.includes(hPlate));
    });
    const activePo = openPos.find((p) => {
      const pPlate = p.vehicle_no?.trim().toUpperCase().replace(/\s+/g, "-");
      return pPlate && (pPlate === normPlate || pPlate.includes(normPlate) || normPlate.includes(pPlate));
    });

    return {
      ...v,
      active_ref_no: v.active_ref_no || activeHire?.transport_ref_no || activePo?.transport_ref_no || null,
      active_po_number: v.active_po_number || activeHire?.matched_po_number || activePo?.po_number || null,
      driver_name: v.driver_name || activeHire?.driver_name || null,
    };
  });
}

/**
 * Seeds default realistic transport fleet positions along Sri Lanka routes
 */
function seedDefaultFleet() {
  const now = new Date().toISOString();
  const plates = Object.keys(SIMULATION_CORRIDORS);

  plates.forEach((plate, i) => {
    const corr = SIMULATION_CORRIDORS[plate];
    const pt = corr.waypoints[0];
    const status: GpsVehicleStatus = !pt.ignition ? "PARKED" : pt.speed > 5 ? "MOVING" : "IDLE";

    const pos: GpsVehiclePosition = {
      id: `gps-seed-${i + 1}`,
      vehicle_no: plate,
      device_id: `AKS-${868000000000000 + (i + 1) * 1234}`,
      driver_name: corr.driver,
      latitude: pt.lat,
      longitude: pt.lon,
      speed: pt.speed,
      heading: pt.heading,
      altitude: 12,
      ignition: pt.ignition,
      battery: 98 - i * 4,
      satellites: 14 + (i % 5),
      address: getNearestLandmark(pt.lat, pt.lon),
      status,
      odometer: 142000 + i * 18500,
      last_update: now,
      metadata: { source: "seed_simulation" },
    };
    memoryPositions.set(plate, pos);
  });
}

/**
 * Returns nearest Sri Lanka landmark name for coordinates
 */
export function getNearestLandmark(lat: number, lon: number): string {
  let closestName = "Sri Lanka Transit Corridor";
  let minDistance = Infinity;

  for (const gf of SRI_LANKA_GEOFENCES) {
    const d = Math.hypot(lat - gf.latitude, lon - gf.longitude);
    if (d < minDistance) {
      minDistance = d;
      closestName = `${gf.name} (${gf.category})`;
    }
  }

  if (minDistance < 0.015) {
    return closestName;
  }
  if (lat > 7.15 && lat < 7.22 && lon > 79.85 && lon < 79.92) {
    return "E03 Expressway / Katunayake Interchange";
  }
  if (lat > 6.98 && lat < 7.14 && lon > 79.86 && lon < 79.9) {
    return "Colombo-Negombo A3 Highway Corridor";
  }
  if (lat > 6.92 && lat < 6.97 && lon > 79.83 && lon < 79.88) {
    return "Colombo Port Road / Logistics Yard";
  }
  return closestName;
}

/**
 * Updates or creates a GPS vehicle position and saves to history trail
 */
export async function upsertGpsPosition(
  data: Partial<GpsVehiclePosition> & { vehicle_no: string; latitude: number; longitude: number }
): Promise<GpsVehiclePosition> {
  const normPlate = data.vehicle_no.trim().toUpperCase();
  const speed = Number(data.speed || 0);
  const heading = Number(data.heading || 0);
  const ignition = Boolean(data.ignition ?? (speed > 0));
  const status: GpsVehicleStatus = !ignition ? "PARKED" : speed > 4 ? "MOVING" : "IDLE";
  const now = new Date().toISOString();
  const address = data.address || getNearestLandmark(data.latitude, data.longitude);

  const fullRecord: GpsVehiclePosition = {
    id: data.id || `gps-${normPlate}`,
    vehicle_no: normPlate,
    device_id: data.device_id || `AKS-${normPlate}`,
    driver_name: data.driver_name || null,
    latitude: data.latitude,
    longitude: data.longitude,
    speed,
    heading,
    altitude: data.altitude || 10,
    ignition,
    battery: data.battery ?? 100,
    satellites: data.satellites ?? 12,
    address,
    status,
    odometer: data.odometer,
    last_update: now,
    active_ref_no: data.active_ref_no || null,
    active_po_number: data.active_po_number || null,
    metadata: data.metadata || {},
  };

  // 1. Update memory cache
  memoryPositions.set(normPlate, fullRecord);

  // 2. Add to memory history
  const historyList = memoryHistory.get(normPlate) || [];
  historyList.unshift({
    vehicle_no: normPlate,
    latitude: data.latitude,
    longitude: data.longitude,
    speed,
    heading,
    ignition,
    recorded_at: now,
  });
  if (historyList.length > 200) historyList.pop();
  memoryHistory.set(normPlate, historyList);

  // 3. Persist to PostgreSQL if configured
  const pg = getPgPool();
  if (pg) {
    try {
      await pg.query(
        `INSERT INTO gps_vehicle_positions (
          vehicle_no, device_id, driver_name, latitude, longitude,
          speed, heading, altitude, ignition, battery, satellites,
          address, status, odometer, last_update, active_ref_no, active_po_number, metadata
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        ON CONFLICT (vehicle_no) DO UPDATE SET
          device_id = EXCLUDED.device_id,
          driver_name = COALESCE(EXCLUDED.driver_name, gps_vehicle_positions.driver_name),
          latitude = EXCLUDED.latitude,
          longitude = EXCLUDED.longitude,
          speed = EXCLUDED.speed,
          heading = EXCLUDED.heading,
          altitude = EXCLUDED.altitude,
          ignition = EXCLUDED.ignition,
          battery = EXCLUDED.battery,
          satellites = EXCLUDED.satellites,
          address = EXCLUDED.address,
          status = EXCLUDED.status,
          odometer = COALESCE(EXCLUDED.odometer, gps_vehicle_positions.odometer),
          last_update = EXCLUDED.last_update,
          metadata = EXCLUDED.metadata`,
        [
          normPlate,
          fullRecord.device_id,
          fullRecord.driver_name,
          fullRecord.latitude,
          fullRecord.longitude,
          fullRecord.speed,
          fullRecord.heading,
          fullRecord.altitude,
          fullRecord.ignition,
          fullRecord.battery,
          fullRecord.satellites,
          fullRecord.address,
          fullRecord.status,
          fullRecord.odometer,
          fullRecord.last_update,
          fullRecord.active_ref_no,
          fullRecord.active_po_number,
          JSON.stringify(fullRecord.metadata),
        ]
      );

      // Record point in history
      await pg.query(
        `INSERT INTO gps_history_points (vehicle_no, latitude, longitude, speed, heading, ignition, recorded_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [normPlate, data.latitude, data.longitude, speed, heading, ignition, now]
      );
    } catch (e) {
      console.warn("PostgreSQL GPS upsert error (fallback to memory):", e);
    }
  }

  return fullRecord;
}

/**
 * Returns historical route breadcrumbs for a lorry
 */
export async function getGpsHistory(vehicleNo: string, limit = 100): Promise<GpsHistoryPoint[]> {
  const normPlate = vehicleNo.trim().toUpperCase();
  const pg = getPgPool();

  if (pg) {
    try {
      const res = await pg.query<GpsHistoryPoint>(
        `SELECT latitude, longitude, speed::float, heading::float, ignition, recorded_at
         FROM gps_history_points
         WHERE vehicle_no = $1
         ORDER BY recorded_at DESC
         LIMIT $2`,
        [normPlate, limit]
      );
      if (res.rows.length > 0) {
        return res.rows;
      }
    } catch {
      // Fallback to memory
    }
  }

  return memoryHistory.get(normPlate) || [];
}

/**
 * Parses incoming AKS GPS HTTP webhook payloads (POST JSON / GET Query parameters)
 * Supports standard Chinese / European GPS protocols used in Sri Lanka (GT06, Concox, AKS, Traccar)
 */
export async function processAksGpsPayload(
  body: Record<string, unknown> | null,
  query: Record<string, string>
): Promise<{ ok: boolean; processed: number; vehicle?: string; error?: string }> {
  const settings = await getCompanySettings().catch(() => null);
  const mappings = parseDeviceMappings(settings?.aks_gps_device_mappings);

  // Extract candidate fields from body or query
  const rawImei = String(
    body?.imei ||
      body?.deviceId ||
      body?.device_id ||
      body?.id ||
      query?.imei ||
      query?.deviceId ||
      query?.device_id ||
      query?.id ||
      ""
  ).trim();

  const rawPlate = String(
    body?.vehicle_no ||
      body?.vehicleNo ||
      body?.plate ||
      query?.vehicle_no ||
      query?.vehicleNo ||
      query?.plate ||
      ""
  ).trim();

  // Resolve target lorry plate
  let vehicleNo = rawPlate;
  if (!vehicleNo && rawImei) {
    const found = mappings.find(
      (m) => m.device_id.trim().toLowerCase() === rawImei.toLowerCase()
    );
    if (found) {
      vehicleNo = found.vehicle_no;
    } else {
      // Check if IMEI contains the plate or use raw IMEI as identifier
      vehicleNo = rawImei;
    }
  }

  if (!vehicleNo) {
    return { ok: false, processed: 0, error: "Missing vehicle_no or device IMEI in payload" };
  }

  // Parse coordinates
  const lat = Number(
    body?.latitude ?? body?.lat ?? query?.latitude ?? query?.lat ?? 0
  );
  const lon = Number(
    body?.longitude ?? body?.lon ?? body?.lng ?? query?.longitude ?? query?.lon ?? query?.lng ?? 0
  );

  if (!lat || !lon || isNaN(lat) || isNaN(lon)) {
    return { ok: false, processed: 0, error: "Missing valid latitude/longitude" };
  }

  const speed = Number(body?.speed ?? query?.speed ?? 0);
  const heading = Number(body?.heading ?? body?.course ?? query?.heading ?? query?.course ?? 0);
  const ignition = Boolean(
    body?.ignition ||
      body?.acc === 1 ||
      body?.acc === "1" ||
      query?.ignition === "true" ||
      query?.acc === "1" ||
      speed > 0
  );
  const battery = Number(body?.battery ?? query?.battery ?? 100);
  const altitude = Number(body?.altitude ?? query?.altitude ?? 10);
  const satellites = Number(body?.satellites ?? query?.satellites ?? 12);

  const saved = await upsertGpsPosition({
    vehicle_no: vehicleNo,
    device_id: rawImei || `AKS-${vehicleNo}`,
    latitude: lat,
    longitude: lon,
    speed,
    heading,
    altitude,
    ignition,
    battery,
    satellites,
    metadata: { source: "aks_webhook", rawPayload: body || query },
  });

  // Check for hardware alarm flags in payload (e.g. power cut, low battery)
  const isPowerCut = Boolean(
    body?.power_cut ||
      query?.power_cut ||
      body?.alarm === "power_cut" ||
      query?.alarm === "power_cut" ||
      body?.status?.toString().toLowerCase().includes("power cut")
  );
  const isLowBat = battery > 0 && battery < 15;

  if (isPowerCut || isLowBat) {
    await triggerDeviceAlert({
      vehicle_no: vehicleNo,
      device_id: rawImei || saved.device_id,
      alert_type: isPowerCut ? "POWER_CUT" : "LOW_BATTERY",
      message: isPowerCut
        ? `Power cut detected on tracker ${rawImei || saved.device_id} (Vehicle: ${vehicleNo}). Operating on internal battery.`
        : `Critically low battery (${battery}%) on tracker ${rawImei || saved.device_id} (Vehicle: ${vehicleNo}).`,
      severity: "CRITICAL",
      last_seen: new Date().toISOString(),
    });
  }

  return { ok: true, processed: 1, vehicle: saved.vehicle_no };
}

/**
 * Sends a rich notification embed to the configured Discord Webhook
 */
export async function sendDiscordAlertMessage(payload: {
  title: string;
  description: string;
  color?: number;
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
}): Promise<boolean> {
  const settings = await getCompanySettings().catch(() => null);
  const webhookUrl =
    settings?.discord_webhook_url?.trim() || process.env.DISCORD_WEBHOOK_URL?.trim();
  if (!webhookUrl) return false;

  try {
    const res = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "Chithila Fleet Watchdog",
        avatar_url: "https://transport.seranex.lk/logo.png",
        embeds: [
          {
            title: payload.title,
            description: payload.description,
            color: payload.color ?? 0xe53e3e,
            fields: payload.fields ?? [],
            footer: { text: "Chithila Transport Fleet Guard • Dokploy VPS" },
            timestamp: new Date().toISOString(),
          },
        ],
      }),
    });
    return res.ok;
  } catch (err) {
    console.warn("Discord webhook delivery notice:", err instanceof Error ? err.message : err);
    return false;
  }
}

/**
 * Triggers a device alert, stores it, and sends a Discord alert if not throttled
 */
export async function triggerDeviceAlert(
  data: Omit<GpsDeviceAlert, "id" | "created_at" | "resolved">
): Promise<GpsDeviceAlert> {
  const alertId = `alert-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();
  const alert: GpsDeviceAlert = {
    ...data,
    id: alertId,
    created_at: now,
    resolved: false,
  };

  // Save to memory
  memoryAlerts.set(alert.id, alert);

  // Save to PostgreSQL if connected
  const pg = getPgPool();
  if (pg) {
    try {
      await pg.query(
        `INSERT INTO gps_device_alerts (id, vehicle_no, device_id, alert_type, message, severity, last_seen, created_at, resolved)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,FALSE)`,
        [
          alert.id,
          alert.vehicle_no,
          alert.device_id,
          alert.alert_type,
          alert.message,
          alert.severity,
          alert.last_seen,
          alert.created_at,
        ]
      );
    } catch (e) {
      console.warn("Postgres insert alert note:", e);
    }
  }

  // Throttle Discord notifications: send at most once per 30 minutes per device/type
  const throttleKey = `${alert.device_id}-${alert.alert_type}`;
  const lastSent = lastDiscordAlertSent.get(throttleKey) || 0;
  const THROTTLE_MS = 30 * 60 * 1000;

  if (Date.now() - lastSent > THROTTLE_MS) {
    lastDiscordAlertSent.set(throttleKey, Date.now());
    await sendDiscordAlertMessage({
      title: `🚨 [FLEET ALERT] ${alert.alert_type}: Vehicle ${alert.vehicle_no}`,
      description: alert.message,
      color: alert.severity === "CRITICAL" ? 0xe53e3e : 0xdd6b20,
      fields: [
        { name: "🚚 Vehicle", value: alert.vehicle_no, inline: true },
        { name: "📡 Device ID", value: alert.device_id, inline: true },
        { name: "⚠️ Severity", value: alert.severity, inline: true },
        { name: "🕒 Last Reported", value: new Date(alert.last_seen).toLocaleString("en-LK"), inline: true },
        { name: "🛠️ Action", value: "Inspect tracker power line, SIM credit balance, or call driver.", inline: false },
      ],
    });
  }

  return alert;
}

/**
 * Checks all fleet devices for failure / offline conditions (>25 min stale, low battery)
 */
export async function evaluateDeviceHealth(): Promise<GpsDeviceAlert[]> {
  const vehicles = await listGpsVehicles().catch(() => []);
  const nowMs = Date.now();
  const OFFLINE_THRESHOLD_MS = 25 * 60 * 1000; // 25 mins without ping
  const newAlerts: GpsDeviceAlert[] = [];

  for (const v of vehicles) {
    const lastUpdateMs = new Date(v.last_update).getTime();
    const staleMs = nowMs - lastUpdateMs;

    if (staleMs > OFFLINE_THRESHOLD_MS) {
      // Vehicle is offline / disconnected
      const alert = await triggerDeviceAlert({
        vehicle_no: v.vehicle_no,
        device_id: v.device_id,
        alert_type: "OFFLINE",
        message: `Device ${v.device_id} on vehicle ${v.vehicle_no} has been offline for ${Math.round(staleMs / 60000)} minutes.`,
        severity: "CRITICAL",
        last_seen: v.last_update,
      });
      newAlerts.push(alert);
    } else if (v.battery > 0 && v.battery < 20) {
      const alert = await triggerDeviceAlert({
        vehicle_no: v.vehicle_no,
        device_id: v.device_id,
        alert_type: "LOW_BATTERY",
        message: `Tracker battery is low (${v.battery}%) on vehicle ${v.vehicle_no}.`,
        severity: "WARNING",
        last_seen: v.last_update,
      });
      newAlerts.push(alert);
    }
  }

  return newAlerts;
}

/**
 * Lists all active (unresolved) device alerts
 */
export async function listActiveAlerts(): Promise<GpsDeviceAlert[]> {
  const pg = getPgPool();
  if (pg) {
    try {
      const res = await pg.query<GpsDeviceAlert>(
        `SELECT id, vehicle_no, device_id, alert_type, message, severity, last_seen, created_at, resolved
         FROM gps_device_alerts
         WHERE resolved = FALSE
         ORDER BY created_at DESC
         LIMIT 20`
      );
      if (res.rows.length > 0) return res.rows;
    } catch {
      // fallback
    }
  }
  return Array.from(memoryAlerts.values()).filter((a) => !a.resolved);
}

/**
 * Resolves a device alert by ID
 */
export async function resolveDeviceAlert(alertId: string): Promise<boolean> {
  const mem = memoryAlerts.get(alertId);
  if (mem) {
    mem.resolved = true;
  }
  const pg = getPgPool();
  if (pg) {
    try {
      await pg.query(`UPDATE gps_device_alerts SET resolved = TRUE WHERE id = $1`, [alertId]);
      return true;
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * Advances the simulation by 1 step for demo / offline vehicles
 */
export async function advanceSimulationStep(): Promise<GpsVehiclePosition[]> {
  simStepIndex++;
  const plates = Object.keys(SIMULATION_CORRIDORS);
  const updated: GpsVehiclePosition[] = [];

  for (const plate of plates) {
    const corr = SIMULATION_CORRIDORS[plate];
    const totalWp = corr.waypoints.length;
    const ptIndex = (simStepIndex + plates.indexOf(plate) * 2) % totalWp;
    const pt = corr.waypoints[ptIndex];

    const pos = await upsertGpsPosition({
      vehicle_no: plate,
      driver_name: corr.driver,
      latitude: pt.lat,
      longitude: pt.lon,
      speed: pt.speed,
      heading: pt.heading,
      ignition: pt.ignition,
      metadata: { source: "live_simulation", step: simStepIndex },
    });
    updated.push(pos);
  }

  return updated;
}
