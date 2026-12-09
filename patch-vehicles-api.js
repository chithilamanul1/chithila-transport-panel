const fs = require('fs');
let code = fs.readFileSync('src/app/api/gps/vehicles/route.ts', 'utf8');

code = code.replace(
  'SRI_LANKA_GEOFENCES,',
  'getGeofences,'
);

code = code.replace(
  'geofences: SRI_LANKA_GEOFENCES,',
  'geofences: await getGeofences(),'
);

fs.writeFileSync('src/app/api/gps/vehicles/route.ts', code);
console.log('vehicles api updated');