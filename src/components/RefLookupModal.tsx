"use client";

import {
  Archive,
  CheckCircle2,
  Download,
  ExternalLink,
  FileText,
  Printer,
  Search,
  Truck,
  X,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import {
  buildInvoicePayloadFromRefBundle,
  calculateInvoiceTotalBalance,
} from "@/lib/invoiceDefaults";
import {
  getDocTypeLabel,
  type PORequestRecord,
  type RefLookupBundle,
} from "@/lib/types";

export function RefLookupModal({
  onClose,
  onOpenPo,
  onOpenInvoiceFromBundle,
}: {
  onClose: () => void;
  onOpenPo: (po: PORequestRecord) => void;
  onOpenInvoiceFromBundle: (bundle: RefLookupBundle) => void;
}) {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [matches, setMatches] = useState<RefLookupBundle[]>([]);
  const [nextRefNo, setNextRefNo] = useState("");
  const [error, setError] = useState<string | null>(null);

  const runLookup = useCallback(async (q: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/ref-lookup?q=${encodeURIComponent(q.trim())}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not look up Ref No");
        return;
      }
      setMatches(data.matches || []);
      if (data.nextRefNo) setNextRefNo(data.nextRefNo);
    } catch {
      setError("Network error while looking up Reference Number.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void runLookup("");
    }, 0);
    return () => clearTimeout(t);
  }, [runLookup]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-4xl rounded-t-3xl sm:rounded-2xl max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between z-10">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Search className="w-5 h-5 text-indigo-600" />
              Find Everything by Reference Number
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Enter the system Ref No from your handwritten book (example: <code>019</code> or{" "}
              <code>H.F.Z - 019</code>) to view trip details, charges, POs, and documents.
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

        <div className="p-6 space-y-5">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runLookup(query);
            }}
            className="flex flex-wrap gap-2"
          >
            <div className="relative flex-1 min-w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type Ref No (e.g. 019, H.F.Z - 019, Cusdec, or PO)..."
                className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-600"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold cursor-pointer"
            >
              {loading ? "Searching..." : "Search Ref"}
            </button>
            <a
              href="/api/backup?format=csv"
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Download Ref Book (Excel)
            </a>
            {query.trim() && (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  void runLookup("");
                }}
                className="px-4 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                Show All Recent
              </button>
            )}
          </form>

          {nextRefNo && (
            <div className="text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2">
              <span>
                Next automatic Ref No for your book:{" "}
                <strong className="text-indigo-700">{nextRefNo}</strong>
              </span>
              {!query.trim() && matches.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {matches.slice(0, 8).map((m) => (
                    <button
                      key={m.transportRefNo}
                      type="button"
                      onClick={() => {
                        setQuery(m.transportRefNo);
                        void runLookup(m.transportRefNo);
                      }}
                      className="px-2 py-0.5 rounded-md bg-white border border-indigo-200 text-indigo-800 font-bold hover:bg-indigo-50 cursor-pointer"
                    >
                      {m.transportRefNo}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
              {error}
            </div>
          )}

          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Looking up reference records...
            </div>
          ) : matches.length === 0 ? (
            <div className="py-10 text-center border border-dashed border-slate-300 rounded-2xl space-y-2">
              <Truck className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="font-bold text-slate-800 text-sm">No matching records found</p>
              <p className="text-xs text-slate-500">
                Try just the number (like <code>19</code> or <code>019</code>) or make/save an invoice to record a new Ref No.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {matches.map((bundle) => {
                const inv = buildInvoicePayloadFromRefBundle(bundle);
                const totalBalance = calculateInvoiceTotalBalance(inv);
                const chargeRows = [
                  { label: "Transport Charge", value: inv.transport_charge },
                  { label: "Stuffing Charges", value: inv.stuffing_charges },
                  { label: "Express Way Charges", value: inv.express_way_charges },
                  { label: "BOI Charges", value: inv.boi_charges },
                  { label: "Cargo Charges", value: inv.cargo_charges },
                  ...(inv.other_charge_amount
                    ? [
                        {
                          label: inv.other_charge_label || "Extra Charge",
                          value: inv.other_charge_amount,
                        },
                      ]
                    : []),
                ].filter((r) => r.value !== null && r.value !== undefined && Number(r.value) !== 0);

                return (
                  <div
                    key={bundle.transportRefNo}
                    className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm space-y-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-3 py-1 rounded-lg bg-indigo-600 text-white text-sm font-extrabold">
                          {bundle.transportRefNo}
                        </span>
                        {inv.vehicle_no && (
                          <span className="px-2.5 py-1 rounded-md bg-slate-900 text-white font-bold">
                            {inv.vehicle_no}
                          </span>
                        )}
                        {inv.invoice_date && (
                          <span className="text-slate-600 font-semibold">
                            Date: {inv.invoice_date}
                          </span>
                        )}
                        {totalBalance > 0 && (
                          <span className="px-2.5 py-1 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-extrabold">
                            Total: RS {totalBalance.toLocaleString()}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenInvoiceFromBundle(bundle)}
                          className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Edit / Print Invoice
                        </button>
                      </div>
                    </div>

                    {/* All Trip & Invoice Details */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 rounded-xl p-3.5 border border-slate-100">
                      <div>
                        <span className="text-slate-500 block">Cusdec No</span>
                        <span className="font-bold text-slate-900 break-all">
                          {inv.cusdec_no || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Hayleys P.O. NO</span>
                        <span className="font-bold text-slate-900 break-all">
                          {inv.po_numbers?.replace(/\n+/g, ", ") || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Invoice No</span>
                        <span className="font-bold text-slate-900">{inv.invoice_no || "—"}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Container / Shipper</span>
                        <span className="font-bold text-slate-900">
                          {[inv.container_no, inv.shipper].filter(Boolean).join(" • ") || "—"}
                        </span>
                      </div>
                      <div className="col-span-2">
                        <span className="text-slate-500 block">Route (From → To)</span>
                        <span className="font-semibold text-slate-800">
                          {inv.transport_from || "—"} → {inv.transport_to || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Start Date &amp; Time</span>
                        <span className="font-semibold text-slate-800">
                          {[inv.start_date, inv.start_time].filter(Boolean).join(" ") || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">End Date &amp; Time / Km</span>
                        <span className="font-semibold text-slate-800">
                          {[inv.end_date, inv.end_time, inv.total_km ? `${inv.total_km} km` : ""]
                            .filter(Boolean)
                            .join(" ") || "—"}
                        </span>
                      </div>
                    </div>

                    {/* Itemized Charges */}
                    {(chargeRows.length > 0 || (inv.deduction ?? 0) > 0) && (
                      <div className="rounded-xl border border-slate-200 p-3 space-y-1.5">
                        <div className="font-bold text-slate-700 uppercase tracking-wider text-[11px]">
                          Charges Breakdown
                        </div>
                        <div className="flex flex-wrap gap-3">
                          {chargeRows.map((row) => (
                            <span
                              key={row.label}
                              className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 font-semibold"
                            >
                              {row.label}: <strong>RS {Number(row.value).toLocaleString()}</strong>
                            </span>
                          ))}
                          {(inv.deduction ?? 0) > 0 && (
                            <span className="px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
                              Deduction: -RS {Number(inv.deduction).toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Linked POs */}
                    {bundle.pos.length > 0 && (
                      <div className="space-y-2">
                        <div className="font-bold text-slate-700 text-[11px] uppercase tracking-wider">
                          Linked Hayleys PO(s)
                        </div>
                        <div className="space-y-2">
                          {bundle.pos.map((po) => (
                            <div
                              key={po.id}
                              className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-blue-50/50 border border-blue-200"
                            >
                              <div className="flex flex-wrap items-center gap-2">
                                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                                <span className="font-extrabold text-slate-900">
                                  PO {po.po_number}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 font-bold text-slate-700">
                                  {po.status}
                                </span>
                                <span className="px-2 py-0.5 rounded-full bg-white border border-slate-200 font-bold text-indigo-700">
                                  {po.payment_status === "PAID"
                                    ? "Paid"
                                    : po.payment_status === "INVOICED"
                                      ? "Bill Sent"
                                      : "Not Billed"}
                                </span>
                                {po.ref_no && (
                                  <span className="text-slate-600">Hayleys Ref: {po.ref_no}</span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                {po.zip_url && (
                                  <a
                                    href={`${po.zip_url}${
                                      po.zip_url.includes("?") ? "&" : "?"
                                    }download=1`}
                                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center gap-1"
                                  >
                                    <Archive className="w-3.5 h-3.5" />
                                    {po.zip_filename || "ZIP"}
                                    <Download className="w-3 h-3" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onOpenPo(po)}
                                  className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
                                >
                                  Open PO
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Attached Documents */}
                    {((bundle.hire?.staged_docs?.length || 0) > 0 ||
                      bundle.pos.some((p) => (p.documents?.length || 0) > 0)) && (
                      <div className="space-y-1.5">
                        <div className="font-bold text-slate-700 text-[11px] uppercase tracking-wider">
                          Saved Files
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {(bundle.hire?.staged_docs || []).map((d) => (
                            <a
                              key={d.id}
                              href={d.file_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 font-semibold hover:bg-indigo-100"
                            >
                              <FileText className="w-3 h-3" />
                              {getDocTypeLabel(d.doc_type, d.custom_label)}: {d.file_name}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ))}
                          {bundle.pos.flatMap((p) =>
                            (p.documents || []).map((d) => (
                              <a
                                key={d.id}
                                href={d.file_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold hover:bg-emerald-100"
                              >
                                <FileText className="w-3 h-3" />
                                PO {p.po_number} • {getDocTypeLabel(d.doc_type, d.custom_label)}:{" "}
                                {d.file_name}
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
