const fs = require('fs');
const file = 'src/lib/types.ts';
let content = fs.readFileSync(file, 'utf8');

const newTypes = `
// --- GPS Reporting Types ---
export interface GpsTripReport {
  vehicle_no: string;
  start_time: string;
  end_time: string;
  start_address?: string;
  end_address?: string;
  distance_km: number;
  max_speed: number;
  average_speed: number;
  duration_ms: number;
  spent_fuel_l: number;
}

export interface GpsStopReport {
  vehicle_no: string;
  start_time: string;
  end_time: string;
  address?: string;
  duration_ms: number;
  latitude: number;
  longitude: number;
}

export interface GpsEventReport {
  id: string;
  vehicle_no: string;
  event_time: string;
  type: string; // e.g., 'IGNITION_ON', 'IGNITION_OFF', 'GEOFENCE_ENTER', 'GEOFENCE_EXIT', 'OVERSPEED'
  latitude: number;
  longitude: number;
  attributes: any;
}
`;

if (!content.includes('GpsTripReport')) {
  fs.appendFileSync(file, '\n' + newTypes);
  console.log('Added Report Types');
} else {
  console.log('Report Types already exist');
}
