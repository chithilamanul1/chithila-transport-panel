const fs = require('fs');
let code = fs.readFileSync('src/components/GpsFleetPanel.tsx', 'utf8');

code = code.replace(
  '{/* Geofence Hubs Overview Strip */}\n      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">',
  '{/* Geofence Hubs Overview Strip */}\n      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm max-lg:hidden">'
);
// Fallback if line endings differ
code = code.replace(
  '{/* Geofence Hubs Overview Strip */}\r\n      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">',
  '{/* Geofence Hubs Overview Strip */}\r\n      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm max-lg:hidden">'
);

fs.writeFileSync('src/components/GpsFleetPanel.tsx', code);
console.log('Fixed Geofence Strip visibility on mobile.');