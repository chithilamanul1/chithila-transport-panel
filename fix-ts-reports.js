const fs = require('fs');

// 1. Fix AdminDashboard section type
const dashboardFile = 'src/components/AdminDashboard.tsx';
let dashboardContent = fs.readFileSync(dashboardFile, 'utf8');

dashboardContent = dashboardContent.replace(
  /"DISPATCH" \| "HIRES" \| "MONTHLY" \| "DRIVERS" \| "WHATSAPP" \| "GPS"/g,
  '"DISPATCH" | "HIRES" | "MONTHLY" | "DRIVERS" | "WHATSAPP" | "GPS" | "REPORTS"'
);

fs.writeFileSync(dashboardFile, dashboardContent, 'utf8');
console.log('Fixed AdminDashboard section type');

// 2. Fix pg.ts missing comma
const pgFile = 'src/lib/pg.ts';
let pgContent = fs.readFileSync(pgFile, 'utf8');

const oldPg = `      \`CREATE INDEX IF NOT EXISTS idx_gps_device_alerts_active ON gps_device_alerts (resolved, created_at DESC)\`
    
        // General GPS Events (like Traccar events: Ignition, Geofence, Overspeed)
        \`CREATE TABLE IF NOT EXISTS gps_events (`;

const newPg = `      \`CREATE INDEX IF NOT EXISTS idx_gps_device_alerts_active ON gps_device_alerts (resolved, created_at DESC)\`,
    
        // General GPS Events (like Traccar events: Ignition, Geofence, Overspeed)
        \`CREATE TABLE IF NOT EXISTS gps_events (`;

if (pgContent.includes(oldPg)) {
  pgContent = pgContent.replace(oldPg, newPg);
  fs.writeFileSync(pgFile, pgContent, 'utf8');
  console.log('Fixed pg.ts missing comma');
} else {
  console.log('pg.ts regex failed');
}
