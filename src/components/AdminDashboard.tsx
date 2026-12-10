"use client";

import {
  Archive,
  Bell,
  Bot,
  Brain,
  Calendar,
  Camera,
  CheckCircle2,
  Circle,
  Database,
  Download,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  Filter,
  LogOut,
  Mail,
  Navigation,
  PlusCircle,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  Truck,
  Upload,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { filterPORequests } from "@/lib/poFilters";
import type { PORequestRecord, PaymentStatus, PublicPortalUser, RefLookupBundle } from "@/lib/types";
import { getPoDocChecklist } from "@/lib/types";
import { AddManualPOModal } from "./AddManualPOModal";
import { DriversPanel } from "./DriversPanel";
import { HiresPanel } from "./HiresPanel";
import { ImportPastZipsModal } from "./ImportPastZipsModal";
import { InstallAppButton } from "./InstallAppButton";
import { InvoiceGeneratorModal } from "./InvoiceGeneratorModal";
import { MonthlySheetPanel } from "./MonthlySheetPanel";
import { RefLookupModal } from "./RefLookupModal";
import { StatusBadge } from "./StatusBadge";
import { UploadDispatchModal } from "./UploadDispatchModal";
import { WhatsAppAIModal } from "./WhatsAppAIModal";
import { ZipPreviewModal } from "./ZipPreviewModal";
import { DigitalBookView } from "./DigitalBookView";
import { TrashBinModal } from "./TrashBinModal";
import { StatementModal } from "./StatementModal";
import { AirForcePassPanel } from "./AirForcePassPanel";
import GpsFleetPanel from "./GpsFleetPanel";
import GpsReportsPanel from "./GpsReportsPanel";
import { SecondBrainPanel } from "./SecondBrainPanel";

function playPoPingChime() {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = "sine";
    osc1.frequency.setValueAtTime(880, now);
    osc1.frequency.setValueAtTime(1174.66, now + 0.12);
    gain1.gain.setValueAtTime(0.08, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.42);
  } catch {
    // Audio playback blocked before user interaction
  }
}

function showWebAppNotification(po: PORequestRecord, isReminder: boolean) {
  if (typeof window === "undefined" || !("Notification" in window)) return;
  if (Notification.permission !== "granted") return;

  const title = isReminder
    ? `Reminder: Hayleys PO ${po.po_number}`
    : `New Hayleys PO: ${po.po_number}`;
  const body = `Lorry: ${po.vehicle_no || "N/A"} â€¢ ${new Date(
    po.email_received_at || po.created_at
  ).toLocaleString()}`;

  try {
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.ready
        .then((reg) =>
          reg.showNotification(title, {
            body,
            icon: "/images/chithila-logo.png",
            tag: `po-${po.po_number}`,
          })
        )
        .catch(() => {
          new Notification(title, { body, icon: "/images/chithila-logo.png" });
        });
    } else {
      new Notification(title, { body, icon: "/images/chithila-logo.png" });
    }
  } catch {
    // Ignore browser notification exceptions
  }
}

export function AdminDashboard({
  user,
  demoMode,
}: {
  user: PublicPortalUser;
  demoMode: boolean;
}) {
  const router = useRouter();
  const [section, setSection] = useState<
    "DISPATCH" | "HIRES" | "MONTHLY" | "DRIVERS" | "PASSES" | "WHATSAPP" | "GPS" | "REPORTS" | "BRAIN"
  >("DISPATCH");
  const [poTab, setPoTab] = useState<"OPEN" | "DOCS_STAGED" | "SUBMITTED">("OPEN");
  const [search, setSearch] = useState("");
  const [vehicleFilter, setVehicleFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState<"ALL" | "EMAIL" | "MANUAL">("ALL");
  const [docsFilter, setDocsFilter] = useState<
    "ALL" | "INCOMPLETE" | "MISSING_INVOICE" | "MISSING_TIME_SHEET"
  >("ALL");
  const [paymentFilter, setPaymentFilter] = useState<"ALL" | PaymentStatus>("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showFilters, setShowFilters] = useState(false);

  const [pos, setPos] = useState<PORequestRecord[]>([]);
  const [allBundles, setAllBundles] = useState<RefLookupBundle[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [autoPollEnabled, setAutoPollEnabled] = useState(true);
  const [notifPerm, setNotifPerm] = useState<string>("default");
  const [liveGmailStatus, setLiveGmailStatus] = useState<{
    connectedEmail: string | null;
    titanEnabled?: boolean;
    titanEmail?: string | null;
    lastCheckedAt: string | null;
    error?: string | null;
  }>({ connectedEmail: null, titanEnabled: false, titanEmail: null, lastCheckedAt: null, error: null });
  const [dbHealth, setDbHealth] = useState<{
    checked: boolean;
    persistentReady: boolean;
    label: string;
    error: string | null;
  }>({ checked: false, persistentReady: true, label: "", error: null });
  const [seeding, setSeeding] = useState(false);
  const [zippingPoId, setZippingPoId] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [newPoAlert, setNewPoAlert] = useState<PORequestRecord | null>(null);
  const [selectedPo, setSelectedPo] = useState<PORequestRecord | null>(null);
  const [previewZipPo, setPreviewZipPo] = useState<PORequestRecord | null>(null);
  const [showManualInvoice, setShowManualInvoice] = useState(false);
  const [invoicePrefillBundle, setInvoicePrefillBundle] = useState<RefLookupBundle | null>(null);
  const [showRefLookup, setShowRefLookup] = useState(false);
  const [showAddManualPo, setShowAddManualPo] = useState(false);
  const [showImportZips, setShowImportZips] = useState(false);
  const [showTrashBin, setShowTrashBin] = useState(false);
  const [showStatement, setShowStatement] = useState(false);

  const syncInFlightRef = useRef(false);
  const knownPoStateRef = useRef<Map<string, number>>(new Map());
  const initializedKnownRef = useRef(false);
  const handledDeepLinkRef = useRef(false);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((h) => {
        if (!h) return;
        const ready = Boolean(
          h.mongoConnected || h.postgresConfigured || h.supabaseConfigured
        );
        const label = h.mongoConnected
          ? "MongoDB Cloud + GridFS Connected"
          : h.mongoConfigured
            ? "MongoDB Configured But Disconnected!"
            : h.postgresConfigured
              ? "PostgreSQL Connected"
              : h.supabaseConfigured
                ? "Supabase Connected"
                : "Local Disk Storage Only (Check DB Env)";
        setDbHealth({
          checked: true,
          persistentReady: ready,
          label,
          error: h.mongoError || null,
        });
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const t = setTimeout(() => {
      setNotifPerm(Notification.permission);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  async function requestWebNotifications() {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    const perm = await Notification.requestPermission();
    setNotifPerm(perm);
    if (perm === "granted") {
      playPoPingChime();
      setBanner("Web app PO notifications enabled! You will get a ping whenever a new PO arrives.");
    }
  }

  const fetchPOs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ status: "ALL" });
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`/api/po?${params.toString()}`);
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const data = await res.json();
      const loaded = (data.pos || []) as PORequestRecord[];
      setPos(loaded);
      setAllBundles(data.bundles || []);

      // Handle ?po=<PO_NUMBER> deep link from WhatsApp / Discord / Web notification
      if (!handledDeepLinkRef.current && typeof window !== "undefined") {
        const targetPoNum = new URLSearchParams(window.location.search).get("po");
        if (targetPoNum) {
          const match = loaded.find(
            (p) => p.po_number.toLowerCase() === targetPoNum.trim().toLowerCase()
          );
          if (match) {
            handledDeepLinkRef.current = true;
            setSelectedPo(match);
            if (match.status === "SUBMITTED") setPoTab("SUBMITTED");
          }
        }
      }

      // Detect newly arrived POs / reminders (even if discovered by 24/7 server poller)
      if (!search.trim()) {
        if (!initializedKnownRef.current) {
          const map = new Map<string, number>();
          for (const p of loaded) map.set(p.id, p.reminder_count);
          knownPoStateRef.current = map;
          initializedKnownRef.current = true;
        } else {
          for (const p of loaded) {
            const prevRem = knownPoStateRef.current.get(p.id);
            const isNew = prevRem === undefined;
            const isNewReminder = prevRem !== undefined && p.reminder_count > prevRem;
            if (isNew || isNewReminder) {
              knownPoStateRef.current.set(p.id, p.reminder_count);
              setNewPoAlert(p);
              playPoPingChime();
              showWebAppNotification(p, isNewReminder);
            }
          }
        }
      }
    } catch {
      setBanner("Could not refresh PO list (network error). Tap Check Emails Now or refresh.");
    } finally {
      setLoading(false);
    }
  }, [search, router]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchPOs();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchPOs]);

  const runPollSync = useCallback(async () => {
    if (syncInFlightRef.current) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;

    syncInFlightRef.current = true;
    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ background: true, force: false }),
      });
      if (!res.ok) return;
      const data = await res.json();
      const g = data.gmail || {};
      const t = data.titan || {};

      setLiveGmailStatus({
        connectedEmail: g.connectedEmail || null,
        titanEnabled: Boolean(t.enabled),
        titanEmail: t.email || null,
        lastCheckedAt: data.syncedAt || new Date().toISOString(),
        error: g.error || null,
      });

      // Always refresh PO list on poll so server-side 24/7 discoveries appear within 10s
      await fetchPOs();
    } catch {
      // Silent background poll failure; manual sync surfaces full details
    } finally {
      syncInFlightRef.current = false;
    }
  }, [fetchPOs]);

  // Ping Gmail every 10 seconds for new PO emails
  useEffect(() => {
    if (!autoPollEnabled) return;
    const initialTimer = setTimeout(() => {
      void runPollSync();
    }, 300);
    const interval = setInterval(() => {
      void runPollSync();
    }, 10_000);
    return () => {
      clearTimeout(initialTimer);
      clearInterval(interval);
    };
  }, [autoPollEnabled, runPollSync]);

  async function handleSyncMail() {
    if (syncInFlightRef.current) return;
    syncInFlightRef.current = true;
    setSyncing(true);
    setBanner(null);
    try {
      const res = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true, background: false }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner(data.error || "Sync failed");
        return;
      }
      const g = data.gmail || {};
      const t = data.titan || {};
      const totalNew = (g.insertedCount || 0) + (t.insertedCount || 0);
      const totalRem = (g.updatedReminders || 0) + (t.updatedReminders || 0);
      const totalSentMatched = g.markedSubmittedCount || 0;

      setLiveGmailStatus({
        connectedEmail: g.connectedEmail || null,
        titanEnabled: Boolean(t.enabled),
        titanEmail: t.email || null,
        lastCheckedAt: data.syncedAt || new Date().toISOString(),
        error: g.error || null,
      });

      const gmailLabel = g.error
        ? `error: ${g.error}`
        : g.connectedEmail || "not connected (connect in Settings)";
      const titanLabel = t.error
        ? `error: ${t.error}`
        : t.enabled
          ? t.email
          : "disabled";

      setBanner(
        `Mail Sync complete â€” New POs: ${totalNew}, Reminder updates: ${totalRem}${
          totalSentMatched > 0 ? `, Marked Sent from Gmail: ${totalSentMatched}` : ""
        } (Gmail: ${gmailLabel}, Titan: ${titanLabel}).`
      );
      await fetchPOs();
    } catch {
      setBanner("Network error while checking emails. Please try again.");
    } finally {
      setSyncing(false);
      syncInFlightRef.current = false;
    }
  }

  async function handleQuickMarkSent(po: PORequestRecord) {
    try {
      const res = await fetch(`/api/po/${po.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "SUBMITTED" }),
      });
      if (res.ok) {
        setBanner(`Marked PO ${po.po_number} as Sent.`);
        await fetchPOs();
      } else {
        const data = await res.json().catch(() => ({}));
        setBanner(data.error || `Could not mark PO ${po.po_number} as Sent.`);
      }
    } catch {
      setBanner(`Network error while marking PO ${po.po_number} as Sent.`);
    }
  }

  async function handleQuickMakeZip(po: PORequestRecord) {
    setZippingPoId(po.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/po/${po.id}/zip`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markSubmitted: false, cleanFileNames: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner(data.error || `Failed to create ZIP for PO ${po.po_number}`);
        return;
      }
      setBanner(
        `Created ${data.zipFilename} (${data.includedFiles?.length || 0} file(s)). Click Download ZIP on PO ${po.po_number}.`
      );
      await fetchPOs();
    } catch {
      setBanner(`Network error while creating ZIP for PO ${po.po_number}.`);
    } finally {
      setZippingPoId(null);
    }
  }

  async function handleDeletePoCard(po: PORequestRecord) {
    if (
      !confirm(`Delete PO ${po.po_number} and all its staged documents? This cannot be undone.`)
    ) {
      return;
    }
    try {
      const res = await fetch(`/api/po/${po.id}`, { method: "DELETE" });
      if (res.ok) {
        setBanner(`Deleted PO ${po.po_number}.`);
        await fetchPOs();
      } else {
        const data = await res.json().catch(() => ({}));
        setBanner(data.error || `Could not delete PO ${po.po_number}.`);
      }
    } catch {
      setBanner(`Network error while deleting PO ${po.po_number}.`);
    }
  }

  async function handleCyclePaymentStatus(po: PORequestRecord) {
    const current = po.payment_status || "UNBILLED";
    const next: PaymentStatus =
      current === "UNBILLED" ? "INVOICED" : current === "INVOICED" ? "PAID" : "UNBILLED";
    try {
      const res = await fetch(`/api/po/${po.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ payment_status: next }),
      });
      if (res.ok) {
        await fetchPOs();
      } else {
        const data = await res.json().catch(() => ({}));
        setBanner(data.error || "Could not update payment status.");
      }
    } catch {
      setBanner("Network error while updating payment status.");
    }
  }

  async function handleLoadDemo() {
    setSeeding(true);
    setBanner(null);
    try {
      const res = await fetch("/api/demo/seed", { method: "POST" });
      const data = await res.json();
      if (res.ok) {
        setBanner(
          `Demo Data loaded â€” ${data.posInserted} new PO(s), ${data.driversCreated} sample driver(s) (kasun / PIN 1111, nimal / PIN 2222).`
        );
        await fetchPOs();
      }
    } finally {
      setSeeding(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/login", { method: "DELETE" });
    router.push("/login");
    router.refresh();
  }

  const uniqueVehicles = useMemo(() => {
    const set = new Set<string>();
    for (const p of pos) {
      if (p.vehicle_no?.trim()) set.add(p.vehicle_no.trim().toUpperCase());
    }
    return Array.from(set).sort();
  }, [pos]);

  const filteredPos = useMemo(() => {
    return filterPORequests(pos, {
      vehicle: vehicleFilter,
      source: sourceFilter,
      docs: docsFilter,
      payment: paymentFilter,
      dateFrom,
      dateTo,
    });
  }, [pos, vehicleFilter, sourceFilter, docsFilter, paymentFilter, dateFrom, dateTo]);

  const exportCsvUrl = useMemo(() => {
    const params = new URLSearchParams({ status: "ALL" });
    if (search.trim()) params.set("search", search.trim());
    if (vehicleFilter !== "ALL") params.set("vehicle", vehicleFilter);
    if (sourceFilter !== "ALL") params.set("source", sourceFilter);
    if (docsFilter !== "ALL") params.set("docs", docsFilter);
    if (paymentFilter !== "ALL") params.set("payment", paymentFilter);
    if (dateFrom) params.set("dateFrom", dateFrom);
    if (dateTo) params.set("dateTo", dateTo);
    return `/api/po/export?${params.toString()}`;
  }, [search, vehicleFilter, sourceFilter, docsFilter, paymentFilter, dateFrom, dateTo]);

  const openList = filteredPos.filter((p) => p.status !== "SUBMITTED");
  const stagedList = filteredPos.filter((p) => p.status === "DOCS_STAGED");
  const submittedList = filteredPos.filter((p) => p.status === "SUBMITTED");
  const reminderCount = openList.filter((p) => p.reminder_count > 0).length;

  const billingStats = useMemo(() => {
    let invoicedLkr = 0;
    let paidLkr = 0;
    for (const p of filteredPos) {
      const amt = Number(p.invoice_amount || 0);
      if (!amt) continue;
      if (p.payment_status === "PAID") paidLkr += amt;
      else if (p.payment_status === "INVOICED") invoicedLkr += amt;
    }
    return { invoicedLkr, paidLkr };
  }, [filteredPos]);

  const displayedList =
    poTab === "OPEN" ? openList : poTab === "DOCS_STAGED" ? stagedList : submittedList;

  const hasActiveFilters =
    vehicleFilter !== "ALL" ||
    sourceFilter !== "ALL" ||
    docsFilter !== "ALL" ||
    paymentFilter !== "ALL" ||
    Boolean(dateFrom) ||
    Boolean(dateTo);

  return (
    <div className="min-h-screen bg-slate-50 overflow-x-hidden">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-sm overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/chithila-logo.png"
                alt="Chithila Transport"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight">
                  Chithila Transport PO Portal
                </h1>
                {demoMode && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-amber-500/20 text-amber-300 border border-amber-400/30">
                    Demo Mode
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-400">
                Hayleys / Advantis Dispatch â€¢ Signed in as {user.full_name}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <InstallAppButton />
            {demoMode && (
              <button
                type="button"
                onClick={handleLoadDemo}
                disabled={seeding}
                className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Database className="w-3.5 h-3.5 text-amber-400" />
                {seeding ? "Seeding..." : "Load Demo Data"}
              </button>
            )}

            <button
              type="button"
              onClick={requestWebNotifications}
              className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border cursor-pointer ${
                notifPerm === "granted"
                  ? "bg-blue-950/60 border-blue-700 text-blue-200"
                  : "bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700"
              }`}
              title="Turn on sound & popup alerts on this screen when a new PO email arrives"
            >
              <Bell className="w-3.5 h-3.5" />
              {notifPerm === "granted" ? "Alerts ON" : "Turn On Alerts"}
            </button>

            <button
              type="button"
              onClick={() => setAutoPollEnabled((v) => !v)}
              title={
                liveGmailStatus.error
                  ? `Gmail error: ${liveGmailStatus.error}`
                  : liveGmailStatus.connectedEmail
                    ? `Checking ${liveGmailStatus.connectedEmail} every 10 seconds`
                    : "Gmail not connected yet â€” connect in Settings"
              }
              className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border cursor-pointer ${
                autoPollEnabled
                  ? liveGmailStatus.connectedEmail
                    ? "bg-emerald-950/60 border-emerald-700 text-emerald-200"
                    : "bg-amber-950/50 border-amber-700 text-amber-200"
                  : "bg-slate-800 border-slate-700 text-slate-300"
              }`}
            >
              <span
                className={`w-2 h-2 rounded-full ${
                  autoPollEnabled
                    ? liveGmailStatus.connectedEmail
                      ? "bg-emerald-400 animate-pulse"
                      : "bg-amber-400"
                    : "bg-slate-500"
                }`}
              />
              {autoPollEnabled ? "Auto Email: ON" : "Auto Email: OFF"}
            </button>

            <button
              type="button"
              onClick={handleSyncMail}
              disabled={syncing}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Checking..." : "Check Emails Now"}
            </button>

            <Link
              href="/driver"
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5"
            >
              <Camera className="w-3.5 h-3.5" />
              Driver Page
            </Link>

            {user?.role !== "GPS_VIEWER" && (<Link
              href="/settings"
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5"
            >
              <Settings className="w-3.5 h-3.5" />
              Settings
            </Link>)}

            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-xl bg-slate-800 hover:bg-rose-700 text-slate-200 cursor-pointer"
              title="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation Strip */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto border-t border-slate-800/80">
          <button
            type="button"
            onClick={() => setSection("DISPATCH")}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              section === "DISPATCH"
                ? "border-blue-500 text-white"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            PO List ({openList.length})
          </button>
          <button
            type="button"
            onClick={() => setSection("HIRES")}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              section === "HIRES"
                ? "border-blue-500 text-white"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            <Truck className="w-3.5 h-3.5 text-indigo-400" />
            Trips (No PO Yet)
          </button>
          <button
            type="button"
            onClick={() => setSection("MONTHLY")}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              section === "MONTHLY"
                ? "border-blue-500 text-white"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            <Calendar className="w-3.5 h-3.5 text-sky-400" />
            Driver Uploads & Book
          </button>
          <button
            type="button"
            onClick={() => setSection("DRIVERS")}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              section === "DRIVERS"
                ? "border-blue-500 text-white"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Drivers
          </button>
          <button
            type="button"
            onClick={() => setSection("PASSES")}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              section === "PASSES"
                ? "border-sky-500 text-white"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            <Shield className="w-3.5 h-3.5 text-sky-400" />
            Air Force Passes
          </button>
          <button
            type="button"
            onClick={() => setSection("WHATSAPP")}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              section === "WHATSAPP"
                ? "border-blue-500 text-white"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            <Bot className="w-3.5 h-3.5 text-emerald-400" />
            WhatsApp &amp; QR
          </button>
          <button
            type="button"
            onClick={() => setSection("GPS")}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              section === "GPS"
                ? "border-blue-500 text-white"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <Navigation className="w-3.5 h-3.5 text-blue-400" />
            Live GPS Fleet
          </button>
          <button
            type="button"
            onClick={() => setSection("REPORTS")}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              section === "REPORTS"
                ? "border-purple-500 text-white"
                : "border-transparent text-slate-400 hover:text-white"
            }`}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-purple-400"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
            GPS Reports
          </button>
          <button
            type="button"
            onClick={() => setSection("BRAIN")}
            className={`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer ${
              section === "BRAIN"
                ? "border-purple-500 text-purple-300"
                : "border-transparent text-purple-400/80 hover:text-purple-200"
            }`}
          >
            <Brain className="w-3.5 h-3.5 text-purple-400" />
            Second Brain &amp; Memorae
          </button>

          <div className="flex-1" />

          <button
            type="button"
            onClick={() => setShowStatement(true)}
            className="px-4 py-2.5 text-xs font-bold text-amber-300 hover:text-amber-100 flex items-center gap-1.5 whitespace-nowrap"
          >
            ðŸ“‘ Statements
          </button>
          <button
            type="button"
            onClick={() => setShowTrashBin(true)}
            className="px-4 py-2.5 text-xs font-bold text-slate-400 hover:text-white flex items-center gap-1.5 whitespace-nowrap"
          >
            ðŸ—‘ï¸ Trash
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {newPoAlert && (
          <div className="p-4 rounded-2xl bg-emerald-600 text-white shadow-lg flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Bell className="w-5 h-5 shrink-0 animate-bounce" />
              <div className="text-sm">
                <strong>New PO Update: PO {newPoAlert.po_number}</strong>{" "}
                ({newPoAlert.vehicle_no || "No Lorry"}) â€¢{" "}
                {new Date(
                  newPoAlert.email_received_at || newPoAlert.created_at
                ).toLocaleString()}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedPo(newPoAlert);
                  setNewPoAlert(null);
                }}
                className="px-3.5 py-1.5 rounded-xl bg-white text-emerald-800 text-xs font-bold cursor-pointer"
              >
                Open PO {newPoAlert.po_number}
              </button>
              <button
                type="button"
                onClick={() => setNewPoAlert(null)}
                className="px-2.5 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {banner && (
          <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-sm font-medium flex items-center justify-between gap-3">
            <span>{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs font-bold text-blue-700 hover:underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {dbHealth.checked && !dbHealth.persistentReady && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-semibold flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Database Warning ({dbHealth.label}):</strong>{" "}
              {dbHealth.error
                ? `Cloud DB error: ${dbHealth.error}. Check MONGODB_URI / DATABASE_URL in server settings and download a backup first.`
                : "No cloud database connected right now â€” download an Excel/JSON backup in Settings until MongoDB or PostgreSQL is connected."}
            </span>
            <Link
              href="/settings"
              className="px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-bold shrink-0"
            >
              Check DB &amp; Backup
            </Link>
          </div>
        )}

        {liveGmailStatus.lastCheckedAt && !liveGmailStatus.connectedEmail && !liveGmailStatus.titanEnabled && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex flex-wrap items-center justify-between gap-2">
            <span>
              {liveGmailStatus.error
                ? `Gmail sync issue (${liveGmailStatus.error}). Reconnect Gmail in Settings to keep receiving PO emails and sending replies.`
                : <>Gmail 24/7 sync is waiting for OAuth authorization on this server. Connect <strong>chithilatransport01@gmail.com</strong> in Settings to receive Hayleys PO emails, reply directly, and send instant WhatsApp / Discord / Web pings.</>}
            </span>
            <Link
              href="/settings"
              className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold shrink-0"
            >
              Connect Gmail in Settings
            </Link>
          </div>
        )}

        {section === "PASSES" ? (
          <AirForcePassPanel />
        ) : section === "BRAIN" ? (
          <SecondBrainPanel />
        ) : section === "GPS" ? (
          <GpsFleetPanel />
        ) : section === "REPORTS" ? (
          <GpsReportsPanel />
        ) : section === "HIRES" ? (
          <HiresPanel
            pos={pos}
            onOpenPoModal={(po) => setSelectedPo(po)}
            onRefreshAll={fetchPOs}
          />
        ) : section === "MONTHLY" ? (
          <div className="space-y-6">
            <DigitalBookView bundles={allBundles} onRefresh={fetchPOs} />
            <MonthlySheetPanel
              pos={pos}
              onOpenPoModal={(po) => setSelectedPo(po)}
              onRefreshAll={fetchPOs}
            />
          </div>
        ) : section === "DRIVERS" ? (
          <DriversPanel />
        ) : section === "WHATSAPP" ? (
          <WhatsAppAIModal onMatchedAndAttached={fetchPOs} />
        ) : (
          <>
            {/* Summary & Billing Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm">
                <div className="text-xs font-semibold text-slate-500">Waiting POs</div>
                <div className="text-2xl font-extrabold text-slate-900 mt-1">
                  {openList.length}
                </div>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-blue-200 shadow-sm">
                <div className="text-xs font-semibold text-blue-700">Ready with Files</div>
                <div className="text-2xl font-extrabold text-blue-700 mt-1">
                  {stagedList.length}
                </div>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-rose-200 shadow-sm">
                <div className="text-xs font-semibold text-rose-700">Reminders</div>
                <div className="text-2xl font-extrabold text-rose-700 mt-1">
                  {reminderCount}
                </div>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-emerald-200 shadow-sm">
                <div className="text-xs font-semibold text-emerald-700">Sent POs</div>
                <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                  {submittedList.length}
                </div>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-indigo-200 shadow-sm col-span-2 sm:col-span-1">
                <div className="text-xs font-semibold text-indigo-700">Money (LKR)</div>
                <div className="text-sm font-extrabold text-slate-900 mt-1">
                  To Collect: {billingStats.invoicedLkr.toLocaleString()}
                </div>
                <div className="text-xs font-bold text-emerald-700">
                  Paid: {billingStats.paidLkr.toLocaleString()}
                </div>
              </div>
            </div>

            {/* Filter Tabs & Search */}
            <div className="space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setPoTab("OPEN")}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                      poTab === "OPEN"
                        ? "bg-slate-900 text-white"
                        : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    Waiting POs ({openList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPoTab("DOCS_STAGED")}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                      poTab === "DOCS_STAGED"
                        ? "bg-blue-600 text-white"
                        : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <FileCheck2 className="w-3.5 h-3.5" />
                    Ready with Files ({stagedList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPoTab("SUBMITTED")}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
                      poTab === "SUBMITTED"
                        ? "bg-emerald-600 text-white"
                        : "bg-white border border-slate-300 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Sent POs ({submittedList.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddManualPo(true)}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    Add PO
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setInvoicePrefillBundle(null);
                      setShowManualInvoice(true);
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    Make Invoice
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowRefLookup(true)}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Find by Ref No
                  </button>
                  <a
                    href={exportCsvUrl}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-white border border-slate-300 text-slate-800 hover:bg-slate-100 flex items-center gap-1.5"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    Download Excel (CSV)
                  </a>
                  <button
                    type="button"
                    onClick={() => setShowImportZips(true)}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-50 border border-emerald-300 text-emerald-800 hover:bg-emerald-100 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Upload Old ZIPs
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowFilters((v) => !v)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-bold border flex items-center gap-1.5 cursor-pointer ${
                      hasActiveFilters || showFilters
                        ? "bg-blue-50 border-blue-300 text-blue-800"
                        : "bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <Filter className="w-3.5 h-3.5" />
                    Filters{hasActiveFilters ? " â€¢" : ""}
                  </button>
                </div>

                <div className="relative w-full md:w-96">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder='Search PO ("Po 6530010932"), Lorry ("DAC-1694"), Ref...'
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              {showFilters && (
                <div className="bg-white rounded-2xl border border-slate-200 p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">Vehicle / Lorry</label>
                    <select
                      value={vehicleFilter}
                      onChange={(e) => setVehicleFilter(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                    >
                      <option value="ALL">All Vehicles</option>
                      {uniqueVehicles.map((v) => (
                        <option key={v} value={v}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">Source</label>
                    <select
                      value={sourceFilter}
                      onChange={(e) =>
                        setSourceFilter(e.target.value as "ALL" | "EMAIL" | "MANUAL")
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                    >
                      <option value="ALL">All Sources</option>
                      <option value="EMAIL">Email POs</option>
                      <option value="MANUAL">Manual POs</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">Docs Checklist</label>
                    <select
                      value={docsFilter}
                      onChange={(e) =>
                        setDocsFilter(
                          e.target.value as
                            | "ALL"
                            | "INCOMPLETE"
                            | "MISSING_INVOICE"
                            | "MISSING_TIME_SHEET"
                        )
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                    >
                      <option value="ALL">All Docs</option>
                      <option value="INCOMPLETE">Incomplete Docs</option>
                      <option value="MISSING_INVOICE">Missing Invoice</option>
                      <option value="MISSING_TIME_SHEET">Missing Time Sheet</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">Payment</label>
                    <select
                      value={paymentFilter}
                      onChange={(e) => setPaymentFilter(e.target.value as "ALL" | PaymentStatus)}
                      className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                    >
                      <option value="ALL">All Billing</option>
                      <option value="UNBILLED">Unbilled</option>
                      <option value="INVOICED">Invoiced</option>
                      <option value="PAID">Paid</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-600 mb-1">From Date</label>
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div className="flex flex-col justify-between">
                    <div>
                      <label className="block font-bold text-slate-600 mb-1">To Date</label>
                      <input
                        type="date"
                        value={dateTo}
                        onChange={(e) => setDateTo(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                      />
                    </div>
                    {hasActiveFilters && (
                      <button
                        type="button"
                        onClick={() => {
                          setVehicleFilter("ALL");
                          setSourceFilter("ALL");
                          setDocsFilter("ALL");
                          setPaymentFilter("ALL");
                          setDateFrom("");
                          setDateTo("");
                        }}
                        className="mt-1 text-right text-blue-700 font-bold hover:underline cursor-pointer"
                      >
                        Reset Filters
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* PO Cards Grid */}
            {loading && pos.length === 0 ? (
              <div className="bg-white rounded-2xl p-10 text-center text-slate-500 border border-slate-200">
                Loading PO records...
              </div>
            ) : displayedList.length === 0 ? (
              <div className="bg-white rounded-2xl p-10 text-center border border-slate-200 space-y-3">
                <Sparkles className="w-8 h-8 text-slate-400 mx-auto" />
                <div>
                  <p className="font-bold text-slate-800">No POs in this view</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {hasActiveFilters
                      ? "Try clearing your active filters above."
                      : demoMode
                        ? 'Click "Load Demo Data", "Add Manual PO", or sync Gmail/Titan to load POs.'
                        : 'Click "Add Manual PO" or "Sync Gmail / Titan Now" to fetch live Hayleys / Advantis PO emails.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {displayedList.map((po) => {
                  const docs = po.documents || [];
                  const isZippingThis = zippingPoId === po.id;
                  const checklist = getPoDocChecklist(po);
                  const payStatus = po.payment_status || "UNBILLED";

                  return (
                    <div
                      key={po.id}
                      className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-4 hover:border-slate-300 transition"
                    >
                      <div className="space-y-3 min-w-0">
                        <div className="space-y-2 min-w-0">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 flex-wrap min-w-0">
                              <span className="text-lg font-extrabold text-slate-900">
                                PO {po.po_number}
                              </span>
                              <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-xs font-bold">
                                {po.vehicle_no || "N/A"}
                              </span>
                              {po.mail_provider === "manual" && (
                                <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold">
                                  Manual
                                </span>
                              )}
                              {po.transport_ref_no && (
                                <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-bold">
                                  {po.transport_ref_no}
                                </span>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeletePoCard(po)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Delete PO"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge status={po.status} reminderCount={po.reminder_count} />
                            <button
                              type="button"
                              onClick={() => handleCyclePaymentStatus(po)}
                              title="Click to cycle payment status (Unbilled -> Invoiced -> Paid)"
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold border cursor-pointer ${
                                payStatus === "PAID"
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : payStatus === "INVOICED"
                                    ? "bg-indigo-50 text-indigo-800 border-indigo-200"
                                    : "bg-slate-100 text-slate-600 border-slate-200"
                              }`}
                            >
                              {payStatus === "PAID"
                                ? "Paid"
                                : payStatus === "INVOICED"
                                  ? "Bill Sent"
                                  : "Not Billed"}
                              {po.invoice_amount
                                ? ` â€¢ LKR ${Number(po.invoice_amount).toLocaleString()}`
                                : ""}
                            </button>
                          </div>

                          <p className="text-xs text-slate-500 truncate">
                            {po.email_subject || "CHITHILA PO REPORT"}
                          </p>
                          {po.from_email && (
                            <p className="text-[11px] text-slate-500 truncate">
                              Reply To: <span className="font-semibold text-slate-700">{po.from_email}</span>
                            </p>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 text-xs bg-slate-50 rounded-xl p-3 border border-slate-100">
                          <div>
                            <span className="text-slate-500 block">Ref No</span>
                            <span className="font-semibold text-slate-800 break-all">
                              {po.ref_no || "â€”"}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 block">Cusdec No</span>
                            <span className="font-semibold text-slate-800 break-all">
                              {po.cusdec_no || "â€”"}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 block">
                              {po.invoice_number ? "Invoice No" : "Seal No"}
                            </span>
                            <span className="font-semibold text-slate-800">
                              {po.invoice_number || po.seal_no || "â€”"}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 block">Email / Entry Date</span>
                            <span className="font-semibold text-slate-800">
                              {new Date(po.email_received_at).toLocaleDateString()}
                            </span>
                          </div>
                        </div>

                        {/* Doc Completeness Checklist */}
                        <div className="flex flex-wrap gap-1">
                          {checklist.items.map((item) => (
                            <span
                              key={item.docType}
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                item.present
                                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                                  : "bg-slate-50 text-slate-400 border-slate-200"
                              }`}
                            >
                              {item.present ? (
                                <CheckCircle2 className="w-2.5 h-2.5 text-emerald-600" />
                              ) : (
                                <Circle className="w-2.5 h-2.5 text-slate-300" />
                              )}
                              {item.label}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
                        {po.zip_url && (
                          <>
                            <a
                              href={`${po.zip_url}${po.zip_url.includes("?") ? "&" : "?"}download=1`}
                              className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 whitespace-nowrap"
                            >
                              <Download className="w-4 h-4" />
                              {po.zip_filename || `Po ${po.po_number}.zip`}
                            </a>
                            <button
                              type="button"
                              onClick={() => setPreviewZipPo(po)}
                              className="py-2.5 px-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                              title="Preview files inside ZIP"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                          </>
                        )}

                        {po.status !== "SUBMITTED" && docs.length > 0 && (
                          <button
                            type="button"
                            disabled={isZippingThis}
                            onClick={() => handleQuickMakeZip(po)}
                            className="py-2.5 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 text-emerald-800 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                            title={`Create Po ${po.po_number}.zip`}
                          >
                            <Archive className="w-4 h-4" />
                            {isZippingThis ? "Zipping..." : po.zip_url ? "Re-ZIP" : "Make ZIP"}
                          </button>
                        )}

                        {po.status !== "SUBMITTED" && (
                          <button
                            type="button"
                            onClick={() => handleQuickMarkSent(po)}
                            className="py-2.5 px-3 rounded-xl bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-800 text-xs font-bold flex items-center justify-center gap-1 cursor-pointer"
                            title="Already emailed / sent? Move to Sent POs tab"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Mark Sent
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setSelectedPo(po)}
                          className="flex-1 py-2.5 px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Upload className="w-4 h-4" />
                          {po.status === "SUBMITTED"
                            ? "View Files / Re-ZIP"
                            : docs.length > 0
                              ? `Files (${docs.length}) & Send`
                              : "Add Files / Make ZIP"}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>

      {selectedPo && (
        <UploadDispatchModal
          key={selectedPo.id}
          po={selectedPo}
          demoMode={demoMode}
          onClose={() => setSelectedPo(null)}
          onUpdated={fetchPOs}
        />
      )}

      {previewZipPo && (
        <ZipPreviewModal po={previewZipPo} onClose={() => setPreviewZipPo(null)} />
      )}

      {showManualInvoice && (
        <InvoiceGeneratorModal
          initialBundle={invoicePrefillBundle}
          onClose={() => {
            setShowManualInvoice(false);
            setInvoicePrefillBundle(null);
          }}
          onSavedToPo={async () => {
            await fetchPOs();
          }}
          onSavedRecord={async () => {
            await fetchPOs();
          }}
        />
      )}

      {showRefLookup && (
        <RefLookupModal
          onClose={() => setShowRefLookup(false)}
          onOpenPo={(po) => {
            setShowRefLookup(false);
            setSelectedPo(po);
            if (po.status === "SUBMITTED") setPoTab("SUBMITTED");
          }}
          onOpenInvoiceFromBundle={(bundle) => {
            setShowRefLookup(false);
            setInvoicePrefillBundle(bundle);
            setShowManualInvoice(true);
          }}
        />
      )}

      {showAddManualPo && (
        <AddManualPOModal
          onClose={() => setShowAddManualPo(false)}
          onCreated={async (createdPo, openDispatchModal) => {
            await fetchPOs();
            if (openDispatchModal) {
              setSelectedPo(createdPo);
            }
          }}
          onOpenExistingPo={(existing) => setSelectedPo(existing)}
        />
      )}

      {showImportZips && (
        <ImportPastZipsModal
          onClose={() => setShowImportZips(false)}
          onImported={async () => {
            await fetchPOs();
            setPoTab("SUBMITTED");
          }}
        />
      )}

      {showTrashBin && (
        <TrashBinModal
          isOpen={showTrashBin}
          onClose={() => setShowTrashBin(false)}
          onRestored={async () => {
            await fetchPOs();
          }}
        />
      )}

      {showStatement && (
        <StatementModal
          isOpen={showStatement}
          onClose={() => setShowStatement(false)}
        />
      )}
    </div>
  );
}
