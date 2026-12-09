const fs = require('fs');
let code = fs.readFileSync('src/components/GpsFleetPanel.tsx', 'utf8');

// Add new state variables
code = code.replace(
  'const [isPlaying, setIsPlaying] = useState<boolean>(false);',
  `const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [deviceMappings, setDeviceMappings] = useState<Array<{deviceId: string, vehicleNo: string, driverName?: string}>>([]);
  const [newDeviceIdx, setNewDeviceIdx] = useState<string>("");
  const [newVehiclePlate, setNewVehiclePlate] = useState<string>("");`
);

// Populate deviceMappings from API
code = code.replace(
  `geofences: GpsGeofence[];`,
  `geofences: GpsGeofence[];\n  settings: { device_mappings: any[] };`
);

code = code.replace(
  `setGeofences(fleetData.geofences || []);`,
  `setGeofences(fleetData.geofences || []);
          if (fleetData.settings?.device_mappings) {
            setDeviceMappings(fleetData.settings.device_mappings);
          }`
);

// Modify the modal UI for tracker setup
const modalReplacement = `              {/* Target Hardware Device Info from user portal */}
              <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-xl p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-900">Configured Trackers</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-600 text-white">
                    {deviceMappings.length} Active Mappings
                  </span>
                </div>
                
                <div className="space-y-2">
                  {deviceMappings.map((m, i) => (
                    <div key={i} className="flex items-center justify-between bg-white p-2 rounded border border-blue-100 shadow-sm text-xs">
                       <div className="flex gap-4">
                         <div><span className="text-slate-500 font-semibold mr-1">Vehicle:</span><span className="font-bold">{m.vehicleNo}</span></div>
                         <div><span className="text-slate-500 font-semibold mr-1">Device ID/IMEI:</span><span className="font-mono">{m.deviceId}</span></div>
                       </div>
                       <button onClick={async () => {
                         const newMappings = deviceMappings.filter((_, idx) => idx !== i);
                         setDeviceMappings(newMappings);
                         await fetch("/api/settings", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ aks_gps_device_mappings: JSON.stringify(newMappings) }) });
                         fetchFleet(true);
                       }} className="text-rose-500 hover:text-rose-700 font-bold p-1">&times;</button>
                    </div>
                  ))}
                  
                  <div className="flex items-center gap-2 mt-2 pt-2 border-t border-blue-200/60">
                    <input type="text" placeholder="Vehicle Plate (e.g. AB-1234)" value={newVehiclePlate} onChange={e => setNewVehiclePlate(e.target.value)} className="flex-1 p-1.5 text-xs rounded border border-slate-300" />
                    <input type="text" placeholder="Device IMEI/ID" value={newDeviceIdx} onChange={e => setNewDeviceIdx(e.target.value)} className="flex-1 p-1.5 text-xs rounded border border-slate-300" />
                    <button onClick={async () => {
                       if (!newVehiclePlate || !newDeviceIdx) return;
                       const newMappings = [...deviceMappings, { vehicleNo: newVehiclePlate, deviceId: newDeviceIdx }];
                       setDeviceMappings(newMappings);
                       await fetch("/api/settings", { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify({ aks_gps_device_mappings: JSON.stringify(newMappings) }) });
                       setNewVehiclePlate("");
                       setNewDeviceIdx("");
                       fetchFleet(true);
                    }} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded text-xs font-bold transition">Add</button>
                  </div>
                </div>
              </div>`;

const oldModalContent = `              {/* Target Hardware Device Info from user portal */}
              <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-blue-900">Configured Primary Tracker</span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-600 text-white">
                    ONLINE &bull; Muthuwadiya Seeduwa
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs pt-1">
                  <div>
                    <div className="text-[10px] text-slate-500 font-semibold">Target Name</div>
                    <div className="font-extrabold text-slate-800 font-mono">AK-89078</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 font-semibold">Assigned Driver</div>
                    <div className="font-bold text-slate-800">Assigned</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 font-semibold">Transmission</div>
                    <div className="font-bold text-emerald-700">ACTIVE</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 font-semibold">Integration Protocol</div>
                    <div className="font-bold text-slate-800">Chithila Secure Webhook</div>
                  </div>
                </div>
              </div>`;

code = code.replace(oldModalContent, modalReplacement);
// fall back if CRLF
code = code.replace(oldModalContent.replace(/\n/g, '\r\n'), modalReplacement);

fs.writeFileSync('src/components/GpsFleetPanel.tsx', code);
console.log('patched setup modal');