"use client";

import {
  Calendar,
  Camera,
  CheckCircle2,
  FileText,
  FolderPlus,
  LogOut,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { enhanceDocumentImage } from "@/lib/scanEnhance";
import {
  DOC_TYPES,
  getDocTypeLabel,
  type DocType,
  type DriverDailyUploadRecord,
  type PORequestRecord,
  type PublicPortalUser,
} from "@/lib/types";
import { InstallAppButton } from "./InstallAppButton";
import { StatusBadge } from "./StatusBadge";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DriverPortal({ user }: { user: PublicPortalUser }) {
  const router = useRouter();
  const [driverTab, setDriverTab] = useState<"DAILY" | "BY_PO">("DAILY");

  // --- Mode 1: Daily Trip Scan (By Date + Lorry, NO PO number needed) ---
  const [lang, setLang] = useState<"EN" | "SI">("EN");
  const [tripStartedAt, setTripStartedAt] = useState("");
  const [tripFinishedAt, setTripFinishedAt] = useState("");
  const [battaAmount, setBattaAmount] = useState("");
  const [advanceAmount, setAdvanceAmount] = useState("");
  const [tripDate, setTripDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [vehicleNo, setVehicleNo] = useState(user.assigned_vehicle || "");
  const [dailyDocType, setDailyDocType] = useState<DocType>("GATE_PASS");
  const [dailyCustomLabel, setDailyCustomLabel] = useState("");
  const [dailyPoNumber, setDailyPoNumber] = useState("");
  const [dailyFiles, setDailyFiles] = useState<File[]>([]);
  const [dailyNotes, setDailyNotes] = useState("");
  const [convertToPdf, setConvertToPdf] = useState(true);
  const [enhanceScan, setEnhanceScan] = useState(true);
  const [dailyUploading, setDailyUploading] = useState(false);
  const [dailyFeedback, setDailyFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);
  const [myDailyLogs, setMyDailyLogs] = useState<DriverDailyUploadRecord[]>([]);

  // --- Mode 2: Direct PO Upload ---
  const [pos, setPos] = useState<PORequestRecord[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedPo, setSelectedPo] = useState<PORequestRecord | null>(null);
  const [docType, setDocType] = useState<DocType>("GATE_PASS");
  const [customLabel, setCustomLabel] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [notes, setNotes] = useState("");
  const [uploading, setUploading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const selectedPoId = selectedPo?.id;

  const fetchDailyLogs = useCallback(async () => {
    const res = await fetch("/api/driver-logs");
    if (res.ok) {
      const data = await res.json();
      setMyDailyLogs(data.uploads || []);
    }
  }, []);

  const fetchPOs = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ status: "OPEN" });
      if (search.trim()) params.set("search", search.trim());
      const res = await fetch(`/api/po?${params.toString()}`);
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const data = await res.json();
      setPos(data.pos || []);
      if (selectedPoId) {
        const refreshed = (data.pos || []).find((p: PORequestRecord) => p.id === selectedPoId);
        if (refreshed) setSelectedPo(refreshed);
      }
    } finally {
      setLoading(false);
    }
  }, [search, router, selectedPoId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchPOs();
      fetchDailyLogs();
    }, 180);
    return () => clearTimeout(timer);
  }, [fetchPOs, fetchDailyLogs]);

  async function handleLogout() {
    await fetch("/api/auth/login", { method: "DELETE" });
    router.push("/login");
    router.refresh();
  }

  async function processPickedFiles(picked: File[], applyEnhance: boolean): Promise<File[]> {
    if (!applyEnhance) return picked;
    const processed: File[] = [];
    for (const f of picked) {
      if (f.type.startsWith("image/")) {
        processed.push(await enhanceDocumentImage(f));
      } else {
        processed.push(f);
      }
    }
    return processed;
  }

  async function handleDailyFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files || []);
    e.target.value = "";
    if (!picked.length) return;
    const out = await processPickedFiles(picked, enhanceScan);
    setDailyFiles((prev) => [...prev, ...out]);
  }

  async function handleFilePick(e: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(e.target.files || []);
    e.target.value = "";
    if (!picked.length) return;
    const out = await processPickedFiles(picked, enhanceScan);
    setFiles((prev) => [...prev, ...out]);
  }

  async function handleDailySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!dailyFiles.length) return;
    setDailyUploading(true);
    setDailyFeedback(null);

    try {
      const fd = new FormData();
      fd.set("tripDate", tripDate);
      fd.set("vehicleNo", vehicleNo || user.assigned_vehicle || "UNSPECIFIED");
      fd.set("docType", dailyDocType);
      if (dailyDocType === "OTHER" && dailyCustomLabel.trim()) {
        fd.set("customLabel", dailyCustomLabel.trim());
      }
      if (dailyPoNumber.trim()) {
        fd.set("poNumber", dailyPoNumber.trim());
      }
      if (dailyNotes.trim()) fd.set("notes", dailyNotes.trim());
      if (tripStartedAt) fd.set("tripStartedAt", tripStartedAt);
      if (tripFinishedAt) fd.set("tripFinishedAt", tripFinishedAt);
      if (tripStartedAt && tripFinishedAt) {
        const [sh, sm] = tripStartedAt.split(":").map(Number);
        const [eh, em] = tripFinishedAt.split(":").map(Number);
        const durHrs = (eh * 60 + em - (sh * 60 + sm)) / 60;
        const wait = Math.max(0, Math.round((durHrs - 3) * 10) / 10);
        if (wait > 0) fd.set("waitingHours", String(wait));
      }
      if (battaAmount) fd.set("battaAmount", battaAmount);
      if (advanceAmount) fd.set("advanceAmount", advanceAmount);
      fd.set("convertToPdf", String(convertToPdf));
      for (const f of dailyFiles) {
        fd.append("files", f);
      }

      const res = await fetch("/api/driver-logs", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setDailyFeedback({ type: "err", text: data.error || "Upload failed" });
        return;
      }

      const matchedText =
        data.matchStats?.matched > 0
          ? ` Auto-matched to ${data.matchStats.matched} Hayleys PO(s)!`
          : " Saved by Date & Lorry — will auto-match when Hayleys PO email arrives.";

      setDailyFiles([]);
      setDailyNotes("");
      setDailyCustomLabel("");
      setDailyPoNumber("");
      setTripStartedAt("");
      setTripFinishedAt("");
      setBattaAmount("");
      setAdvanceAmount("");
      setDailyFeedback({
        type: "ok",
        text: `Converted & saved ${data.uploads?.length || 1} PDF(s) for ${tripDate}.${matchedText}`,
      });
      await Promise.all([fetchDailyLogs(), fetchPOs()]);
    } catch {
      setDailyFeedback({ type: "err", text: "Network error while saving daily scan." });
    } finally {
      setDailyUploading(false);
    }
  }

  async function handleDeleteDailyLog(id: string) {
    const res = await fetch(`/api/driver-logs?id=${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (res.ok) await fetchDailyLogs();
  }

  async function handleUploadToOffice(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedPo || files.length === 0) return;

    setUploading(true);
    setFeedback(null);

    try {
      const fd = new FormData();
      fd.set("docType", docType);
      fd.set("convertToPdf", String(convertToPdf));
      if (docType === "OTHER" && customLabel.trim()) {
        fd.set("customLabel", customLabel.trim());
      }
      if (notes.trim()) fd.set("notes", notes.trim());
      for (const f of files) {
        fd.append("files", f);
      }

      const res = await fetch(`/api/po/${selectedPo.id}/stage`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Upload failed" });
        return;
      }

      setFiles([]);
      setNotes("");
      setCustomLabel("");
      setSelectedPo(data.po);
      setFeedback({
        type: "ok",
        text: `Saved ${data.uploaded?.length || 1} PDF/document(s) for PO ${selectedPo.po_number}.`,
      });
      await fetchPOs();
    } catch {
      setFeedback({ type: "err", text: "Network error while uploading." });
    } finally {
      setUploading(false);
    }
  }

  async function handleRemoveDoc(docId: string) {
    if (!selectedPo) return;
    const res = await fetch(
      `/api/po/${selectedPo.id}/stage?docId=${encodeURIComponent(docId)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      await fetchPOs();
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-24 overflow-x-hidden">
      {/* Mobile-First Sticky Header */}
      <header className="sticky top-0 z-30 bg-slate-900 text-white shadow-md">
        <div className="max-w-xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-sm overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/chithila-logo.png"
                alt="Chithila Transport"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold truncate">{user.full_name}</div>
              <div className="text-xs text-slate-300 flex items-center gap-2">
                <span>Built-In PDF Scanner</span>
                {user.assigned_vehicle && (
                  <span className="px-1.5 py-0.5 rounded bg-blue-500/25 text-blue-200 font-semibold">
                    {user.assigned_vehicle}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLang((l) => (l === "EN" ? "SI" : "EN"))}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white transition flex items-center gap-1 shadow-sm"
              title="Switch language between Sinhala and English"
            >
              <span>🌐</span>
              <span>{lang === "EN" ? "සිංහල" : "English"}</span>
            </button>
            <InstallAppButton compact />
            {user.role === "ADMIN" && (
              <button
                type="button"
                onClick={() => router.push("/dashboard")}
                className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold"
              >
                Admin
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                fetchPOs();
                fetchDailyLogs();
              }}
              aria-label="Refresh"
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              className="p-2 rounded-lg bg-slate-800 hover:bg-rose-700"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mode Switcher: Daily Trip Scan (No PO Needed) vs By PO Number */}
        <div className="max-w-xl mx-auto px-4 pb-3">
          <div className="grid grid-cols-2 gap-1.5 bg-slate-800 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setDriverTab("DAILY")}
              className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                driverTab === "DAILY"
                  ? "bg-blue-600 text-white shadow"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {lang === "SI" ? "දෛනික ලේඛන (PO අනවශ්‍යයි)" : "Daily Scan (No PO Needed)"}
            </button>
            <button
              type="button"
              onClick={() => setDriverTab("BY_PO")}
              className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                driverTab === "BY_PO"
                  ? "bg-blue-600 text-white shadow"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              {lang === "SI" ? `PO අංකයෙන් (${pos.length})` : `By PO Number (${pos.length})`}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-xl mx-auto px-4 pt-4 space-y-4">
        {driverTab === "DAILY" ? (
          <>
            {/* Mode 1: Day-to-Day Trip Scanner (Replaces CamScanner!) */}
            <form
              onSubmit={handleDailySubmit}
              className="bg-white rounded-2xl p-5 shadow-sm border border-slate-200 space-y-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Scan Today&apos;s Trip Documents
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    No PO number needed — photos automatically convert into a crisp PDF and
                    match POs at month-end.
                  </p>
                </div>
                <Sparkles className="w-5 h-5 text-blue-600 shrink-0" />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Trip Date
                  </label>
                  <div className="relative">
                    <Calendar className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="date"
                      required
                      value={tripDate}
                      onChange={(e) => setTripDate(e.target.value)}
                      className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    {lang === "SI" ? "ලොරි / වාහන අංකය" : "Lorry / Vehicle No"}
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 41-4239"
                    value={vehicleNo}
                    onChange={(e) => setVehicleNo(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm font-bold uppercase"
                  />
                </div>
              </div>

              {/* One-Tap Trip Timestamps & Detention Calculator */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                <div className="text-xs font-bold text-slate-700 flex items-center justify-between">
                  <span>⏱️ {lang === "SI" ? "ගමන් වේලාවන් (One-Tap Time)" : "Trip Start / Finish Time"}</span>
                  {tripStartedAt && tripFinishedAt && (
                    <span className="text-[11px] font-bold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                      {(() => {
                        const [sh, sm] = tripStartedAt.split(":").map(Number);
                        const [eh, em] = tripFinishedAt.split(":").map(Number);
                        const dur = (eh * 60 + em - (sh * 60 + sm)) / 60;
                        const wait = Math.max(0, Math.round((dur - 3) * 10) / 10);
                        return wait > 0
                          ? `${dur.toFixed(1)} hrs (${wait} hrs Detention)`
                          : `${dur.toFixed(1)} hrs total`;
                      })()}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const now = new Date();
                      const timeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
                      setTripStartedAt(timeStr);
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                      tripStartedAt
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "bg-emerald-50 text-emerald-800 border border-emerald-300 hover:bg-emerald-100"
                    }`}
                  >
                    <span>▶️</span>
                    <span>{tripStartedAt ? `${lang === "SI" ? "ආරම්භය" : "Started"}: ${tripStartedAt}` : (lang === "SI" ? "ගමන ආරම්භ කළා" : "Trip Started")}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const now = new Date();
                      const timeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
                      setTripFinishedAt(timeStr);
                    }}
                    className={`py-2 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition ${
                      tripFinishedAt
                        ? "bg-blue-600 text-white shadow-sm"
                        : "bg-blue-50 text-blue-800 border border-blue-300 hover:bg-blue-100"
                    }`}
                  >
                    <span>⏹️</span>
                    <span>{tripFinishedAt ? `${lang === "SI" ? "අවසානය" : "Finished"}: ${tripFinishedAt}` : (lang === "SI" ? "ගමන අවසන් කළා" : "Trip Finished")}</span>
                  </button>
                </div>

                {/* Driver Batta & Advance inputs */}
                <div className="grid grid-cols-2 gap-2 pt-1 border-t border-slate-200">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                      {lang === "SI" ? "බත්තා මුදල (LKR)" : "Driver Batta (LKR)"}
                    </label>
                    <input
                      type="number"
                      placeholder="e.g. 1500"
                      value={battaAmount}
                      onChange={(e) => setBattaAmount(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-0.5">
                      {lang === "SI" ? "අත්තිකාරම් මුදල (LKR)" : "Advance Taken (LKR)"}
                    </label>
                    <input
                      type="number"
                      placeholder="e.g. 500"
                      value={advanceAmount}
                      onChange={(e) => setAdvanceAmount(e.target.value)}
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold bg-white"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  {lang === "SI" ? "ලේඛන වර්ගය (Document Type)" : "Document Type"}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {DOC_TYPES.map((dt) => {
                    const siMap: Record<string, string> = {
                      GATE_PASS: "ගේට් පාස් (Gate Pass)",
                      BOI_PASS: "බීඕඅයි පාස් (BOI Pass)",
                      TIME_SHEET: "ටයිම් ෂීට් (Time Sheet)",
                      WEIGHT_SLIP: "බර කිරුම් පත්‍රිකාව",
                      CUSDEC: "කස්ටම් / Cusdec",
                      INVOICE: "ඉන්වොයිස් (Invoice)",
                      PAYMENT_SLIP: "ගෙවීම් රිසිට්පත",
                      OTHER: "වෙනත් (Other)",
                    };
                    const labelText = lang === "SI" ? (siMap[dt.value] || dt.label) : dt.label;
                    return (
                      <button
                        key={dt.value}
                        type="button"
                        onClick={() => setDailyDocType(dt.value)}
                        className={`text-left p-2.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                          dailyDocType === dt.value
                            ? "bg-blue-600 text-white border-blue-600"
                            : "bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100"
                        }`}
                      >
                        {labelText}
                      </button>
                    );
                  })}
                </div>
                {dailyDocType === "OTHER" && (
                  <input
                    type="text"
                    placeholder="Enter document name (e.g. Weighbridge Slip)"
                    value={dailyCustomLabel}
                    onChange={(e) => setDailyCustomLabel(e.target.value)}
                    className="mt-2 w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                )}
                {dailyDocType === "INVOICE" && (
                  <input
                    type="text"
                    placeholder="PO Number on Invoice (optional — auto-detected if readable)"
                    value={dailyPoNumber}
                    onChange={(e) => setDailyPoNumber(e.target.value)}
                    className="mt-2 w-full px-3 py-2 rounded-xl border border-blue-300 bg-blue-50/40 text-sm font-semibold"
                  />
                )}
              </div>

              {/* Built-In Scanner Buttons + Auto-PDF Options */}
              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col items-center justify-center gap-1.5 py-4 px-3 rounded-xl bg-blue-50 border-2 border-dashed border-blue-400 text-blue-800 font-bold text-xs cursor-pointer hover:bg-blue-100">
                    <Camera className="w-6 h-6" />
                    <span>Scan Page (Camera)</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleDailyFilePick}
                      className="hidden"
                    />
                  </label>

                  <label className="flex flex-col items-center justify-center gap-1.5 py-4 px-3 rounded-xl bg-slate-50 border-2 border-dashed border-slate-300 text-slate-800 font-bold text-xs cursor-pointer hover:bg-slate-100">
                    <FolderPlus className="w-6 h-6" />
                    <span>Gallery / PDF</span>
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      multiple
                      onChange={handleDailyFilePick}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap gap-4 text-xs text-slate-700 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={convertToPdf}
                      onChange={(e) => setConvertToPdf(e.target.checked)}
                    />
                    Auto-Convert Scans to PDF
                  </label>
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={enhanceScan}
                      onChange={(e) => setEnhanceScan(e.target.checked)}
                    />
                    CamScanner B&amp;W Contrast
                  </label>
                </div>

                {dailyFiles.length > 0 && (
                  <div className="space-y-2">
                    {dailyFiles.map((f, idx) => (
                      <div
                        key={`${f.name}-${idx}`}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                          <span className="font-semibold text-slate-900 truncate">
                            Page {idx + 1}: {f.name}
                          </span>
                          <span className="text-slate-500 shrink-0">
                            ({formatBytes(f.size)})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setDailyFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1 text-rose-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <input
                type="text"
                value={dailyNotes}
                onChange={(e) => setDailyNotes(e.target.value)}
                placeholder="Trip note (e.g. Katunayake Gate 2, or PO if known)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />

              {dailyFeedback && (
                <div
                  className={`p-3 rounded-xl text-xs font-semibold border ${
                    dailyFeedback.type === "ok"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-rose-50 border-rose-200 text-rose-800"
                  }`}
                >
                  {dailyFeedback.text}
                </div>
              )}

              <button
                type="submit"
                disabled={dailyUploading || dailyFiles.length === 0}
                className="w-full py-3.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                {dailyUploading
                  ? "Converting to PDF & Saving..."
                  : `Convert ${dailyFiles.length || ""} Page(s) to PDF & Save`}
              </button>
            </form>

            {/* Driver's Daily Upload History */}
            <div className="bg-white rounded-2xl p-4 shadow-sm border border-slate-200 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                My Daily Uploaded Scans ({myDailyLogs.length})
              </h3>
              {myDailyLogs.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No daily scans uploaded yet. Scan your Gate Pass or BOI Pass above!
                </p>
              ) : (
                <div className="space-y-2">
                  {myDailyLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-900">{log.trip_date}</span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-bold text-[10px]">
                            {log.vehicle_no}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-bold text-[10px]">
                            {getDocTypeLabel(log.doc_type, log.custom_label)}
                          </span>
                          {log.matched_po_number ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                              PO {log.matched_po_number}
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                              Queued
                            </span>
                          )}
                        </div>
                        <p className="text-slate-600 truncate mt-0.5">{log.file_name}</p>
                      </div>
                      {log.status === "UNMATCHED" && (
                        <button
                          type="button"
                          onClick={() => handleDeleteDailyLog(log.id)}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        ) : (
          <>
            {/* Mode 2: Search & Upload by Specific PO Number */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search lorry no (41-4239), PO or Ref..."
                className="w-full pl-10 pr-4 py-3 rounded-xl bg-white border border-slate-300 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {loading && pos.length === 0 ? (
              <div className="bg-white rounded-2xl p-8 text-center text-slate-500 border border-slate-200">
                Loading open trips &amp; POs...
              </div>
            ) : pos.length === 0 ? (
              <div className="bg-white rounded-2xl p-8 text-center border border-slate-200">
                <p className="text-slate-700 font-semibold">No open POs found</p>
                <p className="text-xs text-slate-500 mt-1">
                  Use &ldquo;Daily Scan (No PO Needed)&rdquo; to upload documents by date &amp;
                  lorry!
                </p>
              </div>
            ) : (
              pos.map((po) => {
                const isAssigned =
                  user.assigned_vehicle &&
                  po.vehicle_no.toLowerCase() === user.assigned_vehicle.toLowerCase();
                const docCount = po.documents?.length || 0;

                return (
                  <div
                    key={po.id}
                    className={`bg-white rounded-2xl p-4 shadow-sm border-2 transition ${
                      isAssigned ? "border-blue-500" : "border-slate-200"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-2.5">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-lg font-extrabold text-slate-900 tracking-tight">
                            {po.vehicle_no || "Lorry N/A"}
                          </span>
                          {isAssigned && (
                            <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-blue-600 text-white">
                              Your Lorry
                            </span>
                          )}
                        </div>
                        <div className="text-sm font-bold text-blue-700 mt-0.5">
                          PO {po.po_number}
                        </div>
                      </div>
                      <StatusBadge status={po.status} reminderCount={po.reminder_count} />
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-xl p-3 border border-slate-100 mb-3">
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
                        <span className="text-slate-500 block">Container / Size</span>
                        <span className="font-semibold text-slate-800">
                          {po.container_no || "—"}{" "}
                          {po.vehicle_size ? `(${po.vehicle_size})` : ""}
                        </span>
                      </div>
                    </div>

                    {docCount > 0 && (
                      <div className="mb-3 flex flex-wrap gap-1.5">
                        {po.documents!.map((d) => (
                          <span
                            key={d.id}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 text-[11px] font-semibold"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {getDocTypeLabel(d.doc_type, d.custom_label)}
                          </span>
                        ))}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPo(po);
                        setFiles([]);
                        setFeedback(null);
                      }}
                      className="w-full py-3.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      <Camera className="w-4 h-4" />
                      {docCount > 0
                        ? `Scan / Add More Docs (${docCount} uploaded)`
                        : "Scan / Add Documents"}
                    </button>
                  </div>
                );
              })
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom-Sheet Upload Drawer for Specific PO */}
      {selectedPo && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full max-w-xl rounded-t-3xl sm:rounded-2xl max-h-[92vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Upload Docs • PO {selectedPo.po_number}
                </h2>
                <p className="text-xs text-slate-500">
                  Lorry {selectedPo.vehicle_no} • Cusdec {selectedPo.cusdec_no || "N/A"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPo(null)}
                className="p-2 rounded-full hover:bg-slate-100 text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUploadToOffice} className="p-5 space-y-5">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  1. What document are you scanning?
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {DOC_TYPES.map((dt) => (
                    <button
                      key={dt.value}
                      type="button"
                      onClick={() => setDocType(dt.value)}
                      className={`text-left p-2.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                        docType === dt.value
                          ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                          : "bg-slate-50 text-slate-800 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      <div>{dt.label}</div>
                    </button>
                  ))}
                </div>
                {docType === "OTHER" && (
                  <input
                    type="text"
                    placeholder="Enter document name"
                    value={customLabel}
                    onChange={(e) => setCustomLabel(e.target.value)}
                    className="mt-2.5 w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
                  />
                )}
              </div>

              <div className="space-y-2.5">
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex flex-col items-center justify-center gap-1.5 py-4 px-3 rounded-xl bg-blue-50 border-2 border-dashed border-blue-300 text-blue-800 font-semibold text-xs cursor-pointer hover:bg-blue-100">
                    <Camera className="w-6 h-6" />
                    <span>Take Photo</span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={handleFilePick}
                      className="hidden"
                    />
                  </label>

                  <label className="flex flex-col items-center justify-center gap-1.5 py-4 px-3 rounded-xl bg-slate-50 border-2 border-dashed border-slate-300 text-slate-800 font-semibold text-xs cursor-pointer hover:bg-slate-100">
                    <FolderPlus className="w-6 h-6" />
                    <span>PDF / Gallery</span>
                    <input
                      type="file"
                      accept="application/pdf,image/*"
                      multiple
                      onChange={handleFilePick}
                      className="hidden"
                    />
                  </label>
                </div>

                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={convertToPdf}
                    onChange={(e) => setConvertToPdf(e.target.checked)}
                  />
                  Auto-Convert Scanned Photos to PDF (Replaces CamScanner)
                </label>

                {files.length > 0 && (
                  <div className="space-y-2">
                    {files.map((f, idx) => (
                      <div
                        key={`${f.name}-${idx}`}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                          <p className="font-semibold text-slate-900 truncate">{f.name}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1.5 text-rose-600 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Note for Office (Optional)"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />

              {feedback && (
                <div
                  className={`p-3 rounded-xl text-sm font-medium border ${
                    feedback.type === "ok"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-rose-50 border-rose-200 text-rose-800"
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              <button
                type="submit"
                disabled={uploading || files.length === 0}
                className="w-full py-4 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                {uploading ? "Saving..." : `Send ${files.length || ""} File(s) to Office`}
              </button>

              {(selectedPo.documents?.length || 0) > 0 && (
                <div className="pt-3 border-t border-slate-200">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                    Already Uploaded for PO {selectedPo.po_number}
                  </h3>
                  <div className="space-y-2">
                    {selectedPo.documents!.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="inline-block font-bold text-emerald-900">
                            {getDocTypeLabel(doc.doc_type, doc.custom_label)}
                          </span>
                          <p className="text-slate-700 truncate">{doc.file_name}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleRemoveDoc(doc.id)}
                          className="p-1.5 text-rose-600 rounded-lg shrink-0"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
