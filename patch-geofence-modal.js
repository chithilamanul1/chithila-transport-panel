const fs = require('fs');
let code = fs.readFileSync('src/components/GpsFleetPanel.tsx', 'utf8');

code = code.replace(
  'const [showSetupModal, setShowSetupModal] = useState<boolean>(false);',
  `const [showSetupModal, setShowSetupModal] = useState<boolean>(false);
  const [showGeofenceModal, setShowGeofenceModal] = useState<boolean>(false);
  const [newGeofenceName, setNewGeofenceName] = useState("");
  const [newGeofenceLat, setNewGeofenceLat] = useState("");
  const [newGeofenceLng, setNewGeofenceLng] = useState("");
  const [newGeofenceRadius, setNewGeofenceRadius] = useState("1000");`
);

// We'll replace the Geofences button to open the modal instead of just toggling visibility, OR add a new button next to it.
const geofenceBtnOld = `<button
              type="button"
              onClick={() => setShowGeofences(!showGeofences)}
              className={\`px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-1.5 transition-colors cursor-pointer \${
                showGeofences
                  ? "bg-blue-600/30 border-blue-500/50 text-blue-300"
                  : "bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200"
              }\`}
            >
              <Shield className="w-3.5 h-3.5" />
              Geofences ({geofences.length})
            </button>`;

const geofenceBtnNew = `<button
              type="button"
              onClick={() => setShowGeofenceModal(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              Geofences ({geofences.length})
            </button>`;

code = code.replace(geofenceBtnOld, geofenceBtnNew);
code = code.replace(geofenceBtnOld.replace(/\n/g, '\r\n'), geofenceBtnNew);

// Now we insert the modal HTML right before the showSetupModal
const geofenceModalHtml = `
      {/* Geofence Manager Modal */}
      {showGeofenceModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-emerald-100 text-emerald-700 rounded-xl">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    Geofence Manager
                  </h3>
                  <p className="text-xs text-slate-500">
                    Manage active geofences and set up WhatsApp alerts
                  </p>
                </div>
              </div>
              <button onClick={() => setShowGeofenceModal(false)} className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                {geofences.map(gf => (
                  <div key={gf.id} className="flex flex-col sm:flex-row sm:items-center justify-between bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
                     <div>
                       <div className="font-bold text-slate-800">{gf.name} <span className="text-[10px] bg-slate-200 px-1.5 py-0.5 rounded text-slate-600 ml-1">{gf.category}</span></div>
                       <div className="text-slate-500 mt-0.5">{gf.latitude}, {gf.longitude} ({gf.radius}m)</div>
                     </div>
                     <button onClick={async () => {
                       await fetch(\`/api/gps/geofences?id=\${gf.id}\`, { method: "DELETE" });
                       fetchFleet(true);
                     }} className="text-rose-500 hover:text-rose-700 font-bold px-3 py-1 bg-rose-50 rounded mt-2 sm:mt-0">Delete</button>
                  </div>
                ))}
              </div>

              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-3">
                <h4 className="text-xs font-bold text-emerald-900">Add New Geofence</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input type="text" placeholder="Geofence Name" value={newGeofenceName} onChange={e => setNewGeofenceName(e.target.value)} className="p-2 text-xs rounded border border-emerald-200 w-full" />
                  <input type="text" placeholder="Radius (meters)" value={newGeofenceRadius} onChange={e => setNewGeofenceRadius(e.target.value)} className="p-2 text-xs rounded border border-emerald-200 w-full" />
                  <input type="text" placeholder="Latitude" value={newGeofenceLat} onChange={e => setNewGeofenceLat(e.target.value)} className="p-2 text-xs rounded border border-emerald-200 w-full" />
                  <input type="text" placeholder="Longitude" value={newGeofenceLng} onChange={e => setNewGeofenceLng(e.target.value)} className="p-2 text-xs rounded border border-emerald-200 w-full" />
                </div>
                <button onClick={async () => {
                  if (!newGeofenceName || !newGeofenceLat || !newGeofenceLng) return;
                  await fetch("/api/gps/geofences", {
                    method: "POST",
                    headers: {"Content-Type":"application/json"},
                    body: JSON.stringify({ name: newGeofenceName, latitude: Number(newGeofenceLat), longitude: Number(newGeofenceLng), radius: Number(newGeofenceRadius), type: "CUSTOM" })
                  });
                  setNewGeofenceName(""); setNewGeofenceLat(""); setNewGeofenceLng("");
                  fetchFleet(true);
                }} className="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition">Save Geofence</button>
              </div>
            </div>
            
            <div className="flex justify-end pt-3 border-t border-slate-200">
              <button onClick={() => setShowGeofenceModal(false)} className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-900 text-white hover:bg-slate-800 transition-colors">Done</button>
            </div>
          </div>
        </div>
      )}
`;

code = code.replace('{showSetupModal && (', geofenceModalHtml + '\n      {showSetupModal && (');

fs.writeFileSync('src/components/GpsFleetPanel.tsx', code);
console.log('patched geofence manager modal');