const fs = require('fs');
let code = fs.readFileSync('src/lib/gps.ts', 'utf8');

// Add getGeofences function
const geofencesFunc = `
export async function getGeofences(): Promise<GpsGeofence[]> {
  const pg = getPgPool();
  if (pg) {
    try {
      const res = await pg.query(\`SELECT id, name, type as category, latitude, longitude, radius_meters as radius, description FROM gps_geofences ORDER BY created_at ASC\`);
      if (res.rows.length > 0) {
        return res.rows.map(r => ({
          id: r.id,
          name: r.name,
          category: r.category,
          latitude: r.latitude,
          longitude: r.longitude,
          radius: r.radius,
          description: r.description
        }));
      }
    } catch {}
  }
  return SRI_LANKA_GEOFENCES;
}
`;

code = code.replace(
  'export const SRI_LANKA_GEOFENCES: GpsGeofence[] = [',
  geofencesFunc + '\nexport const SRI_LANKA_GEOFENCES: GpsGeofence[] = ['
);

fs.writeFileSync('src/lib/gps.ts', code);
console.log('Added getGeofences function');