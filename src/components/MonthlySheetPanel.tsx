"use client";

import {
  Calendar,
  CheckCircle2,
  Eye,
  Link2,
  RefreshCw,
  Send,
  Sparkles,
  Truck,
  Wand2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  getDocTypeLabel,
  type DriverDailyUploadRecord,
  type PORequestRecord,
} from "@/lib/types";
import { StatusBadge } from "./StatusBadge";

export function MonthlySheetPanel({
  pos,
  onOpenPoModal,
  onRefreshAll,
}: {
  pos: PORequestRecord[];
  onOpenPoModal: (po: PORequestRecord) => void;
  onRefreshAll: () => Promise<void>;
}) {
  const [monthFilter, setMonthFilter] = useState<string>("ALL");
  const [uploads, setUploads] = useState<DriverDailyUploadRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [matching, setMatching] = useState(false);
  const [batchSending, setBatchSending] = useState(false);
  const [manualLinks, setManualLinks] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);

  const loadUploads = useCallback(async () => {
    setLoading(true);
    try {
      const qs = monthFilter !== "ALL" ? `?month=${encodeURIComponent(monthFilter)}` : "";
      const res = await fetch(`/api/driver-logs${qs}`);
      if (res.ok) {
        const data = await res.json();
        setUploads(data.uploads || []);
      }
    } finally {
      setLoading(false);
    }
  }, [monthFilter]);

  useEffect(() => {
    let active = true;
    const qs = monthFilter !== "ALL" ? `?month=${encodeURIComponent(monthFilter)}` : "";
    fetch(`/api/driver-logs${qs}`)
      .then((res) => (res.ok ? res.json() : { uploads: [] }))
      .then((data) => {
        if (active) setUploads(data.uploads || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [monthFilter]);

  const availableMonths = useMemo(() => {
    const months = new Set<string>();
    for (const u of uploads) months.add(u.trip_date.slice(0, 7));
    for (const p of pos) months.add(p.email_received_at.slice(0, 7));
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [uploads, pos]);

  const openPos = useMemo(() => pos.filter((p) => p.status !== "SUBMITTED"), [pos]);
  const readyPos = useMemo(() => {
    return pos.filter((p) => {
      const inMonth =
        monthFilter === "ALL" || p.email_received_at.startsWith(monthFilter);
      return inMonth && p.status === "DOCS_STAGED" && (p.documents?.length || 0) > 0;
    });
  }, [pos, monthFilter]);

  async function handleRunAutoMatch() {
    setMatching(true);
    setBanner(null);
    try {
      const res = await fetch("/api/auto-match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month: monthFilter === "ALL" ? undefined : monthFilter }),
      });
      const data = await res.json();
      if (res.ok) {
        setBanner(
          `Auto-Match checked ${data.checked} daily scan(s): matched ${data.matched} to Hayleys POs (${data.stillUnmatched} waiting for PO report).`
        );
        await Promise.all([loadUploads(), onRefreshAll()]);
      }
    } finally {
      setMatching(false);
    }
  }

  async function handleManualLink(uploadId: string) {
    const poId = manualLinks[uploadId];
    if (!poId) return;
    const res = await fetch("/api/auto-match", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ uploadId, poId }),
    });
    if (res.ok) {
      const data = await res.json();
      setBanner(`Linked daily scan to PO ${data.poNumber}.`);
      await Promise.all([loadUploads(), onRefreshAll()]);
    }
  }

  async function handleBatchSendReady() {
    if (readyPos.length === 0) return;
    if (
      !confirm(
        `Confirm and send Reply-All emails with Po <NUMBER>.zip for all ${readyPos.length} ready PO(s)?`
      )
    ) {
      return;
    }

    setBatchSending(true);
    setBanner(null);
    let sentOk = 0;
    let failed = 0;

    for (const po of readyPos) {
      const fd = new FormData();
      fd.set("poId", po.id);
      fd.set("includeStaged", "true");
      const res = await fetch("/api/submit-po", { method: "POST", body: fd });
      if (res.ok) sentOk += 1;
      else failed += 1;
    }

    setBanner(
      `Monthly Batch Dispatch finished: ${sentOk} PO(s) zipped & dispatched${
        failed > 0 ? `, ${failed} failed` : ""
      }.`
    );
    await Promise.all([loadUploads(), onRefreshAll()]);
    setBatchSending(false);
  }

  // Group daily uploads by trip_date
  const groupedByDate = useMemo(() => {
    const map = new Map<string, DriverDailyUploadRecord[]>();
    for (const u of uploads) {
      const list = map.get(u.trip_date) || [];
      list.push(u);
      map.set(u.trip_date, list);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [uploads]);

  return (
    <div className="space-y-6">
      {/* Controls Header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Calendar className="w-5 h-5 text-blue-600" />
            Daily Driver Scans &amp; End-of-Month PO Organizer
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Drivers scan documents day-to-day by Date &amp; Lorry. When Hayleys PO emails
            arrive, Auto-Match links them into monthly PO packages for 1-click confirmation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-bold text-slate-800"
          >
            <option value="ALL">All Months</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                Month: {m}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={matching}
            onClick={handleRunAutoMatch}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Wand2 className={`w-4 h-4 ${matching ? "animate-spin" : ""}`} />
            {matching ? "Matching..." : "Auto-Match Scans to POs"}
          </button>

          <button
            type="button"
            disabled={batchSending || readyPos.length === 0}
            onClick={handleBatchSendReady}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            {batchSending
              ? "Dispatching..."
              : `Confirm & Send Ready POs (${readyPos.length})`}
          </button>

          <button
            type="button"
            onClick={loadUploads}
            className="p-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
            title="Refresh"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {banner && (
        <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs font-semibold">
          {banner}
        </div>
      )}

      {/* Structured Ready-to-Confirm PO Summary */}
      {readyPos.length > 0 && (
        <div className="bg-white rounded-2xl border border-emerald-200 p-5 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-emerald-900 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            Ready to Confirm &amp; Send to Hayleys ({readyPos.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {readyPos.map((po) => (
              <div
                key={po.id}
                className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-900">
                    PO {po.po_number}{" "}
                    <span className="text-xs text-blue-700">({po.vehicle_no})</span>
                  </div>
                  <div className="text-xs text-slate-600 truncate">
                    {po.documents?.length || 0} PDF/doc(s) ready • {po.cusdec_no || "No Cusdec"}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenPoModal(po)}
                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shrink-0 cursor-pointer"
                >
                  Review &amp; Send
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Grouped by Date -> Driver Daily Scans */}
      {loading && uploads.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 text-center text-sm text-slate-500 border border-slate-200">
          Loading daily driver scans...
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="bg-white rounded-2xl p-10 text-center border border-slate-200 space-y-2">
          <Sparkles className="w-7 h-7 text-slate-400 mx-auto" />
          <p className="font-bold text-slate-800 text-sm">No daily driver scans yet</p>
          <p className="text-xs text-slate-500">
            Drivers can scan daily Gate Passes, BOI Passes, and Highway Receipts by Date &amp;
            Lorry from the <strong>Driver View</strong> (or click Load Demo Data).
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map(([dateKey, items]) => (
            <div
              key={dateKey}
              className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm"
            >
              <div className="bg-slate-900 text-white px-5 py-3 flex items-center justify-between">
                <div className="font-bold text-sm flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-blue-400" />
                  Trip Date: {dateKey}
                </div>
                <span className="text-xs text-slate-300">{items.length} scanned PDF(s)</span>
              </div>

              <div className="divide-y divide-slate-100">
                {items.map((item) => {
                  const matchedPo = item.matched_po_id
                    ? pos.find((p) => p.id === item.matched_po_id)
                    : null;

                  return (
                    <div
                      key={item.id}
                      className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-900 text-white font-bold">
                            <Truck className="w-3 h-3" />
                            {item.vehicle_no}
                          </span>
                          <span className="font-bold text-slate-900">{item.driver_name}</span>
                          <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
                            {getDocTypeLabel(item.doc_type, item.custom_label)}
                          </span>
                          {item.matched_po_number ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                              Matched: PO {item.matched_po_number}
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                              Waiting for PO
                            </span>
                          )}
                        </div>
                        <div className="text-slate-600 truncate">
                          File: <strong>{item.file_name}</strong>
                          {item.notes ? ` • "${item.notes}"` : ""}
                        </div>
                        {item.match_reason && (
                          <div className="text-[11px] text-emerald-700">{item.match_reason}</div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <a
                          href={item.file_url}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 font-semibold text-slate-700 flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          View PDF
                        </a>

                        {matchedPo ? (
                          <div className="flex items-center gap-2">
                            <StatusBadge status={matchedPo.status} />
                            {matchedPo.status !== "SUBMITTED" && (
                              <button
                                type="button"
                                onClick={() => onOpenPoModal(matchedPo)}
                                className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
                              >
                                Confirm &amp; Send
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <select
                              value={manualLinks[item.id] || ""}
                              onChange={(e) =>
                                setManualLinks((prev) => ({
                                  ...prev,
                                  [item.id]: e.target.value,
                                }))
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                            >
                              <option value="">Link to PO...</option>
                              {openPos.map((p) => (
                                <option key={p.id} value={p.id}>
                                  PO {p.po_number} ({p.vehicle_no})
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={!manualLinks[item.id]}
                              onClick={() => handleManualLink(item.id)}
                              className="px-2.5 py-1.5 rounded-lg bg-blue-600 disabled:opacity-40 text-white font-bold flex items-center gap-1 cursor-pointer"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                              Link
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
