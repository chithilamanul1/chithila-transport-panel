const fs = require('fs');
const file = 'src/lib/pg.ts';
let content = fs.readFileSync(file, 'utf8');

const newTable = `
        // General GPS Events (like Traccar events: Ignition, Geofence, Overspeed)
        \`CREATE TABLE IF NOT EXISTS gps_events (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          vehicle_no TEXT NOT NULL,
          type TEXT NOT NULL,
          event_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          latitude DOUBLE PRECISION,
          longitude DOUBLE PRECISION,
          attributes JSONB DEFAULT '{}'::jsonb
        )\`,
        \`CREATE INDEX IF NOT EXISTS idx_gps_events_vehicle_time ON gps_events (vehicle_no, event_time DESC)\`
      ];`;

content = content.replace(/\];\s*for \(const stmt of statements\) \{/g, newTable + '\n\n      for (const stmt of statements) {');

fs.writeFileSync(file, content, 'utf8');
console.log('Added gps_events table schema');
