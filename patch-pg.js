const fs = require('fs');
let code = fs.readFileSync('src/lib/pg.ts', 'utf8');

const geofenceTable = `      // User-defined Geofences
      \`CREATE TABLE IF NOT EXISTS gps_geofences (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'FREE_ZONE',
        latitude DOUBLE PRECISION NOT NULL,
        longitude DOUBLE PRECISION NOT NULL,
        radius_meters INTEGER NOT NULL DEFAULT 1000,
        description TEXT DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )\`,`;

code = code.replace(
  '// GPS Device Offline & Failure Alerts',
  geofenceTable + '\n\n      // GPS Device Offline & Failure Alerts'
);

fs.writeFileSync('src/lib/pg.ts', code);
console.log('Added gps_geofences table to pg.ts');