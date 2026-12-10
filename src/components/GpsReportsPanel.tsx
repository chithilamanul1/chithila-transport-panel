"use client";

import { useState, useEffect } from "react";
import { Search, ChevronDown, Download, AlertCircle, Play, Pause, FastForward, Navigation, Settings } from "lucide-react";
import type { GpsTripReport, GpsStopReport, GpsEventReport, GpsHistoryPoint } from "@/lib/types";

export default function GpsReportsPanel() {
  const [activeReport, setActiveReport] = useState<"Combined" | "Events" | "Trips" | "Stops" | "Summary" | "Chart">("Trips");
  
  const [device, setDevice] = useState("AK-89078");
  const [dateFrom, setDateFrom] = useState(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10));
  const [dateTo, setDateTo] = useState(new Date().toISOString().slice(0, 10));
  
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<any>(null);

  const handleShow = async () => {
    setLoading(true);
    try {
      const typeStr = activeReport.toLowerCase();
      const res = await fetch(`/api/gps/reports?type=${typeStr}&device=${device}&from=${dateFrom}&to=${dateTo}`);
      if (res.ok) {
        const json = await res.json();
        if (json.ok) {
          setData(json.data);
        }
      }
    } catch (e) {
      console.error(e);
    }
    setLoading(false);
  };

  const navItems = ["Combined", "Events", "Geofences", "Trips", "Stops", "Summary", "Chart", "Replay", "Positions", "Logs", "Scheduled Reports"];

  const renderTable = () => {
    if (loading) return <div className="p-8 text-center text-slate-400">Loading Report Data...</div>;
    if (!data) return <div className="p-8 text-center text-slate-500 italic">Select criteria and click SHOW</div>;

    if (activeReport === "Trips") {
      const trips = data as GpsTripReport[];
      if (!trips.length) return <div className="p-8 text-center text-slate-500">No trips found for this period.</div>;
      
      return (
        <table className="w-full text-left border-collapse text-[11px] sm:text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-3 px-4 font-semibold uppercase tracking-wider">Device</th>
              <th className="py-3 px-4 font-semibold uppercase tracking-wider">Start Time</th>
              <th className="py-3 px-4 font-semibold uppercase tracking-wider">End Time</th>
              <th className="py-3 px-4 font-semibold uppercase tracking-wider">Duration</th>
              <th className="py-3 px-4 font-semibold uppercase tracking-wider text-right">Distance (km)</th>
              <th className="py-3 px-4 font-semibold uppercase tracking-wider text-right">Avg Speed (km/h)</th>
              <th className="py-3 px-4 font-semibold uppercase tracking-wider text-right">Max Speed (km/h)</th>
              <th className="py-3 px-4 font-semibold uppercase tracking-wider text-right">Est. Fuel (L)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/50">
            {trips.map((t, i) => {
              const start = new Date(t.start_time);
              const end = new Date(t.end_time);
              const durMins = Math.round(t.duration_ms / 60000);
              
              return (
                <tr key={i} className="hover:bg-slate-800/30 transition-colors">
                  <td className="py-2.5 px-4 font-mono text-blue-400 font-bold">{t.vehicle_no}</td>
                  <td className="py-2.5 px-4 text-slate-300">{start.toLocaleString()}</td>
                  <td className="py-2.5 px-4 text-slate-300">{end.toLocaleString()}</td>
                  <td className="py-2.5 px-4 text-slate-300">{Math.floor(durMins / 60)}h {durMins % 60}m</td>
                  <td className="py-2.5 px-4 text-emerald-400 font-bold text-right">{t.distance_km.toFixed(2)}</td>
                  <td className="py-2.5 px-4 text-slate-300 text-right">{Math.round(t.average_speed)}</td>
                  <td className="py-2.5 px-4 text-rose-400 font-bold text-right">{Math.round(t.max_speed)}</td>
                  <td className="py-2.5 px-4 text-amber-400 text-right">{t.spent_fuel_l.toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      );
    }
    
    if (activeReport === "Stops") {
      const stops = data as GpsStopReport[];
      if (!stops.length) return <div className="p-8 text-center text-slate-500">No stops found for this period.</div>;
      
      return (
        <table className="w-full text-left border-collapse text-[11px] sm:text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-3 px-4 font-semibold uppercase tracking-wider">Device</th>
              <th className="py-3 px-4 font-semibold uppercase tracking-wider">Start Time</th>
              <th className="py-3 px-4 font-semibold uppercase tracking-wider">End Time</th>
              <th className="py-3 px-4 font-semibold uppercase tracking-wider">Duration</th>
              <th className="py-3 px-4 font-semibold uppercase tracking-wider text-right">Coordinates</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/50">
            {stops.map((t, i) => {
              const start = new Date(t.start_time);
              const end = new Date(t.end_time);
              const durMins = Math.round(t.duration_ms / 60000);
              
              return (
                <tr key={i} className="hover:bg-slate-800/30 transition-colors">
                  <td className="py-2.5 px-4 font-mono text-blue-400 font-bold">{t.vehicle_no}</td>
                  <td className="py-2.5 px-4 text-slate-300">{start.toLocaleString()}</td>
                  <td className="py-2.5 px-4 text-slate-300">{end.toLocaleString()}</td>
                  <td className="py-2.5 px-4 text-rose-400 font-bold">{Math.floor(durMins / 60)}h {durMins % 60}m</td>
                  <td className="py-2.5 px-4 text-slate-400 text-right font-mono text-[10px]">{t.latitude.toFixed(5)}, {t.longitude.toFixed(5)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      );
    }

    if (activeReport === "Events") {
      const evs = data as GpsEventReport[];
      if (!evs.length) return <div className="p-8 text-center text-slate-500">No events found.</div>;
      
      return (
        <table className="w-full text-left border-collapse text-[11px] sm:text-xs">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-3 px-4 font-semibold uppercase tracking-wider">Device</th>
              <th className="py-3 px-4 font-semibold uppercase tracking-wider">Time</th>
              <th className="py-3 px-4 font-semibold uppercase tracking-wider">Type</th>
              <th className="py-3 px-4 font-semibold uppercase tracking-wider text-right">Coordinates</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/50">
            {evs.map((t, i) => (
              <tr key={i} className="hover:bg-slate-800/30 transition-colors">
                <td className="py-2.5 px-4 font-mono text-blue-400 font-bold">{t.vehicle_no}</td>
                <td className="py-2.5 px-4 text-slate-300">{new Date(t.event_time).toLocaleString()}</td>
                <td className="py-2.5 px-4">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${t.type === 'IGNITION_ON' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-rose-500/20 text-rose-400'}`}>
                    {t.type}
                  </span>
                </td>
                <td className="py-2.5 px-4 text-slate-400 text-right font-mono text-[10px]">{t.latitude.toFixed(5)}, {t.longitude.toFixed(5)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      );
    }

    return <div className="p-8 text-center text-slate-400">Report layout for {activeReport} is building...</div>;
  };

  return (
    <div className="flex flex-col lg:flex-row h-full min-h-[700px] w-full bg-[#18181b] text-slate-200 overflow-hidden font-sans">
      
      {/* Sidebar (Traccar Style) */}
      <div className="w-full lg:w-64 bg-[#111113] border-r border-[#27272a] flex flex-col flex-shrink-0">
        <div className="p-4 border-b border-[#27272a] flex items-center gap-3">
          <button className="text-slate-400 hover:text-white"><Navigation className="w-5 h-5 -rotate-90" /></button>
          <h2 className="text-lg font-semibold text-white tracking-tight">Reports</h2>
        </div>
        <div className="flex-1 overflow-y-auto py-2">
          {navItems.map((item) => (
            <button
              key={item}
              onClick={() => setActiveReport(item as any)}
              className={`w-full text-left px-5 py-2.5 text-sm transition-colors flex items-center gap-3 ${
                activeReport === item 
                ? 'bg-[#27272a] text-white border-l-2 border-purple-500 font-medium' 
                : 'text-slate-400 hover:bg-[#18181b] hover:text-slate-200 border-l-2 border-transparent'
              }`}
            >
              <div className="w-4 flex justify-center">
                {item === 'Trips' ? <Navigation className="w-4 h-4" /> 
                : item === 'Stops' ? <Pause className="w-4 h-4" />
                : item === 'Events' ? <AlertCircle className="w-4 h-4" />
                : <span className="w-1.5 h-1.5 rounded-full bg-slate-600" />}
              </div>
              {item}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 bg-[#18181b]">
        
        {/* Filter Topbar */}
        <div className="p-4 border-b border-[#27272a] bg-[#1c1c1f] flex flex-col sm:flex-row sm:items-center gap-4 flex-wrap text-sm">
          
          <div className="flex flex-col gap-1 min-w-[150px]">
            <label className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">Devices</label>
            <div className="relative">
              <select 
                value={device} 
                onChange={(e) => setDevice(e.target.value)}
                className="w-full bg-[#111113] border border-[#3f3f46] text-slate-200 rounded px-3 py-1.5 appearance-none focus:outline-none focus:border-purple-500"
              >
                <option value="AK-89078">AK-89078 (Hardware AKS)</option>
                <option value="DAC-1694">DAC-1694</option>
                <option value="41-4239">41-4239</option>
              </select>
              <ChevronDown className="w-4 h-4 absolute right-2 top-2 text-slate-500 pointer-events-none" />
            </div>
          </div>

          <div className="flex flex-col gap-1 min-w-[150px]">
            <label className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">Groups</label>
            <div className="relative">
              <select className="w-full bg-[#111113] border border-[#3f3f46] text-slate-200 rounded px-3 py-1.5 appearance-none opacity-50 cursor-not-allowed" disabled>
                <option>All Groups</option>
              </select>
              <ChevronDown className="w-4 h-4 absolute right-2 top-2 text-slate-500 pointer-events-none" />
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <label className="text-[10px] text-slate-500 uppercase tracking-wider font-semibold">Period (From / To)</label>
            <div className="flex items-center gap-2">
              <input 
                type="date" 
                value={dateFrom} 
                onChange={(e) => setDateFrom(e.target.value)} 
                className="bg-[#111113] border border-[#3f3f46] text-slate-200 rounded px-3 py-1.5 focus:outline-none focus:border-purple-500 color-scheme-dark"
              />
              <span className="text-slate-500">-</span>
              <input 
                type="date" 
                value={dateTo} 
                onChange={(e) => setDateTo(e.target.value)} 
                className="bg-[#111113] border border-[#3f3f46] text-slate-200 rounded px-3 py-1.5 focus:outline-none focus:border-purple-500 color-scheme-dark"
              />
            </div>
          </div>

          <div className="flex-1" />

          <div className="flex items-end">
            <button 
              onClick={handleShow}
              className="bg-transparent border border-[#3f3f46] hover:bg-[#27272a] hover:text-white text-slate-300 px-6 py-1.5 rounded text-xs font-bold tracking-wider transition-colors h-[34px]"
            >
              SHOW
            </button>
          </div>
        </div>

        {/* Data Table Area */}
        <div className="flex-1 overflow-auto p-4">
          <div className="bg-[#1c1c1f] rounded border border-[#27272a] min-h-full">
            {renderTable()}
          </div>
        </div>

      </div>
    </div>
  );
}
