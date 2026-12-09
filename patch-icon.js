const fs = require('fs');
const file = 'src/components/GpsFleetPanel.tsx';
let content = fs.readFileSync(file, 'utf8');

const newCreateTruckIcon = `
  // 5. Leaflet Custom Truck Marker
  const createTruckIcon = (L: any, vehicle: GpsVehiclePosition, isSelected: boolean) => {
    const isMoving = vehicle.status === "MOVING";
    const isOffline = vehicle.status === "OFFLINE";
    const color = isOffline
      ? "#64748b" // Slate
      : isMoving
      ? "#10b981" // Emerald
      : vehicle.status === "IDLE"
      ? "#f59e0b" // Amber
      : "#ef4444"; // Red (Stopped/Parked)
      
    // Quartix style: Solid colored rounded rectangle with white text and lorry icon
    const html = \`
      <div style="
        display: inline-flex;
        align-items: center;
        background-color: \${color};
        color: white;
        padding: 4px 8px;
        border-radius: 6px;
        font-weight: bold;
        font-family: sans-serif;
        font-size: 11px;
        box-shadow: 0 2px 4px rgba(0,0,0,0.2);
        \${isSelected ? 'transform: scale(1.15); box-shadow: 0 0 0 2px white, 0 4px 8px rgba(0,0,0,0.3); z-index: 1000;' : ''}
        transition: transform 0.2s;
        border: 1px solid rgba(255,255,255,0.2);
        white-space: nowrap;
      ">
        <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 6px;">
          <rect x="1" y="3" width="15" height="13"></rect>
          <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon>
          <circle cx="5.5" cy="18.5" r="2.5"></circle>
          <circle cx="18.5" cy="18.5" r="2.5"></circle>
        </svg>
        \${vehicle.vehicle_no}
      </div>
      <!-- Small pointer arrow at bottom -->
      <div style="
        width: 0; height: 0;
        border-left: 5px solid transparent;
        border-right: 5px solid transparent;
        border-top: 5px solid \${color};
        margin: 0 auto;
      "></div>
    \`;

    return L.divIcon({
      html,
      className: "custom-truck-marker-quartix",
      iconSize: [80, 30],
      iconAnchor: [40, 30],
      popupAnchor: [0, -30],
    });
  };
`;

const oldRegex = /\/\/ 5\. Leaflet Custom Truck Marker[\s\S]*?return L\.divIcon\(\{[\s\S]*?\}\);\s*\};/m;
if (oldRegex.test(content)) {
  content = content.replace(oldRegex, newCreateTruckIcon.trim());
  fs.writeFileSync(file, content, 'utf8');
  console.log('Truck icon updated.');
} else {
  console.log('Regex failed to match truck icon function.');
}
