"use client";

import {
  Archive,
  Bot,
  Calendar,
  Camera,
  CheckCircle2,
  Database,
  Download,
  FileCheck2,
  LogOut,
  Mail,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Upload,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { getDocTypeLabel, type PORequestRecord, type PublicPortalUser } from "@/lib/types";
import { DriversPanel } from "./DriversPanel";
import { ImportPastZipsModal } from "./ImportPastZipsModal";
import { InstallAppButton } from "./InstallAppButton";
import { MonthlySheetPanel } from "./MonthlySheetPanel";
import { StatusBadge } from "./StatusBadge";
import { UploadDispatchModal } from "./UploadDispatchModal";
import { WhatsAppAIModal } from "./WhatsAppAIModal";

export function AdminDashboard({
  user,
  demoMode,
}: {
  user: PublicPortalUser;
  demoMode: boolean;
}) {
  const router = useRouter();
  const [section, setSection] = useState<"DISPATCH" | "MONTHLY" | "DRIVERS" | "WHATSAPP">(
    "DISPATCH"
  );
  const [poTab, setPoTab] = useState<"OPEN" | "DOCS_STAGED" | "SUBMITTED">("OPEN");
  const [search, setSearch] = useState("");
  const [pos, setPos] = useState<PORequestRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [selectedPo, setSelectedPo] = useState<PORequestRecord | null>(null);
  const [showImportZips, setShowImportZips] = useState(false);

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
      setPos(data.pos || []);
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

  async function handleSyncMail() {
    setSyncing(true);
    setBanner(null);
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setBanner(data.error || "Sync failed");
        return;
      }
      const g = data.gmail || {};
      const t = data.titan || {};
      const totalNew = (g.insertedCount || 0) + (t.insertedCount || 0);
      const totalRem = (g.updatedReminders || 0) + (t.updatedReminders || 0);
      setBanner(
        `Mail Sync complete — New POs: ${totalNew}, Reminder updates: ${totalRem} (Gmail: ${g.connectedEmail || "not connected"}, Titan: ${t.enabled ? t.email : "disabled"}).`
      );
      await fetchPOs();
    } finally {
      setSyncing(false);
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
          `Demo Data loaded — ${data.posInserted} new PO(s), ${data.driversCreated} sample driver(s) (kasun / PIN 1111, nimal / PIN 2222).`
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

  const openList = pos.filter((p) => p.status !== "SUBMITTED");
  const stagedList = pos.filter((p) => p.status === "DOCS_STAGED");
  const submittedList = pos.filter((p) => p.status === "SUBMITTED");
  const reminderCount = openList.filter((p) => p.reminder_count > 0).length;

  const displayedList =
    poTab === "OPEN" ? openList : poTab === "DOCS_STAGED" ? stagedList : submittedList;

  return (
    <div className="min-h-screen bg-slate-50">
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
                Hayleys / Advantis Dispatch • Signed in as {user.full_name}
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
              onClick={handleSyncMail}
              disabled={syncing}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing..." : "Sync Gmail / Titan Now"}
            </button>

            <Link
              href="/driver"
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5"
            >
              <Camera className="w-3.5 h-3.5" />
              Driver View
            </Link>

            <Link
              href="/settings"
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-1.5"
            >
              <Settings className="w-3.5 h-3.5" />
              Settings &amp; Signature
            </Link>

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
            PO Dispatch ({openList.length})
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
            Monthly Sheet &amp; Auto-Match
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
            Driver Accounts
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
            WhatsApp + OpenRouter AI
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {banner && (
          <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-sm font-medium flex items-center justify-between gap-3">
            <span>{banner}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-xs font-bold text-blue-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {section === "MONTHLY" ? (
          <MonthlySheetPanel
            pos={pos}
            onOpenPoModal={(po) => setSelectedPo(po)}
            onRefreshAll={fetchPOs}
          />
        ) : section === "DRIVERS" ? (
          <DriversPanel />
        ) : section === "WHATSAPP" ? (
          <WhatsAppAIModal onMatchedAndAttached={fetchPOs} />
        ) : (
          <>
            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm">
                <div className="text-xs font-semibold text-slate-500">Pending Open POs</div>
                <div className="text-2xl font-extrabold text-slate-900 mt-1">
                  {openList.length}
                </div>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-blue-200 shadow-sm">
                <div className="text-xs font-semibold text-blue-700">Driver Docs Ready</div>
                <div className="text-2xl font-extrabold text-blue-700 mt-1">
                  {stagedList.length}
                </div>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-rose-200 shadow-sm">
                <div className="text-xs font-semibold text-rose-700">Urgent Reminders</div>
                <div className="text-2xl font-extrabold text-rose-700 mt-1">
                  {reminderCount}
                </div>
              </div>
              <div className="bg-white rounded-2xl p-4 border border-emerald-200 shadow-sm">
                <div className="text-xs font-semibold text-emerald-700">Submitted History</div>
                <div className="text-2xl font-extrabold text-emerald-700 mt-1">
                  {submittedList.length}
                </div>
              </div>
            </div>

            {/* Filter Tabs & Search */}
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
                  Pending POs ({openList.length})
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
                  Driver Uploaded ({stagedList.length})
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
                  Submitted History ({submittedList.length})
                </button>
                <button
                  type="button"
                  onClick={() => setShowImportZips(true)}
                  className="px-4 py-2 rounded-xl text-xs font-bold bg-emerald-50 border border-emerald-300 text-emerald-800 hover:bg-emerald-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                  Import Past ZIPs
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

            {/* PO Cards Grid */}
            {loading && pos.length === 0 ? (
              <div className="bg-white rounded-2xl p-10 text-center text-slate-500 border border-slate-200">
                Loading PO records...
              </div>
            ) : displayedList.length === 0 ? (
              <div className="bg-white rounded-2xl p-10 text-center border border-slate-200 space-y-3">
                <Sparkles className="w-8 h-8 text-slate-400 mx-auto" />
                <div>
                  <p className="font-bold text-slate-800">No POs in this tab</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {demoMode
                      ? 'Click "Load Demo Data" or sync Gmail/Titan to load POs.'
                      : 'Click "Sync Gmail / Titan Now" in the top bar to fetch live Hayleys / Advantis PO emails.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {displayedList.map((po) => {
                  const docs = po.documents || [];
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
                            </div>
                          </div>
                          <StatusBadge status={po.status} reminderCount={po.reminder_count} />
                          <p className="text-xs text-slate-500 truncate">
                            {po.email_subject || "CHITHILA PO REPORT"}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 text-xs bg-slate-50 rounded-xl p-3 border border-slate-100">
                          <div>
                            <span className="text-slate-500 block">Ref No</span>
                            <span className="font-semibold text-slate-800 break-all">
                              {po.ref_no || "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 block">Cusdec No</span>
                            <span className="font-semibold text-slate-800 break-all">
                              {po.cusdec_no || "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 block">Seal No</span>
                            <span className="font-semibold text-slate-800">
                              {po.seal_no || "—"}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500 block">Email Date</span>
                            <span className="font-semibold text-slate-800">
                              {new Date(po.email_received_at).toLocaleDateString()}
                            </span>
                          </div>
                        </div>

                        {docs.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {docs.map((d) => (
                              <span
                                key={d.id}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-semibold"
                              >
                                {getDocTypeLabel(d.doc_type, d.custom_label)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                        {po.status === "SUBMITTED" && po.zip_url ? (
                          <a
                            href={`${po.zip_url}${po.zip_url.includes("?") ? "&" : "?"}download=1`}
                            className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5"
                          >
                            <Download className="w-4 h-4" />
                            {po.zip_filename || `Po ${po.po_number}.zip`}
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setSelectedPo(po)}
                            className="flex-1 py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <Upload className="w-4 h-4" />
                            {docs.length > 0
                              ? `Review (${docs.length}) & Reply All`
                              : "Upload & Reply All"}
                          </button>
                        )}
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
          onClose={() => setSelectedPo(null)}
          onUpdated={fetchPOs}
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
    </div>
  );
}
