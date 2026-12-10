"use client";

import React, { useEffect, useRef, useState, useMemo } from "react";
import {
  Navigation, Home, Settings,
  RefreshCw,
  Search,
  Truck,
  MapPin,
  Compass,
  BatteryCharging,
  Zap,
  ZapOff,
  Radio,
  ExternalLink,
  Shield,
  Layers,
  CheckCircle2,
  Play,
  Copy,
  Info,
  ChevronRight,
  X,
  Bell,
  AlertTriangle,
  Globe,
} from "lucide-react";
import type {
  GpsDeviceAlert,
  GpsGeofence,
  GpsHistoryPoint,
  GpsVehiclePosition,
  GpsVehicleStatus,
} from "@/lib/types";

type MapLayerStyle = "google-hybrid" | "google-satellite" | "google-roadmap" | "carto";

const GOOGLE_MAPS_KEY = "AIzaSyBkdTDIPoj0FFmir_Aw3Vm16ZMbzZ5vwXw";

const TILE_LAYERS: Record<
  MapLayerStyle,
  { name: string; url: string; subdomains?: string; maxZoom: number }
> = {
  "google-hybrid": {
    name: "Google Hybrid",
    url: `https://mt1.google.com/vt/lyrs=y&x={x}&y={y}&z={z}&key=${GOOGLE_MAPS_KEY}`,
    maxZoom: 20,
  },
  "google-satellite": {
    name: "Google Satellite",
    url: `https://mt1.google.com/vt/lyrs=s&x={x}&y={y}&z={z}&key=${GOOGLE_MAPS_KEY}`,
    maxZoom: 20,
  },
  "google-roadmap": {
    name: "Google Roads",
    url: `https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}&key=${GOOGLE_MAPS_KEY}`,
    maxZoom: 20,
  },
  carto: {
    name: "Carto Vector",
    url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png",
    subdomains: "abcd",
    maxZoom: 19,
  },
};

interface GpsApiResponse {
  ok: boolean;
  vehicles: GpsVehiclePosition[];
  geofences: GpsGeofence[];
  settings: {
    aks_gps_enabled: boolean;
    aks_gps_api_url: string;
    aks_gps_account: string;
    device_mappings: Array<{ deviceId: string; vehicleNo: string; driverName?: string }>;
    gps_simulation_enabled: boolean;
  };
  timestamp: string;
}


function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number) {
  const R = 6371; // km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

export default function GpsFleetPanel() {
  const [vehicles, setVehicles] = useState<GpsVehiclePosition[]>([]);
  const [geofences, setGeofences] = useState<GpsGeofence[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [selectedVehicleNo, setSelectedVehicleNo] = useState<string | null>("AK-89078");
  const [historyPoints, setHistoryPoints] = useState<GpsHistoryPoint[]>([]);
  const [showGeofences, setShowGeofences] = useState<boolean>(true);
  const [showSetupModal, setShowSetupModal] = useState<boolean>(false);
  const [showGeofenceModal, setShowGeofenceModal] = useState<boolean>(false);
  const [newGeofenceName, setNewGeofenceName] = useState("");
  const [newGeofenceLat, setNewGeofenceLat] = useState("");
  const [newGeofenceLng, setNewGeofenceLng] = useState("");
  const [newGeofenceRadius, setNewGeofenceRadius] = useState("1000");
  const [copiedWebhook, setCopiedWebhook] = useState<boolean>(false);
  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [simTickCount, setSimTickCount] = useState<number>(0);
  const [mapLayer, setMapLayer] = useState<MapLayerStyle>("google-hybrid");
  const [deviceAlerts, setDeviceAlerts] = useState<GpsDeviceAlert[]>([]);
  const [alertDismissed, setAlertDismissed] = useState<boolean>(false);
  const [sendingDiscord, setSendingDiscord] = useState<boolean>(false);
  const [historyDate, setHistoryDate] = useState<string>("");
  const [isPlaybackMode, setIsPlaybackMode] = useState<boolean>(false);
  const [playbackIndex, setPlaybackIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [playbackTime, setPlaybackTime] = useState<string>("");

  const routeDistance = useMemo(() => {
    if (historyPoints.length < 2) return 0;
    let dist = 0;
    for (let i = 1; i < historyPoints.length; i++) {
      dist += calculateDistance(
        historyPoints[i-1].latitude, historyPoints[i-1].longitude,
        historyPoints[i].latitude, historyPoints[i].longitude
      );
    }
    return dist;
  }, [historyPoints]);

  useEffect(() => {
    if (isPlaying && isPlaybackMode && historyPoints.length > 0) {
      playbackTimerRef.current = setInterval(() => {
        setPlaybackIndex((prev) => {
          const next = prev >= historyPoints.length - 1 ? prev : prev + 1;
          if (next >= historyPoints.length - 1) {
            setIsPlaying(false);
          }
          
          if (next !== prev && mapInstanceRef.current && historyPoints[next]) {
            const pt = historyPoints[next];
            mapInstanceRef.current.panTo([pt.latitude, pt.longitude], { animate: true, duration: (1 / playbackSpeed) });
          }
          return next;
        });
      }, 1000 / playbackSpeed);
    }
    return () => clearInterval(playbackTimerRef.current);
  }, [isPlaying, isPlaybackMode, historyPoints, playbackSpeed]);

  useEffect(() => {
    setPlaybackIndex(0);
    setIsPlaying(false);
  }, [isPlaybackMode, selectedVehicleNo, historyDate]);

  useEffect(() => {
    if (historyPoints[playbackIndex]) {
      const pt = historyPoints[playbackIndex];
      const time = new Date(pt.recorded_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setPlaybackTime(time);
    }
  }, [playbackIndex, historyPoints]);

  const [deviceMappings, setDeviceMappings] = useState<Array<{deviceId: string, vehicleNo: string, driverName?: string}>>([]);
  const [newDeviceIdx, setNewDeviceIdx] = useState<string>("");
  const [newVehiclePlate, setNewVehiclePlate] = useState<string>("");
  const playbackTimerRef = useRef<any>(null);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const currentTileLayerRef = useRef<any>(null);
  const markersRef = useRef<Map<string, any>>(new Map());
  const geofenceLayersRef = useRef<any[]>([]);
  const routePolylineRef = useRef<any>(null);

  // 1. Fetch live fleet positions and failure alerts from API
  const fetchFleet = async (silent = false) => {
    if (!silent) setRefreshing(true);
    try {
      const [fleetRes, alertsRes] = await Promise.all([
        fetch("/api/gps/vehicles", { cache: "no-store" }),
        fetch("/api/gps/alerts", { cache: "no-store" }).catch(() => null),
      ]);

      if (fleetRes.ok) {
        const data: GpsApiResponse = await fleetRes.json();
        if (data.ok && Array.isArray(data.vehicles)) {
          setVehicles(data.vehicles);
          if (Array.isArray(data.geofences)) {
            setGeofences(data.geofences);
          }
        }
      }

      if (alertsRes && alertsRes.ok) {
        const alertData = await alertsRes.json();
        if (alertData.ok && Array.isArray(alertData.alerts)) {
          setDeviceAlerts(alertData.alerts);
        }
      }
    } catch (err) {
      console.error("Failed to load GPS fleet or alerts:", err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  // 2. Initial load and auto-refresh timer (every 10 seconds)
  useEffect(() => {
    fetchFleet();

    const interval = setInterval(() => {
      if (autoRefresh) {
        fetchFleet(true);
      }
    }, 10000);

    return () => clearInterval(interval);
  }, [autoRefresh]);

  // 3. Fetch route breadcrumb history for selected vehicle
  useEffect(() => {
    if (!selectedVehicleNo) {
      setHistoryPoints([]);
      return;
    }

    const fetchHistory = async () => {
      try {
        let url = `/api/gps/history?vehicleNo=${encodeURIComponent(selectedVehicleNo)}`;
        if (historyDate) url += `&date=${historyDate}`;
        else url += `&limit=2000`; // fetch more for playback

        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          if (data.ok && Array.isArray(data.points)) {
            setHistoryPoints(data.points);
          }
        }
      } catch (err) {
        console.error("Failed to fetch GPS history:", err);
      }
    };

    fetchHistory();
  }, [selectedVehicleNo, historyDate]);

  // 4. Initialize Leaflet Map (dynamically to prevent SSR issues)
  useEffect(() => {
    let isMounted = true;

    async function initMap() {
      if (!mapContainerRef.current) return;
      if (mapInstanceRef.current) return;

      // Load Leaflet CSS dynamically if not present
      if (!document.getElementById("leaflet-css")) {
        const link = document.createElement("link");
        link.id = "leaflet-css";
        link.rel = "stylesheet";
        link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
        document.head.appendChild(link);
      }

      // Import leaflet module dynamically
      const L = (await import("leaflet")).default;

      if (!isMounted || !mapContainerRef.current) return;

      // Default center: Seeduwa / Katunayake / Colombo logistics corridor
      const map = L.map(mapContainerRef.current, {
        center: [7.131593, 79.888493], // Coords of user's AK-89078 device at Muthuwadiya Seeduwa
        zoom: 12,
        zoomControl: true,
        attributionControl: false,
      });

      // Sleek Google Hybrid satellite tiles as default layer
      const def = TILE_LAYERS[mapLayer] || TILE_LAYERS["google-hybrid"];
      const tileLayer = L.tileLayer(def.url, {
        maxZoom: def.maxZoom,
        subdomains: def.subdomains || "",
      }).addTo(map);

      currentTileLayerRef.current = tileLayer;
      mapInstanceRef.current = map;
      updateMarkersOnMap(L, map, vehicles);
      updateGeofencesOnMap(L, map, geofences, showGeofences);
    }

    initMap();

    return () => {
      isMounted = false;
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // 5. Switch map tiles when user toggles layer (Google Hybrid, Satellite, Roads, Carto)
  useEffect(() => {
    if (!mapInstanceRef.current) return;
    const map = mapInstanceRef.current;
    import("leaflet").then((LModule) => {
      const L = LModule.default;
      if (currentTileLayerRef.current) {
        map.removeLayer(currentTileLayerRef.current);
      }
      const def = TILE_LAYERS[mapLayer] || TILE_LAYERS["google-hybrid"];
      const newLayer = L.tileLayer(def.url, {
        maxZoom: def.maxZoom,
        subdomains: def.subdomains || "",
      }).addTo(map);
      currentTileLayerRef.current = newLayer;
    });
  }, [mapLayer]);

  // 5. Helper to create SVG truck marker (Quartix Style Lorry Icon)
  const createTruckIcon = (
    L: any,
    vehicle: GpsVehiclePosition,
    isSelected: boolean
  ) => {
    const isMoving = vehicle.status === "MOVING";
    const isOffline = vehicle.status === "OFFLINE";
    const color = isOffline
      ? "#64748b" // Slate
      : isMoving
      ? "#10b981" // Emerald
      : vehicle.status === "IDLE"
      ? "#f59e0b" // Amber
      : "#ef4444"; // Red (Stopped/Parked)
      
    const html = `
      <div style="display: flex; flex-direction: column; align-items: center; justify-content: flex-end; height: 100%;">
        <div style="
          display: inline-flex;
          align-items: center;
          background-color: ${color};
          color: white;
          padding: 4px 8px;
          border-radius: 6px;
          font-weight: bold;
          font-family: sans-serif;
          font-size: 11px;
          box-shadow: 0 2px 4px rgba(0,0,0,0.2);
          ${isSelected ? 'transform: scale(1.15); box-shadow: 0 0 0 2px white, 0 4px 8px rgba(0,0,0,0.3); z-index: 1000;' : ''}
          transition: transform 0.2s;
          border: 1px solid rgba(255,255,255,0.2);
          white-space: nowrap;
        ">
          <!-- Small Lorry SVG -->
          <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="margin-right: 6px;">
            <rect x="1" y="3" width="15" height="13"></rect>
            <polygon points="16 8 20 8 23 11 23 16 16 16 16 8"></polygon>
            <circle cx="5.5" cy="18.5" r="2.5"></circle>
            <circle cx="18.5" cy="18.5" r="2.5"></circle>
          </svg>
          ${vehicle.vehicle_no}
        </div>
        <!-- Pointer arrow -->
        <div style="
          width: 0; height: 0;
          border-left: 6px solid transparent;
          border-right: 6px solid transparent;
          border-top: 6px solid ${color};
          margin-top: 0px;
        "></div>
      </div>
    `;

    return L.divIcon({
      html,
      className: "custom-lorry-quartix-marker bg-transparent border-0",
      iconSize: [80, 40],
      iconAnchor: [40, 40],
      popupAnchor: [0, -40],
    });
  };

  // 6. Sync markers on map when vehicles list changes
  const updateMarkersOnMap = (L: any, map: any, vehicleList: GpsVehiclePosition[]) => {
    if (!map) return;

    vehicleList.forEach((vehicle) => {
      const isSelected = selectedVehicleNo === vehicle.vehicle_no;
      const icon = createTruckIcon(L, vehicle, isSelected);
      const lat = Number(vehicle.latitude);
      const lon = Number(vehicle.longitude);

      if (isNaN(lat) || isNaN(lon) || (lat === 0 && lon === 0)) return;

      let marker = markersRef.current.get(vehicle.vehicle_no);

      if (!marker) {
        marker = L.marker([lat, lon], { icon }).addTo(map);

        marker.on("click", () => {
          setSelectedVehicleNo(vehicle.vehicle_no);
        });

        // Popup content with telemetry & instant actions
        const popupContent = `
          <div style="font-family: inherit; font-size: 12px; min-width: 210px; padding: 4px;">
            <div style="display: flex; align-items: center; justify-content: space-between; border-bottom: 1px solid #e2e8f0; padding-bottom: 6px; margin-bottom: 6px;">
              <div>
                <span style="font-weight: 800; font-size: 14px; color: #0f172a;">${vehicle.vehicle_no}</span>
                ${vehicle.device_id ? `<div style="font-size: 10px; color: #64748b;">ID: ${vehicle.device_id}</div>` : ""}
              </div>
              <span style="background: ${vehicle.status === "MOVING" ? "#dcfce7; color: #166534" : vehicle.status === "IDLE" ? "#fef3c7; color: #92400e" : "#e2e8f0; color: #475569"}; font-size: 10px; font-weight: 800; padding: 2px 6px; border-radius: 6px;">
                ${vehicle.status}
              </span>
            </div>
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin-bottom: 6px;">
              <div style="background: #f8fafc; padding: 4px 6px; border-radius: 6px;">
                <div style="font-size: 9px; color: #64748b; font-weight: 600;">SPEED</div>
                <div style="font-size: 12px; font-weight: 800; color: #0f172a;">${Math.round(vehicle.speed)} km/h</div>
              </div>
              <div style="background: #f8fafc; padding: 4px 6px; border-radius: 6px;">
                <div style="font-size: 9px; color: #64748b; font-weight: 600;">BATTERY</div>
                <div style="font-size: 12px; font-weight: 800; color: #0f172a;">${vehicle.battery ?? 100}%</div>
              </div>
            </div>
            <div style="font-size: 10px; color: #334155; margin-bottom: 6px; line-height: 1.3;">
              📍 <b>${vehicle.address || "Sri Lanka Corridor"}</b>
            </div>
            <div style="font-size: 9px; color: #94a3b8; display: flex; justify-content: space-between;">
              <span>Driver: ${vehicle.driver_name || "Assigned"}</span>
              <span>${new Date(vehicle.last_update).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
          </div>
        `;
        marker.bindPopup(popupContent);

        markersRef.current.set(vehicle.vehicle_no, marker);
      } else {
        marker.setLatLng([lat, lon]);
        marker.setIcon(icon);
      }
    });
  };

  // 7. Sync geofences
  const updateGeofencesOnMap = (L: any, map: any, fences: GpsGeofence[], show: boolean) => {
    if (!map) return;

    // Remove old geofence layers
    geofenceLayersRef.current.forEach((layer) => map.removeLayer(layer));
    geofenceLayersRef.current = [];

    if (!show) return;

    fences.forEach((fence) => {
      const color =
        fence.category === "PORT"
          ? "#2563eb"
          : fence.category === "FREE_ZONE"
          ? "#059669"
          : fence.category === "WAREHOUSE"
          ? "#7c3aed"
          : "#ea580c";

      const circle = L.circle([fence.latitude, fence.longitude], {
        color,
        fillColor: color,
        fillOpacity: 0.12,
        weight: 2,
        dashArray: "4, 6",
        radius: fence.radiusMeters,
      }).addTo(map);

      circle.bindTooltip(
        `<b>${fence.name}</b><br/><span style="font-size: 10px; color: #64748b;">${fence.category} &bull; ${fence.radiusMeters}m zone</span>`,
        { permanent: false, direction: "top" }
      );

      geofenceLayersRef.current.push(circle);
    });
  };

  // 8. Update map when vehicles or selected vehicle changes
  useEffect(() => {
    async function update() {
      if (!mapInstanceRef.current) return;
      const L = (await import("leaflet")).default;
      updateMarkersOnMap(L, mapInstanceRef.current, vehicles);
    }
    update();
  }, [vehicles, selectedVehicleNo]);

  // 9. Update geofences when toggled
  useEffect(() => {
    async function updateFences() {
      if (!mapInstanceRef.current) return;
      const L = (await import("leaflet")).default;
      updateGeofencesOnMap(L, mapInstanceRef.current, geofences, showGeofences);
    }
    updateFences();
  }, [geofences, showGeofences]);

  // 10. Draw route polyline for selected vehicle history
  useEffect(() => {
    async function drawHistory() {
      if (!mapInstanceRef.current) return;
      const L = (await import("leaflet")).default;
      const map = mapInstanceRef.current;

      if (routePolylineRef.current) {
        map.removeLayer(routePolylineRef.current);
        routePolylineRef.current = null;
      }

      if (historyPoints.length < 2) return;

      const latlngs: [number, number][] = historyPoints.map((p) => [p.latitude, p.longitude]);

      const polyline = L.polyline(latlngs, {
        color: "#2563eb",
        weight: 4,
        opacity: 0.75,
        lineCap: "round",
        dashArray: "1, 6",
      }).addTo(map);

      routePolylineRef.current = polyline;
      
      // Auto-fit map to the historical route line
      if (latlngs.length > 0) {
        map.fitBounds(polyline.getBounds(), { padding: [40, 40], maxZoom: 15, duration: 1.5 });
      }
    }

    drawHistory();
  }, [historyPoints]);

  // 11. Center map on selected vehicle
  const handleSelectVehicle = (v: GpsVehiclePosition) => {
    setSelectedVehicleNo(v.vehicle_no);
    if (mapInstanceRef.current && v.latitude && v.longitude) {
      mapInstanceRef.current.flyTo([v.latitude, v.longitude], 14, {
        duration: 1.2,
      });

      const marker = markersRef.current.get(v.vehicle_no);
      if (marker) {
        marker.openPopup();
      }
    }
  };

  // 12. Trigger transit simulation step
  const handleAdvanceSimulation = async () => {
    setIsSimulating(true);
    try {
      const res = await fetch("/api/gps/vehicles", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "simulate" }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.ok && Array.isArray(data.vehicles)) {
          setVehicles(data.vehicles);
          setSimTickCount((prev) => prev + 1);
        }
      }
    } catch (err) {
      console.error("Simulation tick failed:", err);
    } finally {
      setIsSimulating(false);
    }
  };

  // Filtered vehicles
  const filteredVehicles = useMemo(() => {
    return vehicles.filter((v) => {
      const matchesSearch =
        v.vehicle_no.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (v.driver_name && v.driver_name.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (v.device_id && v.device_id.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (v.address && v.address.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchesStatus =
        statusFilter === "ALL" || v.status.toUpperCase() === statusFilter.toUpperCase();

      return matchesSearch && matchesStatus;
    });
  }, [vehicles, searchTerm, statusFilter]);

  // KPI counters
  const counts = useMemo(() => {
    return {
      total: vehicles.length,
      moving: vehicles.filter((v) => v.status === "MOVING").length,
      idle: vehicles.filter((v) => v.status === "IDLE").length,
      parked: vehicles.filter((v) => v.status === "PARKED").length,
      offline: vehicles.filter((v) => v.status === "OFFLINE").length,
    };
  }, [vehicles]);

  const selectedVehicle = useMemo(() => {
    return vehicles.find((v) => v.vehicle_no === selectedVehicleNo) || null;
  }, [vehicles, selectedVehicleNo]);

  const webhookUrl = "https://transport.seranex.lk/api/gps/webhook";

  const handleCopyWebhook = () => {
    navigator.clipboard.writeText(webhookUrl);
    setCopiedWebhook(true);
    setTimeout(() => setCopiedWebhook(false), 3000);
  };

  return (
    <div className="flex flex-col h-full space-y-0 lg:space-y-4 fixed inset-0 z-[100] bg-slate-50 lg:static lg:h-auto lg:z-auto lg:overflow-visible">
      {/* Active Device Offline & Hardware Failure Alert Strip */}
      {deviceAlerts.length > 0 && !alertDismissed && (
        <div className="bg-rose-950/80 border border-rose-500/50 lg:rounded-2xl p-3.5 text-white flex items-center justify-between flex-wrap gap-3 shadow-lg max-lg:absolute max-lg:top-[160px] max-lg:left-4 max-lg:right-4 max-lg:z-40 max-lg:rounded-xl">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-rose-500/20 text-rose-400 rounded-xl shrink-0">
              <AlertTriangle className="w-5 h-5 animate-bounce" />
            </div>
            <div>
              <div className="flex items-center gap-2 font-bold text-xs sm:text-sm text-rose-200">
                <span>⚠️ {deviceAlerts.length} Hardware Failure Alert{deviceAlerts.length > 1 ? "s" : ""}</span>
                <span className="px-2 py-0.5 rounded bg-rose-500 text-white font-mono text-[10px] font-black uppercase">
                  {deviceAlerts[0].alert_type}
                </span>
              </div>
              <p className="text-xs text-rose-300 mt-0.5">
                {deviceAlerts[0].message} (Vehicle: <span className="font-bold font-mono">{deviceAlerts[0].vehicle_no}</span> &bull; Device ID: <span className="font-mono">{deviceAlerts[0].device_id}</span>)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={sendingDiscord}
              onClick={async () => {
                setSendingDiscord(true);
                try {
                  const res = await fetch("/api/gps/alerts", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "test_discord" }),
                  });
                  const d = await res.json();
                  alert(d.message || (d.ok ? "Alert sent to Discord!" : d.error));
                } catch {
                  alert("Failed to send alert to Discord");
                } finally {
                  setSendingDiscord(false);
                }
              }}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow transition-all cursor-pointer disabled:opacity-50"
            >
              <Bell className="w-3.5 h-3.5" />
              {sendingDiscord ? "Sending..." : "Notify Discord"}
            </button>
            <button
              type="button"
              onClick={() => setAlertDismissed(true)}
              className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl text-xs cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Top Banner & KPI Strip */}
      <div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 border border-slate-800 shadow-xl hidden lg:block">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-blue-600/30 border border-blue-500/50 rounded-xl text-blue-400">
              <Navigation className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight">Live GPS Fleet Control</h1>
                <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                  Live Telemetry
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-500/20 text-blue-300 border border-blue-500/30">
                  AK-89078 Active
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                Real-time tracking of Chithila Transport fleet across Colombo Port, Biyagama, Katunayake FTZ & Seeduwa HQ
              </p>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Google Maps Layer Switcher */}
            <div className="flex items-center bg-slate-800/90 p-0.5 rounded-xl border border-slate-700 text-[11px]">
              <button
                type="button"
                onClick={() => setMapLayer("google-hybrid")}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                  mapLayer === "google-hybrid"
                    ? "bg-blue-600 text-white shadow"
                    : "text-slate-300 hover:text-white"
                }`}
                title="Google Maps Satellite with Street Names & Borders"
              >
                🌍 Google Hybrid
              </button>
              <button
                type="button"
                onClick={() => setMapLayer("google-satellite")}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                  mapLayer === "google-satellite"
                    ? "bg-blue-600 text-white shadow"
                    : "text-slate-300 hover:text-white"
                }`}
                title="Pure Google Satellite Imagery"
              >
                🛰️ Satellite
              </button>
              <button
                type="button"
                onClick={() => setMapLayer("google-roadmap")}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                  mapLayer === "google-roadmap"
                    ? "bg-blue-600 text-white shadow"
                    : "text-slate-300 hover:text-white"
                }`}
                title="Google Maps Standard Roadmap"
              >
                🗺️ Roads
              </button>
              <button
                type="button"
                onClick={() => setMapLayer("carto")}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all cursor-pointer ${
                  mapLayer === "carto"
                    ? "bg-blue-600 text-white shadow"
                    : "text-slate-300 hover:text-white"
                }`}
                title="Carto Clean Vector"
              >
                🌐 Vector
              </button>
            </div>



            <button
              type="button"
              onClick={() => setShowGeofenceModal(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              Geofences ({geofences.length})
            </button>

            <button
              type="button"
              onClick={() => setShowSetupModal(true)}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-md flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Radio className="w-3.5 h-3.5" />
              AKS Tracker Setup
            </button>

            <button
              type="button"
              onClick={() => fetchFleet(false)}
              disabled={refreshing}
              className="p-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors cursor-pointer disabled:opacity-50"
              title="Refresh positions"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? "animate-spin text-blue-400" : ""}`} />
            </button>
          </div>
        </div>

        {/* Fleet KPI Numbers */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 mt-4 pt-4 border-t border-slate-800 text-xs">
          <div
            onClick={() => setStatusFilter("ALL")}
            className={`p-2.5 rounded-xl border transition-all cursor-pointer ${
              statusFilter === "ALL"
                ? "bg-slate-800/90 border-blue-500 text-white shadow"
                : "bg-slate-800/40 border-slate-700/60 text-slate-400 hover:text-slate-200"
            }`}
          >
            <div className="text-[11px] font-semibold text-slate-400">Total Fleet</div>
            <div className="text-xl font-black text-white mt-0.5">{counts.total} Trucks</div>
          </div>

          <div
            onClick={() => setStatusFilter("MOVING")}
            className={`p-2.5 rounded-xl border transition-all cursor-pointer ${
              statusFilter === "MOVING"
                ? "bg-emerald-950/60 border-emerald-500 text-white shadow"
                : "bg-slate-800/40 border-slate-700/60 text-slate-400 hover:text-slate-200"
            }`}
          >
            <div className="flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
              Moving
            </div>
            <div className="text-xl font-black text-emerald-400 mt-0.5">{counts.moving}</div>
          </div>

          <div
            onClick={() => setStatusFilter("IDLE")}
            className={`p-2.5 rounded-xl border transition-all cursor-pointer ${
              statusFilter === "IDLE"
                ? "bg-amber-950/60 border-amber-500 text-white shadow"
                : "bg-slate-800/40 border-slate-700/60 text-slate-400 hover:text-slate-200"
            }`}
          >
            <div className="text-[11px] font-semibold text-amber-400">Engine Idle</div>
            <div className="text-xl font-black text-amber-400 mt-0.5">{counts.idle}</div>
          </div>

          <div
            onClick={() => setStatusFilter("PARKED")}
            className={`p-2.5 rounded-xl border transition-all cursor-pointer ${
              statusFilter === "PARKED"
                ? "bg-blue-950/60 border-blue-500 text-white shadow"
                : "bg-slate-800/40 border-slate-700/60 text-slate-400 hover:text-slate-200"
            }`}
          >
            <div className="text-[11px] font-semibold text-blue-400">Parked / HQ</div>
            <div className="text-xl font-black text-blue-400 mt-0.5">{counts.parked}</div>
          </div>

          <div
            onClick={() => setStatusFilter("OFFLINE")}
            className={`p-2.5 rounded-xl border transition-all cursor-pointer ${
              statusFilter === "OFFLINE"
                ? "bg-slate-700/60 border-slate-500 text-white shadow"
                : "bg-slate-800/40 border-slate-700/60 text-slate-400 hover:text-slate-200"
            }`}
          >
            <div className="text-[11px] font-semibold text-slate-400">Offline</div>
            <div className="text-xl font-black text-slate-300 mt-0.5">{counts.offline}</div>
          </div>
        </div>
      </div>

      {/* Main Map & Vehicle Sidebar Workspace */}
      <div className="relative flex-1 flex flex-col lg:grid lg:grid-cols-12 lg:gap-4 lg:min-h-[640px] h-full w-full">
        {/* Left Vehicle Directory Panel */}
        <div className="lg:col-span-4 flex flex-col bg-white lg:border border-slate-200 shadow-sm overflow-hidden h-[45vh] lg:h-[640px] absolute inset-x-0 bottom-0 z-30 rounded-t-[24px] lg:rounded-2xl lg:relative shadow-[0_-8px_30px_rgba(0,0,0,0.12)] lg:shadow-sm flex-shrink-0">
          {/* Search & Status Filters */}
          <div className="p-3 lg:border-b border-slate-100 bg-white/95 backdrop-blur-xl lg:bg-slate-50/70 space-y-2 fixed top-0 left-0 right-0 z-40 pt-[calc(env(safe-area-inset-top)+1rem)] pb-4 px-4 rounded-b-[24px] shadow-sm lg:relative lg:pt-3 lg:pb-3 lg:rounded-none lg:shadow-none">
              {/* Mobile Top Toggle (Quartix Style) */}
              <div className="lg:hidden flex items-center justify-center mb-4">
                <div className="flex bg-slate-100/80 backdrop-blur rounded-full p-1 border border-slate-200 w-3/4 max-w-xs mx-auto">
                  <button className="flex-1 py-1.5 px-4 rounded-full bg-white text-emerald-700 font-bold text-xs shadow-sm flex items-center justify-center gap-2"><Truck className="w-3.5 h-3.5"/>Vehicles</button>
                  <button className="flex-1 py-1.5 px-4 rounded-full text-slate-500 font-bold text-xs flex items-center justify-center gap-2"><Layers className="w-3.5 h-3.5"/>Drivers</button>
                </div>
              </div>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search truck, driver, device ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-slate-800"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm("")}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Quick Status Pills */}
            <div className="flex items-center gap-1 overflow-x-auto pb-1 text-[11px] scrollbar-none">
              {(["ALL", "MOVING", "IDLE", "PARKED", "OFFLINE"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`px-2 py-0.5 rounded-lg font-bold uppercase transition-all whitespace-nowrap cursor-pointer ${
                    statusFilter === s
                      ? "bg-slate-900 text-white shadow-sm"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* Vehicle List */}
          <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
            {filteredVehicles.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">
                No vehicles matched your search filter.
              </div>
            ) : (
              filteredVehicles.map((v) => {
                const isSelected = selectedVehicleNo === v.vehicle_no;
                const isAks = v.vehicle_no === "AK-89078";
                const isMoving = v.status === "MOVING";
                const isIdle = v.status === "IDLE";

                return (
                  <div
                    key={v.vehicle_no}
                    onClick={() => handleSelectVehicle(v)}
                    className={`p-3 transition-all cursor-pointer ${
                      isSelected
                        ? "bg-blue-50/80 border-l-4 border-blue-600"
                        : "hover:bg-slate-50 border-l-4 border-transparent"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold text-xs ${
                            isMoving
                              ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                              : isIdle
                              ? "bg-amber-100 text-amber-800 border border-amber-200"
                              : "bg-slate-100 text-slate-700 border border-slate-200"
                          }`}
                        >
                          <Truck className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="flex items-center gap-1.5">
                            <span className="font-extrabold text-xs text-slate-900 tracking-tight">
                              {v.vehicle_no}
                            </span>
                            {isAks && (
                              <span className="px-1.5 py-0.2 rounded text-[9px] font-black bg-blue-600 text-white tracking-wider">
                                HARDWARE AKS
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 font-medium">
                            {v.driver_name || "Driver: Unassigned"}
                          </p>
                        </div>
                      </div>

                      {/* Status & Speed */}
                      <div className="text-right">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold ${
                            isMoving
                              ? "bg-emerald-100 text-emerald-700"
                              : isIdle
                              ? "bg-amber-100 text-amber-700"
                              : "bg-slate-100 text-slate-600"
                          }`}
                        >
                          {isMoving && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" />}
                          {v.speed > 0 ? `${Math.round(v.speed)} km/h` : v.status}
                        </span>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          {new Date(v.last_update).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Landmark / Location */}
                    <div className="mt-2 text-[11px] text-slate-600 flex items-center gap-1 truncate font-medium">
                      <MapPin className="w-3 h-3 text-slate-400 flex-shrink-0" />
                      <span className="truncate">{v.address || "Sri Lanka Logistics Corridor"}</span>
                    </div>

                    {/* Battery & Telemetry Indicators */}
                    <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500 pt-1.5 border-t border-slate-100/80">
                      <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1">
                          <BatteryCharging className="w-3 h-3 text-emerald-600" />
                          {v.battery ?? 100}%
                        </span>
                        <span className="flex items-center gap-1">
                          <Zap
                            className={`w-3 h-3 ${
                              v.ignition ? "text-amber-500" : "text-slate-300"
                            }`}
                          />
                          ACC: {v.ignition ? "ON" : "OFF"}
                        </span>
                      </div>
                      <span className="text-[10px] text-blue-600 font-semibold flex items-center gap-0.5">
                        Track <ChevronRight className="w-2.5 h-2.5" />
                      </span>
                    </div>

                    {isSelected && (
                      <div className="mt-3 pt-3 border-t border-slate-200/60 grid grid-cols-2 gap-2" onClick={e => e.stopPropagation()}>
                        <button 
                          className="px-2 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded border border-rose-200 text-[10px] font-bold flex items-center justify-center gap-1 transition-colors"
                          onClick={async () => {
                            try {
                              const r = await fetch("/api/gps/command", {
                                method: "POST",
                                body: JSON.stringify({ deviceId: v.device_id, vehicleNo: v.vehicle_no, command: "CUT_ENGINE" })
                              });
                              const d = await r.json();
                              alert(d.message || d.error);
                            } catch (e) {
                              alert("Failed to queue command");
                            }
                          }}
                        >
                          <ZapOff className="w-3 h-3" /> Cut Engine
                        </button>
                        <button 
                          className="px-2 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 rounded border border-emerald-200 text-[10px] font-bold flex items-center justify-center gap-1 transition-colors"
                          onClick={async () => {
                            try {
                              const r = await fetch("/api/gps/command", {
                                method: "POST",
                                body: JSON.stringify({ deviceId: v.device_id, vehicleNo: v.vehicle_no, command: "RESTORE_ENGINE" })
                              });
                              const d = await r.json();
                              alert(d.message || d.error);
                            } catch (e) {
                              alert("Failed to queue command");
                            }
                          }}
                        >
                          <Zap className="w-3 h-3" /> Restore Engine
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Map Canvas & Live Telemetry Overlay */}
        <div className="lg:col-span-8 flex flex-col bg-white lg:border border-slate-200 lg:rounded-2xl shadow-sm overflow-hidden lg:h-[640px] relative max-lg:absolute max-lg:inset-0 max-lg:z-0">
          {/* Leaflet Map DOM Container */}
          <div ref={mapContainerRef} className="w-full h-full z-0" />

          {/* Map Controls Floating Overlay (Top-Right) */}
          <div className="absolute top-3 right-3 z-10 flex flex-col gap-2">
            <div className="bg-white/95 backdrop-blur-md rounded-xl p-1.5 shadow-lg border border-slate-200 flex flex-col gap-1">
              <button
                type="button"
                onClick={() => {
                  if (mapInstanceRef.current) {
                    mapInstanceRef.current.setView([7.1278, 79.8845], 11);
                  }
                }}
                className="p-2 rounded-lg text-slate-700 hover:bg-slate-100 transition-colors text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                title="Fit all Sri Lanka logistics corridors"
              >
                <Layers className="w-4 h-4 text-blue-600" />
                <span className="text-[11px]">Fit Hubs</span>
              </button>

              <button
                type="button"
                onClick={() => setShowGeofences(!showGeofences)}
                className={`p-2 rounded-lg transition-colors text-xs font-semibold flex items-center gap-1.5 cursor-pointer ${
                  showGeofences ? "bg-blue-50 text-blue-700" : "text-slate-600 hover:bg-slate-100"
                }`}
                title="Toggle Geofence zones (Ports, FTZ, Seeduwa HQ)"
              >
                <Shield className="w-4 h-4 text-emerald-600" />
                <span className="text-[11px]">Geofences</span>
              </button>
            </div>
          </div>

          {/* Floating Selected Vehicle Telemetry Card (Bottom) */}
          {selectedVehicle && (
            <div className="absolute bottom-3 left-3 right-3 z-10 bg-slate-900/95 backdrop-blur-md text-white p-3.5 rounded-xl border border-slate-800 shadow-2xl">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-600 rounded-xl text-white flex-shrink-0">
                    <Truck className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-base font-extrabold font-mono tracking-tight">
                        {selectedVehicle.vehicle_no}
                      </span>
                      {selectedVehicle.device_id && (
                        <span className="text-[10px] px-1.5 py-0.5 bg-slate-800 text-slate-300 font-mono rounded">
                          ID: {selectedVehicle.device_id}
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          selectedVehicle.status === "MOVING"
                            ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                            : selectedVehicle.status === "IDLE"
                            ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                            : "bg-slate-800 text-slate-400"
                        }`}
                      >
                        {selectedVehicle.status}
                      </span>
                    </div>
                    <div className="text-xs text-slate-300 flex items-center gap-1 mt-0.5 truncate">
                      <MapPin className="w-3.5 h-3.5 text-blue-400 flex-shrink-0" />
                      <span className="truncate">{selectedVehicle.address || "Sri Lanka Corridor"}</span>
                    </div>
                  </div>
                </div>

                {/* Telemetry Numbers & Actions */}
                <div className="flex items-center gap-3 flex-wrap sm:flex-nowrap border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-800">
                  <div className="text-center px-2 py-1 bg-slate-800/80 rounded-lg">
                    <div className="text-[9px] text-slate-400 font-bold uppercase">Speed</div>
                    <div className="text-sm font-extrabold text-emerald-400 font-mono">
                      {Math.round(selectedVehicle.speed)} <span className="text-[10px]">km/h</span>
                    </div>
                  </div>

                  <div className="text-center px-2 py-1 bg-slate-800/80 rounded-lg">
                    <div className="text-[9px] text-slate-400 font-bold uppercase">Battery</div>
                    <div className="text-sm font-extrabold text-white font-mono">
                      {selectedVehicle.battery ?? 100}%
                    </div>
                  </div>

                  <div className="text-center px-2 py-1 bg-slate-800/80 rounded-lg">
                    <div className="text-[9px] text-slate-400 font-bold uppercase">Ignition</div>
                    <div className="text-sm font-extrabold text-amber-400 font-mono">
                      {selectedVehicle.ignition ? "ON" : "OFF"}
                    </div>
                  </div>

                  <a
                    href={`https://www.google.com/maps?q=${selectedVehicle.latitude},${selectedVehicle.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="p-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white transition-colors cursor-pointer text-xs flex items-center gap-1"
                    title="Open in Google Maps"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Google Maps</span>
                  </a>

                  <button
                    type="button"
                    onClick={() => setSelectedVehicleNo(null)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Advanced History Playback & Mileage UI */}
              <div className="mt-3 pt-3 border-t border-slate-800/80 flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <Navigation className="w-4 h-4 text-blue-400" />
                    <span className="text-xs font-bold text-slate-300">Historical Route Playback</span>
                  </div>
                  
                  <div className="flex flex-wrap items-center gap-2">
                    <input 
                      type="date" 
                      value={historyDate}
                      onChange={(e) => setHistoryDate(e.target.value)}
                      className="bg-slate-800 border border-slate-700 text-white text-xs rounded-lg px-2 py-1.5 focus:outline-none focus:border-blue-500"
                    />
                    <button 
                      onClick={() => setIsPlaybackMode(!isPlaybackMode)}
                      className={`text-xs font-bold px-3 py-1.5 rounded-lg transition-colors ${isPlaybackMode ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'}`}
                    >
                      {isPlaybackMode ? "Exit Playback" : "Enter Playback"}
                    </button>
                  </div>
                </div>

                {/* Scrubber and Mileage (Only visible if history points exist and we are in playback mode) */}
                {historyPoints.length > 0 ? (
                  isPlaybackMode ? (
                    <div className="flex flex-col gap-3 bg-slate-800/50 p-3 rounded-xl border border-slate-700/50">
                      {/* Controls Row */}
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center gap-2">
                          <button onClick={() => setIsPlaying(!isPlaying)} className="p-2 bg-blue-600 hover:bg-blue-500 rounded-lg text-white">
                            {isPlaying ? (
                              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="6" y="4" width="4" height="16"></rect><rect x="14" y="4" width="4" height="16"></rect></svg>
                            ) : (
                              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>
                            )}
                          </button>
                          
                          <select 
                            value={playbackSpeed}
                            onChange={(e) => setPlaybackSpeed(Number(e.target.value))}
                            className="bg-slate-900 border border-slate-700 text-xs text-white rounded-lg px-2 py-1.5"
                          >
                            <option value={1}>1x Speed</option>
                            <option value={2}>2x Speed</option>
                            <option value={5}>5x Speed</option>
                            <option value={10}>10x Speed</option>
                            <option value={20}>20x Speed</option>
                          </select>
                        </div>
                        
                        <div className="flex items-center gap-4 text-xs font-mono">
                          <div className="flex flex-col text-right">
                            <span className="text-slate-400">Est. Distance</span>
                            <span className="font-bold text-emerald-400">{routeDistance.toFixed(2)} km</span>
                          </div>
                          <div className="flex flex-col text-right border-l border-slate-700 pl-4">
                            <span className="text-slate-400">Est. Fuel Used</span>
                            <span className="font-bold text-rose-400">{(routeDistance / 4).toFixed(2)} L <span className="text-[9px] text-slate-500 font-sans">@ 4km/L</span></span>
                          </div>
                          <div className="flex flex-col text-right border-l border-slate-700 pl-4">
                            <span className="text-slate-400">Time</span>
                            <span className="font-bold text-blue-400">{playbackTime || "00:00:00"}</span>
                          </div>
                        </div>
                      </div>

                      {/* Scrubber Row */}
                      <div className="flex items-center gap-3">
                        <span className="text-[10px] text-slate-500 font-mono">
                          {new Date(historyPoints[0].recorded_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        <input 
                          type="range"
                          min={0}
                          max={historyPoints.length - 1}
                          value={playbackIndex}
                          onChange={(e) => {
                            setPlaybackIndex(Number(e.target.value));
                            setIsPlaying(false);
                          }}
                          className="flex-1 h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-blue-500"
                        />
                        <span className="text-[10px] text-slate-500 font-mono">
                          {new Date(historyPoints[historyPoints.length - 1].recorded_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                      Ready to play {historyPoints.length} recorded route points
                    </div>
                  )
                ) : (
                  <div className="text-[10px] text-slate-500 italic mt-1">No historical route points found for this date.</div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Geofence Hubs Overview Strip */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm hidden lg:block">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-blue-600" />
            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
              Sri Lanka Logistics Geofences & Transport Corridors
            </h3>
          </div>
          <span className="text-[11px] text-slate-500 font-medium">
            Automated arrival/departure detection enabled
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
          {geofences.map((gf) => (
            <div
              key={gf.id}
              onClick={() => {
                if (mapInstanceRef.current) {
                  mapInstanceRef.current.flyTo([gf.latitude, gf.longitude], 14, { duration: 1 });
                }
              }}
              className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-blue-50/60 hover:border-blue-300 transition-all cursor-pointer"
            >
              <div className="flex items-center justify-between">
                <span className="text-[9px] font-black uppercase px-1.5 py-0.2 rounded bg-slate-200 text-slate-700">
                  {gf.category}
                </span>
                <span className="text-[10px] text-slate-400 font-mono">{gf.radiusMeters}m</span>
              </div>
              <div className="font-bold text-slate-800 mt-1 truncate">{gf.name}</div>
              <div className="text-[10px] text-slate-500 truncate mt-0.5">{gf.description}</div>
            </div>
          ))}
        </div>
      </div>

      {/* AKS GPS Device Linking & Webhook Setup Modal */}
      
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
                       <div className="text-slate-500 mt-0.5">{gf.latitude}, {gf.longitude} ({gf.radiusMeters}m)</div>
                     </div>
                     <button onClick={async () => {
                       await fetch(`/api/gps/geofences?id=${gf.id}`, { method: "DELETE" });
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

      {showSetupModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200 p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-blue-100 text-blue-700 rounded-xl">
                  <Radio className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-slate-900">
                    AKS Hardware GPS Tracker Integration
                  </h3>
                  <p className="text-xs text-slate-500">
                    Connect device AK-89078 and other fleet trackers to your portal
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSetupModal(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Target Hardware Device Info from user portal */}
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
                  <div className="text-[10px] text-slate-500 font-semibold">Device ID</div>
                  <div className="font-extrabold text-slate-800 font-mono">9210089078</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 font-semibold">SIM Card No</div>
                  <div className="font-extrabold text-slate-800 font-mono">0781874171</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500 font-semibold">Base Location</div>
                  <div className="font-extrabold text-slate-800">Seeduwa HQ</div>
                </div>
              </div>
            </div>

            {/* Webhook Endpoint */}
            <div className="space-y-2">
              <label className="block text-xs font-bold text-slate-700">
                Inbound Telemetry Webhook URL
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={webhookUrl}
                  className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl text-slate-800"
                />
                <button
                  type="button"
                  onClick={handleCopyWebhook}
                  className="px-3 py-2 text-xs font-bold rounded-xl bg-slate-900 hover:bg-slate-800 text-white flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {copiedWebhook ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedWebhook ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                This endpoint accepts GT06, Concox, Aika, and JSON telemetry pushes via HTTP POST or GET pings.
              </p>
            </div>

            {/* Setup Instructions */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs space-y-2.5 text-slate-700">
              <div className="font-bold text-slate-900 flex items-center gap-1.5">
                <Info className="w-4 h-4 text-blue-600" />
                How to forward telemetry from your AKS Web Portal:
              </div>
              <ol className="list-decimal pl-4 space-y-1.5 text-[11px] leading-relaxed">
                <li>
                  In your GPS tracking portal (shown in your screenshot), open <b>Device Management</b> or <b>Data Forwarding</b>.
                </li>
                <li>
                  Set the forwarder HTTP URL to <code>https://transport.seranex.lk/api/gps/webhook</code>.
                </li>
                <li>
                  Alternatively, for SMS/GPRS direct tracker configuration, send SMS to SIM <code>0781874171</code>:
                  <div className="mt-1 font-mono bg-white p-1.5 rounded border border-slate-200 text-slate-800 text-[10px]">
                    SERVER,1,transport.seranex.lk,443,0#
                  </div>
                </li>
                <li>
                  Device pings will automatically refresh vehicle position, speed, and ignition status on the live map.
                </li>
              </ol>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setShowSetupModal(false)}
                className="px-4 py-2 text-xs font-bold rounded-xl bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Close Setup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
