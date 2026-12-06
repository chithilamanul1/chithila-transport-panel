"use client";

import {
  CheckCircle2,
  Eye,
  FilePlus2,
  FileText,
  Link2,
  PlusCircle,
  Printer,
  RefreshCw,
  Trash2,
  Truck,
  Upload,
  Wand2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { calculateInvoiceTotalBalance, formatInvoiceDateDdMmYy } from "@/lib/invoiceDefaults";
import { enhanceDocumentImage } from "@/lib/scanEnhance";
import {
  DOC_TYPES,
  getDocTypeLabel,
  type DocType,
  type PORequestRecord,
  type TripHireRecord,
} from "@/lib/types";
import { InvoiceGeneratorModal } from "./InvoiceGeneratorModal";

interface QueuedDoc {
  file: File;
  docType: DocType;
}

export function HiresPanel({
  pos,
  onOpenPoModal,
  onRefreshAll,
}: {
  pos: PORequestRecord[];
  onOpenPoModal: (po: PORequestRecord) => void;
  onRefreshAll: () => Promise<void>;
}) {
  const [hires, setHires] = useState<TripHireRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  const [transportRefNo, setTransportRefNo] = useState("");
  const [cusdecNo, setCusdecNo] = useState("");
  const [tripDate, setTripDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [vehicleNo, setVehicleNo] = useState("");
  const [containerNo, setContainerNo] = useState("");
  const [shipper, setShipper] = useState("H.F.Z.");
  const [transportFrom, setTransportFrom] = useState("Katunayake");
  const [transportTo, setTransportTo] = useState("");
  const [startDate, setStartDate] = useState(() => formatInvoiceDateDdMmYy());
  const [startTime, setStartTime] = useState("");
  const [endDate, setEndDate] = useState(() => formatInvoiceDateDdMmYy());
  const [endTime, setEndTime] = useState("");
  const [totalKm, setTotalKm] = useState("");
  const [transportCharge, setTransportCharge] = useState("");
  const [stuffingCharges, setStuffingCharges] = useState("");
  const [expressWayCharges, setExpressWayCharges] = useState("");
  const [boiCharges, setBoiCharges] = useState("");
  const [cargoCharges, setCargoCharges] = useState("");
  const [deduction, setDeduction] = useState("");
  const [notes, setNotes] = useState("");
  const [defaultDocType, setDefaultDocType] = useState<DocType>("GATE_PASS");
  const [queuedDocs, setQueuedDocs] = useState<QueuedDoc[]>([]);
  const [convertToPdf, setConvertToPdf] = useState(true);
  const [enhanceScan, setEnhanceScan] = useState(true);
  const [saving, setSaving] = useState(false);

  const [matching, setMatching] = useState(false);
  const [manualPoInputs, setManualPoInputs] = useState<Record<string, string>>({});
  const [manualPoSelects, setManualPoSelects] = useState<Record<string, string>>({});
  const [linkingHireId, setLinkingHireId] = useState<string | null>(null);
  const [invoiceHire, setInvoiceHire] = useState<TripHireRecord | null>(null);
  const [searchRef, setSearchRef] = useState("");
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadHires = useCallback(async (forceNextRef = false) => {
    setLoading(true);
    try {
      const res = await fetch("/api/hires");
      if (res.ok) {
        const data = await res.json();
        setHires(data.hires || []);
        if (data.suggestedRefNo) {
          setTransportRefNo((prev) => (forceNextRef ? data.suggestedRefNo : prev || data.suggestedRefNo));
        }
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadHires();
    }, 100);
    return () => clearTimeout(t);
  }, [loadHires]);

  async function handlePickFiles(picked: File[]) {
    if (!picked.length) return;
    const processed: QueuedDoc[] = [];
    for (const f of picked) {
      const finalFile =
        enhanceScan && f.type.startsWith("image/") ? await enhanceDocumentImage(f) : f;
      processed.push({ file: finalFile, docType: defaultDocType });
    }
    setQueuedDocs((prev) => [...prev, ...processed]);
  }

  async function handleCreateHire(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBanner(null);
    setSaving(true);
    try {
      const fd = new FormData();
      fd.set("transport_ref_no", transportRefNo);
      fd.set("cusdec_no", cusdecNo);
      fd.set("trip_date", tripDate);
      fd.set("vehicle_no", vehicleNo);
      fd.set("container_no", containerNo);
      fd.set("shipper", shipper);
      fd.set("transport_from", transportFrom);
      fd.set("transport_to", transportTo);
      fd.set("start_date", startDate);
      fd.set("start_time", startTime);
      fd.set("end_date", endDate);
      fd.set("end_time", endTime);
      fd.set("total_km", totalKm);
      fd.set("transport_charge", transportCharge);
      fd.set("stuffing_charges", stuffingCharges);
      fd.set("express_way_charges", expressWayCharges);
      fd.set("boi_charges", boiCharges);
      fd.set("cargo_charges", cargoCharges);
      fd.set("deduction", deduction);
      fd.set("notes", notes);
      fd.set("docType", defaultDocType);
      fd.set("convertToPdf", String(convertToPdf));
      fd.set("fileDocTypes", JSON.stringify(queuedDocs.map((q) => q.docType)));
      for (const q of queuedDocs) fd.append("files", q.file);

      const res = await fetch("/api/hires", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed creating hire record");
        return;
      }

      const matchedNow = data.autoMatched?.matched || 0;
      setBanner(
        matchedNow > 0
          ? `Hire ${data.hire.transport_ref_no} saved & auto-matched by Cusdec! Invoice PDF generated.`
          : `Hire ${data.hire.transport_ref_no} (Cusdec: ${data.hire.cusdec_no || "—"}) saved. Waiting for Hayleys PO email.`
      );
      setCusdecNo("");
      setVehicleNo("");
      setContainerNo("");
      setTransportTo("");
      setTransportCharge("");
      setStuffingCharges("");
      setExpressWayCharges("");
      setBoiCharges("");
      setCargoCharges("");
      setDeduction("");
      setNotes("");
      setQueuedDocs([]);
      setTransportRefNo("");
      setShowCreate(false);
      await Promise.all([loadHires(true), onRefreshAll()]);
    } finally {
      setSaving(false);
    }
  }

  async function handleRunCusdecMatch() {
    setMatching(true);
    setBanner(null);
    try {
      const res = await fetch("/api/auto-match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (res.ok) {
        const hireMatched = data.hireMatch?.matched || 0;
        setBanner(
          `Cusdec Auto-Match checked ${data.hireMatch?.checked || 0} waiting hire(s): matched ${hireMatched} & generated Invoice PDF(s).`
        );
        await Promise.all([loadHires(), onRefreshAll()]);
      }
    } finally {
      setMatching(false);
    }
  }

  async function handleManualLinkHire(hire: TripHireRecord) {
    const poId = manualPoSelects[hire.id];
    const poNumber = (manualPoInputs[hire.id] || "").trim();
    if (!poId && !poNumber) return;
    setLinkingHireId(hire.id);
    setBanner(null);
    try {
      const res = await fetch(`/api/hires/${hire.id}/link`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(poNumber ? { poNumber } : { poId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner(data.error || "Failed linking hire to PO");
        return;
      }
      setBanner(
        `Linked Hire ${hire.transport_ref_no} to PO ${data.po.po_number} & generated ${data.invoiceFileName}!`
      );
      await Promise.all([loadHires(), onRefreshAll()]);
    } finally {
      setLinkingHireId(null);
    }
  }

  async function handleUploadMoreToHire(hireId: string, files: FileList | null, docType: DocType) {
    if (!files || files.length === 0) return;
    const fd = new FormData();
    fd.set("docType", docType);
    fd.set("convertToPdf", "true");
    for (const f of Array.from(files)) fd.append("files", f);
    const res = await fetch(`/api/hires/${hireId}`, { method: "POST", body: fd });
    if (res.ok) {
      await loadHires();
    }
  }

  async function handleDeleteHire(hire: TripHireRecord) {
    if (!confirm(`Delete hire ${hire.transport_ref_no}?`)) return;
    const res = await fetch(`/api/hires/${hire.id}`, { method: "DELETE" });
    if (res.ok) await loadHires();
  }

  const waitingCount = hires.filter((h) => h.status === "WAITING_FOR_PO").length;
  const filteredHires = searchRef.trim()
    ? hires.filter((h) => {
        const q = searchRef.trim().toLowerCase();
        const digitsOnly = q.replace(/[^0-9]/g, "");
        const refNorm = h.transport_ref_no.toLowerCase();
        const refNum = refNorm.match(/(\d+)\s*$/)?.[1];
        const refNumMatch =
          digitsOnly.length > 0 &&
          refNum !== undefined &&
          Number(refNum) === Number(digitsOnly);
        return (
          refNorm.includes(q) ||
          refNumMatch ||
          (h.cusdec_no || "").toLowerCase().includes(q) ||
          (h.vehicle_no || "").toLowerCase().includes(q) ||
          (h.matched_po_number || "").toLowerCase().includes(q)
        );
      })
    : hires;

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Truck className="w-5 h-5 text-indigo-600" />
            Trips Without PO Yet ({waitingCount} Waiting for PO)
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Add trips on the day you run them with the <strong>Cusdec Number</strong> and your{" "}
            <strong>Ref No</strong> (example: <code>H.F.Z - 016</code>) plus Gate/BOI passes and
            charges. When the Hayleys PO email arrives later, the system matches the Cusdec Number
            and creates the Invoice automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" />
            {showCreate ? "Hide Form" : "Add Trip (No PO Yet)"}
          </button>
          <button
            type="button"
            disabled={matching}
            onClick={handleRunCusdecMatch}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Wand2 className={`w-4 h-4 ${matching ? "animate-spin" : ""}`} />
            {matching ? "Matching..." : "Match Trips to POs"}
          </button>
          <button
            type="button"
            onClick={() => loadHires(false)}
            className="p-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {hires.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={searchRef}
            onChange={(e) => setSearchRef(e.target.value)}
            placeholder="Filter trips by Ref No (e.g. 016 or H.F.Z - 016), Cusdec, Lorry, or PO..."
            className="w-full sm:w-96 px-3.5 py-2 rounded-xl bg-white border border-slate-300 text-xs font-semibold"
          />
          {searchRef.trim() && (
            <span className="text-xs text-slate-500 font-semibold">
              Showing {filteredHires.length} of {hires.length} trip(s)
            </span>
          )}
        </div>
      )}

      {banner && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold">
          {banner}
        </div>
      )}

      {showCreate && (
        <form
          onSubmit={handleCreateHire}
          className="bg-white rounded-2xl border border-indigo-200 p-5 shadow-sm space-y-4 text-xs"
        >
          <h3 className="text-sm font-bold text-slate-900">
            Add New Trip (Before PO Email Arrives)
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Transport Ref. NO <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={transportRefNo}
                onChange={(e) => setTransportRefNo(e.target.value)}
                placeholder="H.F.Z - 016"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold text-indigo-800"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Cusdec No <span className="text-rose-600">*</span>
              </label>
              <input
                type="text"
                required
                value={cusdecNo}
                onChange={(e) => setCusdecNo(e.target.value.toUpperCase())}
                placeholder="S58288CBBII26"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold uppercase"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Trip Date</label>
              <input
                type="date"
                value={tripDate}
                onChange={(e) => {
                  setTripDate(e.target.value);
                  const formatted = formatInvoiceDateDdMmYy(e.target.value);
                  setStartDate(formatted);
                  setEndDate(formatted);
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-semibold"
              />
            </div>
            <div>
              <label className="block font-bold text-slate-700 mb-1">Vehicle / Lorry No</label>
              <input
                type="text"
                value={vehicleNo}
                onChange={(e) => setVehicleNo(e.target.value.toUpperCase())}
                placeholder="DAC-1694"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 font-bold uppercase"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Shipper</label>
              <input
                type="text"
                value={shipper}
                onChange={(e) => setShipper(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Transport From</label>
              <input
                type="text"
                value={transportFrom}
                onChange={(e) => setTransportFrom(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Transport To</label>
              <input
                type="text"
                value={transportTo}
                onChange={(e) => setTransportTo(e.target.value)}
                placeholder="Air Cargo Katunayake"
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Container No</label>
              <input
                type="text"
                value={containerNo}
                onChange={(e) => setContainerNo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Start Date</label>
              <input
                type="text"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Start Time</label>
              <input
                type="text"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                placeholder="17.50 Pm"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">End Date</label>
              <input
                type="text"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">End Time</label>
              <input
                type="text"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                placeholder="22.00 Pm"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Total Km</label>
              <input
                type="text"
                value={totalKm}
                onChange={(e) => setTotalKm(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Transport Charge</label>
              <input
                type="number"
                min="0"
                value={transportCharge}
                onChange={(e) => setTransportCharge(e.target.value)}
                placeholder="4950"
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-bold"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Stuffing</label>
              <input
                type="number"
                min="0"
                value={stuffingCharges}
                onChange={(e) => setStuffingCharges(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Express Way</label>
              <input
                type="number"
                min="0"
                value={expressWayCharges}
                onChange={(e) => setExpressWayCharges(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">BOI Charges</label>
              <input
                type="number"
                min="0"
                value={boiCharges}
                onChange={(e) => setBoiCharges(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Cargo Charges</label>
              <input
                type="number"
                min="0"
                value={cargoCharges}
                onChange={(e) => setCargoCharges(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">Deduction</label>
              <input
                type="number"
                min="0"
                value={deduction}
                onChange={(e) => setDeduction(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="font-bold uppercase tracking-wider text-slate-600">
                Attach Gate Pass / BOI Pass / Time Sheet
              </label>
              <select
                value={defaultDocType}
                onChange={(e) => setDefaultDocType(e.target.value as DocType)}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white font-semibold"
              >
                {DOC_TYPES.map((dt) => (
                  <option key={dt.value} value={dt.value}>
                    Default Tag: {dt.label}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 font-semibold cursor-pointer">
              <Upload className="w-4 h-4 text-slate-500" />
              <span>Select Gate Pass, BOI Pass, Time Sheet PDFs or Photos</span>
              <input
                type="file"
                multiple
                accept="application/pdf,image/*"
                onChange={(e) => {
                  void handlePickFiles(Array.from(e.target.files || []));
                  e.target.value = "";
                }}
                className="hidden"
              />
            </label>
            <div className="flex flex-wrap gap-4 text-xs text-slate-700">
              <label className="flex items-center gap-1.5 font-semibold">
                <input
                  type="checkbox"
                  checked={convertToPdf}
                  onChange={(e) => setConvertToPdf(e.target.checked)}
                />
                Convert Photos to PDF
              </label>
              <label className="flex items-center gap-1.5 font-semibold">
                <input
                  type="checkbox"
                  checked={enhanceScan}
                  onChange={(e) => setEnhanceScan(e.target.checked)}
                />
                Crisp B&amp;W Scan Filter
              </label>
            </div>
            {queuedDocs.length > 0 && (
              <div className="space-y-1.5">
                {queuedDocs.map((q, idx) => (
                  <div
                    key={`${q.file.name}-${idx}`}
                    className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200"
                  >
                    <span className="truncate font-semibold">{q.file.name}</span>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={q.docType}
                        onChange={(e) => {
                          const next = e.target.value as DocType;
                          setQueuedDocs((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, docType: next } : item))
                          );
                        }}
                        className="px-2 py-1 rounded border border-slate-300 bg-white font-semibold"
                      >
                        {DOC_TYPES.map((dt) => (
                          <option key={dt.value} value={dt.value}>
                            {dt.label}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() =>
                          setQueuedDocs((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-1 text-rose-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional notes..."
            className="w-full px-3 py-2 rounded-xl border border-slate-300"
          />

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
            >
              {saving ? "Saving..." : "Save Trip"}
            </button>
          </div>
        </form>
      )}

      {/* Hires List */}
      {loading && hires.length === 0 ? (
        <div className="bg-white rounded-2xl p-8 text-center text-sm text-slate-500 border border-slate-200">
          Loading Day-0 hires...
        </div>
      ) : hires.length === 0 ? (
        <div className="bg-white rounded-2xl p-10 text-center border border-slate-200 space-y-2">
          <Truck className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="font-bold text-slate-800 text-sm">No Day-0 hires logged yet</p>
          <p className="text-xs text-slate-500">
            Click <strong>Log New Day-0 Hire</strong> to record a trip with its Cusdec No &amp;
            Transport Ref before Hayleys sends the PO number.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredHires.map((hire) => {
            const total = calculateInvoiceTotalBalance(hire);
            const linkedPo = hire.matched_po_id
              ? pos.find((p) => p.id === hire.matched_po_id)
              : null;

            return (
              <div
                key={hire.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3 text-xs"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 font-extrabold">
                        {hire.transport_ref_no}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-bold">
                        {hire.vehicle_no || "No Lorry"}
                      </span>
                      <span className="font-bold text-slate-800">
                        Cusdec: {hire.cusdec_no || "—"}
                      </span>
                      <span className="text-slate-500">{hire.trip_date}</span>
                      {hire.matched_po_number ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Matched PO {hire.matched_po_number}
                        </span>
                      ) : (
                        <span className="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold">
                          Waiting for PO
                        </span>
                      )}
                      {total > 0 && (
                        <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                          RS {total.toLocaleString()}
                        </span>
                      )}
                    </div>
                    <div className="text-slate-600">
                      {hire.transport_from || "—"} → {hire.transport_to || "—"} • Docs:{" "}
                      <strong>{hire.staged_docs?.length || 0}</strong>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setInvoiceHire(hire)}
                      className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      Make Invoice
                    </button>

                    <label className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold flex items-center gap-1 cursor-pointer">
                      <FilePlus2 className="w-3.5 h-3.5" />
                      Add File
                      <input
                        type="file"
                        multiple
                        accept="application/pdf,image/*"
                        onChange={(e) => {
                          void handleUploadMoreToHire(hire.id, e.target.files, "GATE_PASS");
                          e.target.value = "";
                        }}
                        className="hidden"
                      />
                    </label>

                    {linkedPo ? (
                      <button
                        type="button"
                        onClick={() => onOpenPoModal(linkedPo)}
                        className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-bold cursor-pointer"
                      >
                        Open PO {linkedPo.po_number}
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {pos.length > 0 && (
                          <select
                            value={manualPoSelects[hire.id] || ""}
                            onChange={(e) => {
                              setManualPoSelects((p) => ({ ...p, [hire.id]: e.target.value }));
                              if (e.target.value) {
                                setManualPoInputs((p) => ({ ...p, [hire.id]: "" }));
                              }
                            }}
                            className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white max-w-36"
                          >
                            <option value="">Pick PO...</option>
                            {pos.map((p) => (
                              <option key={p.id} value={p.id}>
                                PO {p.po_number}
                              </option>
                            ))}
                          </select>
                        )}
                        <input
                          type="text"
                          value={manualPoInputs[hire.id] || ""}
                          onChange={(e) => {
                            setManualPoInputs((p) => ({ ...p, [hire.id]: e.target.value }));
                            if (e.target.value.trim()) {
                              setManualPoSelects((p) => ({ ...p, [hire.id]: "" }));
                            }
                          }}
                          placeholder="Or type PO #"
                          className="w-28 px-2 py-1.5 rounded-lg border border-slate-300 font-semibold"
                        />
                        <button
                          type="button"
                          disabled={
                            linkingHireId === hire.id ||
                            (!manualPoSelects[hire.id] && !(manualPoInputs[hire.id] || "").trim())
                          }
                          onClick={() => handleManualLinkHire(hire)}
                          className="px-2.5 py-1.5 rounded-lg bg-blue-600 disabled:opacity-40 text-white font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Link2 className="w-3.5 h-3.5" />
                          {linkingHireId === hire.id ? "Linking..." : "Link & Make Invoice"}
                        </button>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => handleDeleteHire(hire)}
                      className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50"
                      title="Delete Hire"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {(hire.staged_docs?.length || 0) > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-2 border-t border-slate-100">
                    {hire.staged_docs.map((d) => (
                      <a
                        key={d.id}
                        href={d.file_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 font-semibold hover:bg-blue-100"
                      >
                        <FileText className="w-3 h-3" />
                        {getDocTypeLabel(d.doc_type, d.custom_label)}: {d.file_name}
                        <Eye className="w-3 h-3 ml-0.5" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {invoiceHire && (
        <InvoiceGeneratorModal
          hire={invoiceHire}
          onClose={() => setInvoiceHire(null)}
          onSavedRecord={async () => {
            await loadHires(false);
          }}
        />
      )}
    </div>
  );
}
