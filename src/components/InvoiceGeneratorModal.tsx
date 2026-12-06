"use client";

import {
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Printer,
  RefreshCw,
  Save,
  Search,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  buildDefaultInvoicePayload,
  buildInvoicePayloadFromRefBundle,
  calculateInvoiceTotalBalance,
} from "@/lib/invoiceDefaults";
import type {
  InvoicePayload,
  PORequestRecord,
  RefLookupBundle,
  TripHireRecord,
} from "@/lib/types";

function numInputVal(v: number | null | undefined): string {
  return v === null || v === undefined ? "" : String(v);
}

function parseNum(v: string): number | null {
  if (!v.trim()) return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

export function InvoiceGeneratorModal({
  po,
  hire,
  suggestedRefNo,
  initialBundle,
  onClose,
  onSavedToPo,
  onSavedRecord,
}: {
  po?: PORequestRecord | null;
  hire?: TripHireRecord | null;
  suggestedRefNo?: string;
  initialBundle?: RefLookupBundle | null;
  onClose: () => void;
  onSavedToPo?: (updatedPo: PORequestRecord) => Promise<void>;
  onSavedRecord?: (refNo: string) => Promise<void>;
}) {
  const [form, setForm] = useState<InvoicePayload>(() =>
    initialBundle
      ? buildInvoicePayloadFromRefBundle(initialBundle)
      : buildDefaultInvoicePayload({ po, hire, suggestedRefNo })
  );
  const [activePo, setActivePo] = useState<PORequestRecord | null>(
    po || initialBundle?.pos[0] || null
  );
  const [loadedBundle, setLoadedBundle] = useState<RefLookupBundle | null>(
    initialBundle || null
  );
  const [refSearchQuery, setRefSearchQuery] = useState("");
  const [recentBundles, setRecentBundles] = useState<RefLookupBundle[]>([]);
  const [nextAutoRef, setNextAutoRef] = useState(suggestedRefNo || "");
  const [lookingUpRef, setLookingUpRef] = useState(false);

  const [busy, setBusy] = useState<"preview" | "download" | "save" | "record" | null>(
    null
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const fetchRefCatalog = useCallback(async (fillIfEmpty: boolean) => {
    try {
      const res = await fetch("/api/ref-lookup");
      if (!res.ok) return;
      const data = await res.json();
      if (data.nextRefNo) {
        setNextAutoRef(data.nextRefNo);
        if (fillIfEmpty) {
          setForm((prev) =>
            prev.transport_ref_no.trim()
              ? prev
              : { ...prev, transport_ref_no: data.nextRefNo }
          );
        }
      }
      if (Array.isArray(data.matches)) {
        setRecentBundles(data.matches);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchRefCatalog(true);
    }, 0);
    return () => clearTimeout(t);
  }, [fetchRefCatalog]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const totalBalance = calculateInvoiceTotalBalance(form);

  async function handleAssignFreshRef() {
    setError(null);
    setLookingUpRef(true);
    try {
      const res = await fetch("/api/ref-lookup");
      const data = await res.json();
      if (res.ok && data.nextRefNo) {
        setNextAutoRef(data.nextRefNo);
        setForm((prev) => ({ ...prev, transport_ref_no: data.nextRefNo }));
        setBanner(`Set next system Ref No: ${data.nextRefNo}`);
      }
    } finally {
      setLookingUpRef(false);
    }
  }

  function applyLoadedBundle(bundle: RefLookupBundle) {
    const nextForm = buildInvoicePayloadFromRefBundle(bundle);
    setForm(nextForm);
    setLoadedBundle(bundle);
    if (!po && bundle.pos[0]) {
      setActivePo(bundle.pos[0]);
    }
    setBanner(
      `Loaded saved details for Ref ${bundle.transportRefNo}${
        bundle.pos[0] ? ` (PO ${bundle.pos[0].po_number})` : ""
      }.`
    );
    setError(null);
  }

  async function handleLookupByRef(overrideQuery?: string) {
    const q = (overrideQuery !== undefined ? overrideQuery : refSearchQuery).trim();
    if (!q) {
      setError("Type a Ref No (for example: 016 or H.F.Z - 016) to load saved details.");
      return;
    }
    setError(null);
    setBanner(null);
    setLookingUpRef(true);
    try {
      const res = await fetch(`/api/ref-lookup?q=${encodeURIComponent(q)}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not look up Ref No");
        return;
      }
      const matches = (data.matches || []) as RefLookupBundle[];
      if (matches.length === 0) {
        setError(`No saved trip or invoice found for Ref "${q}".`);
        return;
      }
      applyLoadedBundle(matches[0]);
    } catch {
      setError("Network error while loading Ref No details.");
    } finally {
      setLookingUpRef(false);
    }
  }

  async function handleSaveRefRecord() {
    setError(null);
    setBanner(null);
    setBusy("record");
    try {
      const res = await fetch("/api/invoice/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_record",
          poId: activePo?.id,
          invoice: form,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed saving Ref details");
        return;
      }
      if (data.transportRefNo) {
        setForm((prev) => ({ ...prev, transport_ref_no: data.transportRefNo }));
      }
      if (data.nextRefNo) setNextAutoRef(data.nextRefNo);
      setBanner(
        `Saved all details under Ref ${data.transportRefNo} (RS ${Number(
          data.totalBalance || 0
        ).toLocaleString()}). You can write this Ref No in your book.`
      );
      await fetchRefCatalog(false);
      if (onSavedRecord && data.transportRefNo) {
        await onSavedRecord(data.transportRefNo);
      }
    } catch {
      setError("Network error while saving Ref record.");
    } finally {
      setBusy(null);
    }
  }

  async function handleGeneratePdf(mode: "preview" | "download" | "print") {
    setError(null);
    setBanner(null);
    setBusy(mode === "download" ? "download" : "preview");
    try {
      const shouldSave = mode === "download" || mode === "print";
      const res = await fetch("/api/invoice/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: mode === "download" ? "download" : "preview",
          poId: activePo?.id,
          saveRecord: shouldSave,
          invoice: form,
        }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setError(json.error || "Failed generating invoice PDF");
        return;
      }

      const usedRef = res.headers.get("X-Transport-Ref-No")?.trim() || form.transport_ref_no;
      if (usedRef && !form.transport_ref_no.trim()) {
        setForm((prev) => ({ ...prev, transport_ref_no: usedRef }));
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);

      if (shouldSave && usedRef) {
        setBanner(`Invoice ready & all details saved under Ref ${usedRef}.`);
        void fetchRefCatalog(false);
        if (onSavedRecord) void onSavedRecord(usedRef);
      }

      if (mode === "download") {
        const a = document.createElement("a");
        a.href = url;
        const firstPo = form.po_numbers.split(/[\n,;]+/)[0]?.trim();
        a.download = firstPo
          ? `Invoice_${firstPo}.pdf`
          : usedRef
            ? `Invoice_${usedRef.replace(/[^a-zA-Z0-9_-]/g, "")}.pdf`
            : "Chithila_Invoice.pdf";
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
        return;
      }

      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(url);

      if (mode === "print") {
        setTimeout(() => {
          try {
            iframeRef.current?.contentWindow?.focus();
            iframeRef.current?.contentWindow?.print();
          } catch {
            window.open(url, "_blank");
          }
        }, 450);
      }
    } catch {
      setError("Network error while generating invoice PDF.");
    } finally {
      setBusy(null);
    }
  }

  async function handleSaveToPo() {
    const targetPo = activePo;
    if (!targetPo) return;
    setError(null);
    setBanner(null);
    setBusy("save");
    try {
      const res = await fetch("/api/invoice/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_to_po",
          poId: targetPo.id,
          invoice: form,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed saving invoice to PO");
        return;
      }
      if (data.transportRefNo) {
        setForm((prev) => ({ ...prev, transport_ref_no: data.transportRefNo }));
      }
      setBanner(
        `Saved ${data.fileName} (Ref ${data.transportRefNo || form.transport_ref_no} • LKR ${Number(
          data.totalBalance || 0
        ).toLocaleString()}) onto PO ${targetPo.po_number}!`
      );
      await fetchRefCatalog(false);
      if (onSavedToPo && data.po) {
        await onSavedToPo(data.po);
      }
    } catch {
      setError("Network error while saving invoice to PO.");
    } finally {
      setBusy(null);
    }
  }

  const linkedDocs = loadedBundle?.pos.flatMap((p) => p.documents || []) || [];
  const hireDocs = loadedBundle?.hire?.staged_docs || [];

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-5xl rounded-t-3xl sm:rounded-2xl max-h-[94vh] overflow-y-auto shadow-2xl">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between z-10">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-5 h-5 text-blue-600" />
              Make / Print Invoice
              {activePo && (
                <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 text-xs font-bold border border-blue-200">
                  PO {activePo.po_number}
                </span>
              )}
              {form.transport_ref_no.trim() && (
                <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-800 text-xs font-bold border border-indigo-200">
                  {form.transport_ref_no.trim()}
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Every invoice gets a Reference Number for your handwritten book so you can pull all details later.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-full hover:bg-slate-100 text-slate-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Form */}
          <div className="lg:col-span-7 space-y-4 text-xs">
            {/* Load by Reference Number Bar */}
            <div className="p-3 rounded-2xl bg-indigo-50/70 border border-indigo-200 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-indigo-950 flex items-center gap-1.5">
                  <Search className="w-3.5 h-3.5 text-indigo-600" />
                  Load Saved Details by Ref No
                </span>
                {nextAutoRef && (
                  <span className="text-[11px] font-semibold text-indigo-700">
                    Next Ref: {nextAutoRef}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={refSearchQuery}
                  onChange={(e) => setRefSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleLookupByRef();
                    }
                  }}
                  placeholder="Type Ref No (e.g. 016 or H.F.Z - 016)"
                  className="flex-1 min-w-44 px-3 py-1.5 rounded-xl border border-indigo-200 bg-white font-semibold"
                />
                <button
                  type="button"
                  disabled={lookingUpRef}
                  onClick={() => handleLookupByRef()}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
                >
                  {lookingUpRef ? "Loading..." : "Load Details"}
                </button>
                {recentBundles.length > 0 && (
                  <select
                    value=""
                    onChange={(e) => {
                      const picked = recentBundles.find(
                        (b) => b.transportRefNo === e.target.value
                      );
                      if (picked) {
                        setRefSearchQuery(picked.transportRefNo);
                        applyLoadedBundle(picked);
                      }
                    }}
                    className="px-2.5 py-1.5 rounded-xl border border-indigo-200 bg-white font-semibold text-slate-800 max-w-52"
                  >
                    <option value="">Recent Ref Nos...</option>
                    {recentBundles.map((b) => {
                      const total = calculateInvoiceTotalBalance(
                        buildInvoicePayloadFromRefBundle(b)
                      );
                      const lorry =
                        b.hire?.vehicle_no || b.pos[0]?.vehicle_no || b.invoiceData?.vehicle_no;
                      return (
                        <option key={b.transportRefNo} value={b.transportRefNo}>
                          {b.transportRefNo}
                          {lorry ? ` • ${lorry}` : ""}
                          {total > 0 ? ` • RS ${total.toLocaleString()}` : ""}
                        </option>
                      );
                    })}
                  </select>
                )}
              </div>

              {loadedBundle && (linkedDocs.length > 0 || hireDocs.length > 0 || loadedBundle.pos.length > 0) && (
                <div className="pt-1.5 border-t border-indigo-200/80 flex flex-wrap items-center gap-1.5 text-[11px]">
                  {loadedBundle.pos.map((p) => (
                    <span
                      key={p.id}
                      className="px-2 py-0.5 rounded-md bg-white border border-indigo-200 font-bold text-slate-800"
                    >
                      PO {p.po_number} ({p.status})
                    </span>
                  ))}
                  {hireDocs.map((d) => (
                    <a
                      key={d.id}
                      href={d.file_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-blue-200 text-blue-700 font-semibold hover:bg-blue-50"
                    >
                      {d.file_name}
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  ))}
                  {linkedDocs.map((d) => (
                    <a
                      key={d.id}
                      href={d.file_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-emerald-200 text-emerald-700 font-semibold hover:bg-emerald-50"
                    >
                      {d.file_name}
                      <ExternalLink className="w-2.5 h-2.5" />
                    </a>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Bill To</label>
                <textarea
                  rows={3}
                  value={form.bill_to}
                  onChange={(e) => setForm({ ...form, bill_to: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Date</label>
                  <input
                    type="text"
                    value={form.invoice_date}
                    onChange={(e) => setForm({ ...form, invoice_date: e.target.value })}
                    placeholder="19/11/26"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300 font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Invoice No.</label>
                  <input
                    type="text"
                    value={form.invoice_no}
                    onChange={(e) => setForm({ ...form, invoice_no: e.target.value })}
                    placeholder="Optional"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300 font-semibold"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <label className="block font-bold text-slate-700">
                      Transport Ref. NO
                    </label>
                    <button
                      type="button"
                      onClick={handleAssignFreshRef}
                      disabled={lookingUpRef}
                      className="inline-flex items-center gap-0.5 text-[10px] font-bold text-indigo-700 hover:underline cursor-pointer"
                      title="Generate next system Ref No"
                    >
                      <RefreshCw className="w-2.5 h-2.5" />
                      New Auto Ref
                    </button>
                  </div>
                  <input
                    type="text"
                    value={form.transport_ref_no}
                    onChange={(e) => setForm({ ...form, transport_ref_no: e.target.value })}
                    placeholder={nextAutoRef || "H.F.Z - 016"}
                    className="w-full px-2.5 py-2 rounded-xl border border-indigo-300 bg-indigo-50/30 font-extrabold text-indigo-800"
                  />
                  <span className="block text-[10px] text-slate-500 mt-0.5">
                    System Ref for your book
                  </span>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Hayleys P.O. NO
                  </label>
                  <textarea
                    rows={2}
                    value={form.po_numbers}
                    onChange={(e) => setForm({ ...form, po_numbers: e.target.value })}
                    placeholder="6530010674"
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 font-bold"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Shipper</label>
                <input
                  type="text"
                  value={form.shipper}
                  onChange={(e) => setForm({ ...form, shipper: e.target.value })}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 font-semibold"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Transport From</label>
                <input
                  type="text"
                  value={form.transport_from}
                  onChange={(e) => setForm({ ...form, transport_from: e.target.value })}
                  placeholder="Katunayake"
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Transport To</label>
                <input
                  type="text"
                  value={form.transport_to}
                  onChange={(e) => setForm({ ...form, transport_to: e.target.value })}
                  placeholder="Air Cargo Katunayake"
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Vehicle No.</label>
                <input
                  type="text"
                  value={form.vehicle_no}
                  onChange={(e) => setForm({ ...form, vehicle_no: e.target.value.toUpperCase() })}
                  placeholder="DAC - 1694"
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 font-bold uppercase"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Container No.</label>
                <input
                  type="text"
                  value={form.container_no}
                  onChange={(e) => setForm({ ...form, container_no: e.target.value })}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Cusdec No.</label>
                <input
                  type="text"
                  value={form.cusdec_no}
                  onChange={(e) => setForm({ ...form, cusdec_no: e.target.value.toUpperCase() })}
                  className="w-full px-2.5 py-2 rounded-xl border border-slate-300 uppercase"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Start Date</label>
                <input
                  type="text"
                  value={form.start_date}
                  onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Start Time</label>
                <input
                  type="text"
                  value={form.start_time}
                  onChange={(e) => setForm({ ...form, start_time: e.target.value })}
                  placeholder="17.50 Pm"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">End Date</label>
                <input
                  type="text"
                  value={form.end_date}
                  onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">End Time</label>
                <input
                  type="text"
                  value={form.end_time}
                  onChange={(e) => setForm({ ...form, end_time: e.target.value })}
                  placeholder="22.00 Pm"
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-600 mb-1">Total Km</label>
                <input
                  type="text"
                  value={form.total_km}
                  onChange={(e) => setForm({ ...form, total_km: e.target.value })}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
                />
              </div>
            </div>

            {/* Charges Table */}
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold uppercase tracking-wider text-slate-600">
                  Charges (LKR)
                </span>
                <span className="text-sm font-extrabold text-emerald-700">
                  TOTAL BALANCE: RS {totalBalance.toLocaleString()}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    Transport Charge
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={numInputVal(form.transport_charge)}
                    onChange={(e) =>
                      setForm({ ...form, transport_charge: parseNum(e.target.value) })
                    }
                    placeholder="4950"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    Stuffing Charges
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={numInputVal(form.stuffing_charges)}
                    onChange={(e) =>
                      setForm({ ...form, stuffing_charges: parseNum(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    Express Way Charges
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={numInputVal(form.express_way_charges)}
                    onChange={(e) =>
                      setForm({ ...form, express_way_charges: parseNum(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">BOI Charges</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={numInputVal(form.boi_charges)}
                    onChange={(e) => setForm({ ...form, boi_charges: parseNum(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Cargo Charges</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={numInputVal(form.cargo_charges)}
                    onChange={(e) =>
                      setForm({ ...form, cargo_charges: parseNum(e.target.value) })
                    }
                    placeholder="250"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Deduction</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={numInputVal(form.deduction)}
                    onChange={(e) => setForm({ ...form, deduction: parseNum(e.target.value) })}
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">
                    Extra Row Label (Optional)
                  </label>
                  <input
                    type="text"
                    value={form.other_charge_label}
                    onChange={(e) => setForm({ ...form, other_charge_label: e.target.value })}
                    placeholder="e.g. Waiting Charges"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    Extra Row Amount
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={numInputVal(form.other_charge_amount)}
                    onChange={(e) =>
                      setForm({ ...form, other_charge_amount: parseNum(e.target.value) })
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <label className="block font-semibold text-slate-600 mb-1">
                  Cheque Payee Name
                </label>
                <input
                  type="text"
                  value={form.cheque_payee}
                  onChange={(e) => setForm({ ...form, cheque_payee: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300"
                />
              </div>
              <label className="flex items-center gap-2 font-semibold text-slate-700 pt-4">
                <input
                  type="checkbox"
                  checked={form.include_stamp}
                  onChange={(e) => setForm({ ...form, include_stamp: e.target.checked })}
                />
                Include Chithila Signed Stamp on Invoice
              </label>
            </div>

            {banner && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{banner}</span>
              </div>
            )}
            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                {error}
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => handleGeneratePdf("preview")}
                className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-4 h-4 text-blue-600" />
                {busy === "preview" ? "Loading..." : "Show Preview"}
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => handleGeneratePdf("print")}
                className="px-3.5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Print
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => handleGeneratePdf("download")}
                className="px-3.5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                {busy === "download" ? "Downloading..." : "Download PDF"}
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={handleSaveRefRecord}
                className="px-3.5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {busy === "record" ? "Saving..." : "Save Details"}
              </button>
              {activePo && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handleSaveToPo}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {busy === "save" ? "Saving..." : `Save to PO ${activePo.po_number}`}
                </button>
              )}
            </div>
          </div>

          {/* Right Live PDF Preview */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              Invoice Preview
            </div>
            <div className="flex-1 min-h-[460px] rounded-2xl border border-slate-300 bg-slate-100 overflow-hidden flex items-center justify-center">
              {previewUrl ? (
                <iframe
                  ref={iframeRef}
                  src={previewUrl}
                  title="Chithila Invoice PDF Preview"
                  className="w-full h-[520px]"
                />
              ) : (
                <div className="p-6 text-center space-y-3">
                  <FileText className="w-10 h-10 text-slate-400 mx-auto" />
                  <p className="text-xs text-slate-600">
                    Click <strong>Show Preview</strong> or <strong>Print</strong> to see your
                    invoice with signed seal.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleGeneratePdf("preview")}
                    className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                  >
                    Show Invoice Preview
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
