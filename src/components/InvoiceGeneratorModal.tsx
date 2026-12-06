"use client";

import {
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Printer,
  Save,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  buildDefaultInvoicePayload,
  calculateInvoiceTotalBalance,
} from "@/lib/invoiceDefaults";
import type { InvoicePayload, PORequestRecord, TripHireRecord } from "@/lib/types";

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
  onClose,
  onSavedToPo,
}: {
  po?: PORequestRecord | null;
  hire?: TripHireRecord | null;
  suggestedRefNo?: string;
  onClose: () => void;
  onSavedToPo?: (updatedPo: PORequestRecord) => Promise<void>;
}) {
  const [form, setForm] = useState<InvoicePayload>(() =>
    buildDefaultInvoicePayload({ po, hire, suggestedRefNo })
  );
  const [busy, setBusy] = useState<"preview" | "download" | "save" | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const totalBalance = calculateInvoiceTotalBalance(form);

  async function handleGeneratePdf(mode: "preview" | "download" | "print") {
    setError(null);
    setBanner(null);
    setBusy(mode === "download" ? "download" : "preview");
    try {
      const res = await fetch("/api/invoice/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: mode === "download" ? "download" : "preview",
          invoice: form,
        }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setError(json.error || "Failed generating invoice PDF");
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);

      if (mode === "download") {
        const a = document.createElement("a");
        a.href = url;
        const firstPo = form.po_numbers.split(/[\n,;]+/)[0]?.trim();
        a.download = firstPo
          ? `Invoice_${firstPo}.pdf`
          : form.transport_ref_no
            ? `Invoice_${form.transport_ref_no.replace(/[^a-zA-Z0-9_-]/g, "")}.pdf`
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
    if (!po) return;
    setError(null);
    setBanner(null);
    setBusy("save");
    try {
      const res = await fetch("/api/invoice/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_to_po",
          poId: po.id,
          invoice: form,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed saving invoice to PO");
        return;
      }
      setBanner(
        `Saved ${data.fileName} (LKR ${Number(data.totalBalance || 0).toLocaleString()}) onto PO ${po.po_number}!`
      );
      if (onSavedToPo && data.po) {
        await onSavedToPo(data.po);
      }
    } catch {
      setError("Network error while saving invoice to PO.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-5xl rounded-t-3xl sm:rounded-2xl max-h-[94vh] overflow-y-auto shadow-2xl">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between z-10">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-5 h-5 text-blue-600" />
              Make / Print Invoice
              {po && (
                <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 text-xs font-bold border border-blue-200">
                  PO {po.po_number}
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Fill or edit the details below, check the preview, and print, download PDF,
              {po ? " or save it to this PO." : " anytime."}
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
                  <label className="block font-bold text-slate-700 mb-1">
                    Transport Ref. NO
                  </label>
                  <input
                    type="text"
                    value={form.transport_ref_no}
                    onChange={(e) => setForm({ ...form, transport_ref_no: e.target.value })}
                    placeholder="H.F.Z - 015"
                    className="w-full px-2.5 py-2 rounded-xl border border-slate-300 font-bold text-indigo-800"
                  />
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
                className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Eye className="w-4 h-4 text-blue-600" />
                {busy === "preview" ? "Loading..." : "Show Preview"}
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => handleGeneratePdf("print")}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                Print
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => handleGeneratePdf("download")}
                className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                {busy === "download" ? "Downloading..." : "Download PDF"}
              </button>
              {po && (
                <button
                  type="button"
                  disabled={busy !== null}
                  onClick={handleSaveToPo}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {busy === "save" ? "Saving..." : `Save to PO ${po.po_number}`}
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
