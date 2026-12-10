const fs = require('fs');
const pgFile = 'src/lib/pg.ts';
let pgContent = fs.readFileSync(pgFile, 'utf8');

pgContent = pgContent.replace(
  /\`CREATE INDEX IF NOT EXISTS idx_gps_device_alerts_active ON gps_device_alerts \(resolved, created_at DESC\)\`[\s\n]*\/\/ General GPS Events/g,
  `\`CREATE INDEX IF NOT EXISTS idx_gps_device_alerts_active ON gps_device_alerts (resolved, created_at DESC)\`,\n\n        // General GPS Events`
);

fs.writeFileSync(pgFile, pgContent, 'utf8');
console.log('Fixed pg.ts');
