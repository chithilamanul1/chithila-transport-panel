const fs = require('fs');
let code = fs.readFileSync('src/lib/gps.ts', 'utf8');

const newCode = `export async function getGpsHistory(vehicleNo: string, limit = 100, targetDateStr?: string): Promise<GpsHistoryPoint[]> {
  const normPlate = vehicleNo.trim().toUpperCase();
  const pg = getPgPool();

  if (pg) {
    try {
      if (targetDateStr) {
        const startOfDay = new Date(\`\${targetDateStr}T00:00:00.000Z\`);
        const endOfDay = new Date(\`\${targetDateStr}T23:59:59.999Z\`);
        const res = await pg.query<GpsHistoryPoint>(
          \`SELECT latitude, longitude, speed::float, heading::float, ignition, recorded_at
           FROM gps_history_points
           WHERE vehicle_no = $1 AND recorded_at >= $2 AND recorded_at <= $3
           ORDER BY recorded_at ASC\`,
          [normPlate, startOfDay.toISOString(), endOfDay.toISOString()]
        );
        return res.rows;
      } else {
        const res = await pg.query<GpsHistoryPoint>(
          \`SELECT latitude, longitude, speed::float, heading::float, ignition, recorded_at
           FROM gps_history_points
           WHERE vehicle_no = $1
           ORDER BY recorded_at DESC
           LIMIT $2\`,
          [normPlate, limit]
        );
        if (res.rows.length > 0) {
          return res.rows;
        }
      }
    } catch {
      // Fallback to memory
    }
  }

  return memoryHistory.get(normPlate) || [];
}`;

// We will use regex to find the block
code = code.replace(
  /export async function getGpsHistory\(vehicleNo: string, limit = 100\): Promise<GpsHistoryPoint\[\]> \{[\s\S]*?return memoryHistory\.get\(normPlate\) \|\| \[\];\r?\n\}/,
  newCode
);

fs.writeFileSync('src/lib/gps.ts', code);
console.log('Fixed getGpsHistory signature');