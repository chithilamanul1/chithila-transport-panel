const fs = require('fs');
let code = fs.readFileSync('src/lib/gps.ts', 'utf8');

// We need to import getCompanySettings and sendWhatsAppMessage if not already
if (!code.includes('sendWhatsAppMessage')) {
    code = code.replace(
        'import { getMongoDb, getPgPool } from "./db";',
        'import { getMongoDb, getPgPool, getCompanySettings } from "./db";\nimport { sendWhatsAppMessage } from "./notify";'
    );
}

// Patch upsertGpsPosition
const oldUpsert = `export async function upsertGpsPosition(
  data: Partial<GpsVehiclePosition> & { vehicle_no: string; latitude: number; longitude: number }
): Promise<GpsVehiclePosition> {
  const normPlate = data.vehicle_no.trim().toUpperCase();
  const speed = Number(data.speed || 0);
  const heading = Number(data.heading || 0);
  const ignition = Boolean(data.ignition ?? (speed > 0));
  const status: GpsVehicleStatus = !ignition ? "PARKED" : speed > 4 ? "MOVING" : "IDLE";
  const now = new Date().toISOString();
  const address = data.address || getNearestLandmark(data.latitude, data.longitude);`;

const newUpsert = `export async function upsertGpsPosition(
  data: Partial<GpsVehiclePosition> & { vehicle_no: string; latitude: number; longitude: number }
): Promise<GpsVehiclePosition> {
  const normPlate = data.vehicle_no.trim().toUpperCase();
  const speed = Number(data.speed || 0);
  const heading = Number(data.heading || 0);
  const ignition = Boolean(data.ignition ?? (speed > 0));
  const status: GpsVehicleStatus = !ignition ? "PARKED" : speed > 4 ? "MOVING" : "IDLE";
  const now = new Date().toISOString();
  
  // Geofence WhatsApp Notification Logic
  let oldAddress = "";
  const pg = getPgPool();
  if (pg) {
     try {
       const prevRes = await pg.query("SELECT address FROM gps_vehicle_positions WHERE vehicle_no = $1", [normPlate]);
       if (prevRes.rows.length > 0) {
          oldAddress = prevRes.rows[0].address || "";
       }
     } catch {}
  }

  const address = data.address || await getNearestLandmark(data.latitude, data.longitude);
  
  if (oldAddress && address && oldAddress !== address) {
     try {
       const settings = await getCompanySettings();
       const toNumbers = settings?.whatsapp_notify_numbers ? settings.whatsapp_notify_numbers.split(",").map((s: string) => s.trim()).filter(Boolean) : [];
       if (toNumbers.length > 0) {
          let msg = "";
          // Detect Entry or Exit
          if (address.includes("Sri Lanka Transit Corridor") || address.includes("Highway") || address.includes("Road")) {
             msg = \`\uD83D\uDE9A Vehicle \${normPlate} has LEFT \${oldAddress} and is now moving/in transit.\`;
          } else {
             msg = \`\uD83D\uDCCD Vehicle \${normPlate} has ENTERED \${address}.\`;
          }
          await sendWhatsAppMessage({ to: toNumbers, message: msg }).catch(() => {});
       }
     } catch {}
  }
`;

code = code.replace(oldUpsert, newUpsert);
code = code.replace(oldUpsert.replace(/\n/g, '\r\n'), newUpsert);

// also make getNearestLandmark async and use getGeofences
const oldLandmark = `export function getNearestLandmark(lat: number, lon: number): string {
  let closestName = "Sri Lanka Transit Corridor";
  let minDistance = Infinity;

  for (const gf of SRI_LANKA_GEOFENCES) {
    const d = Math.hypot(lat - gf.latitude, lon - gf.longitude);
    if (d < minDistance) {
      minDistance = d;
      closestName = \`\${gf.name} (\${gf.category})\`;
    }
  }

  if (minDistance < 0.015) {
    return closestName;
  }`;

const newLandmark = `export async function getNearestLandmark(lat: number, lon: number): Promise<string> {
  let closestName = "Sri Lanka Transit Corridor";
  let minDistance = Infinity;

  const geofences = await getGeofences();
  for (const gf of geofences) {
    const d = Math.hypot(lat - gf.latitude, lon - gf.longitude);
    const maxDegreeDist = (gf.radius || 1000) / 111000;
    if (d < minDistance) {
      minDistance = d;
      if (d < maxDegreeDist) {
        closestName = \`\${gf.name} (\${gf.category})\`;
      }
    }
  }

  if (minDistance !== Infinity && minDistance < 0.015) {
    return closestName;
  }`;

code = code.replace(oldLandmark, newLandmark);
code = code.replace(oldLandmark.replace(/\n/g, '\r\n'), newLandmark);

fs.writeFileSync('src/lib/gps.ts', code);
console.log('patched geofence logic');