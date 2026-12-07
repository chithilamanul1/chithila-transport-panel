"use client";

import { useState, useTransition } from "react";
import { Check, CheckCircle2, ChevronRight, Download, Edit2, Filter, Printer, RefreshCw, Search, X } from "lucide-react";
import type { PORequestRecord, RefLookupBundle, TripHireRecord } from "@/lib/types";

interface DigitalBookViewProps {
  bundles: RefLookupBundle[];
  onRefresh?: () => void;
}

export function DigitalBookView({ bundles, onRefresh }: DigitalBookViewProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [monthFilter, setMonthFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "PAID" | "UNPAID">("ALL");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSlipNo, setEditSlipNo] = useState("");
  const [editReceivedAmount, setEditReceivedAmount] = useState("");
  const [editDeductionNotes, setEditDeductionNotes] = useState("");
  const [isPending, startTransition] = useTransition();

  // Sort strictly by Ref sequence number ascending so it acts exactly like a continuous physical notebook
  const sorted = [...bundles].sort((a, b) => {
    const numA = Number(a.transportRefNo.match(/(\d+)\s*$/)?.[1] || 999999);
    const numB = Number(b.transportRefNo.match(/(\d+)\s*$/)?.[1] || 999999);
    if (numA !== numB) return numA - numB;
    return a.transportRefNo.localeCompare(b.transportRefNo);
  });

  // Extract available months for filter dropdown
  const availableMonths = Array.from(
    new Set(
      sorted
        .map((b) => {
          const d = b.hire?.trip_date || b.pos[0]?.cusdec_close_on || b.pos[0]?.created_at?.slice(0, 10);
          return d ? d.slice(0, 7) : null;
        })
        .filter((m): m is string => Boolean(m))
    )
  ).sort().reverse();

  // Filter items
  const filtered = sorted.filter((b) => {
    const firstPo = b.pos[0];
    const hire = b.hire;
    const dateStr = hire?.trip_date || firstPo?.cusdec_close_on || firstPo?.created_at?.slice(0, 10) || "";
    
    // Month filter
    if (monthFilter !== "ALL" && !dateStr.startsWith(monthFilter)) return false;

    // Payment filter
    const isPaid = b.pos.some((p) => p.payment_status === "PAID") || hire?.payment_status === "PAID";
    if (statusFilter === "PAID" && !isPaid) return false;
    if (statusFilter === "UNPAID" && isPaid) return false;

    // Search term
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      b.transportRefNo.toLowerCase().includes(term) ||
      (hire?.vehicle_no || firstPo?.vehicle_no || "").toLowerCase().includes(term) ||
      (hire?.transport_to || hire?.shipper || firstPo?.vendor || "").toLowerCase().includes(term) ||
      (firstPo?.po_number || hire?.matched_po_number || "").toLowerCase().includes(term) ||
      (firstPo?.cusdec_no || hire?.cusdec_no || "").toLowerCase().includes(term)
    );
  });

  // Calculate totals
  let totalBilled = 0;
  let totalReceived = 0;
  let totalPaidCount = 0;

  filtered.forEach((b) => {
    const firstPo = b.pos[0];
    const hire = b.hire;
    const billed = Number(firstPo?.invoice_amount || hire?.transport_charge || 0);
    const rec = Number(firstPo?.received_amount || hire?.received_amount || 0);
    const isPaid = b.pos.some((p) => p.payment_status === "PAID") || hire?.payment_status === "PAID";

    if (billed > 0) totalBilled += billed;
    if (rec > 0) totalReceived += rec;
    else if (isPaid && billed > 0) totalReceived += billed;

    if (isPaid) totalPaidCount++;
  });

  const totalBalanceDue = Math.max(0, totalBilled - totalReceived);

  // Toggle paid status
  async function handleTogglePaid(bundle: RefLookupBundle) {
    const firstPo = bundle.pos[0];
    const hire = bundle.hire;
    const isCurrentlyPaid = bundle.pos.some((p) => p.payment_status === "PAID") || hire?.payment_status === "PAID";
    const nextStatus = isCurrentlyPaid ? "INVOICED" : "PAID";

    const billed = Number(firstPo?.invoice_amount || hire?.transport_charge || 0);

    startTransition(async () => {
      try {
        if (firstPo) {
          await fetch("/api/payment", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: "po",
              id: firstPo.id,
              payment_status: nextStatus,
              received_amount: nextStatus === "PAID" ? billed : 0,
              paid_at: nextStatus === "PAID" ? new Date().toISOString() : null,
            }),
          });
        } else if (hire) {
          await fetch("/api/payment", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: "hire",
              id: hire.id,
              payment_status: nextStatus,
              received_amount: nextStatus === "PAID" ? billed : 0,
              paid_at: nextStatus === "PAID" ? new Date().toISOString() : null,
            }),
          });
        }
        if (onRefresh) onRefresh();
      } catch (err) {
        console.error("Toggle paid failed:", err);
      }
    });
  }

  // Save payment details with slip number and short-payment deductions
  async function handleSavePaymentDetails(bundle: RefLookupBundle) {
    const firstPo = bundle.pos[0];
    const hire = bundle.hire;
    const recAmt = editReceivedAmount.trim() ? Number(editReceivedAmount) : null;

    startTransition(async () => {
      try {
        if (firstPo) {
          await fetch("/api/payment", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: "po",
              id: firstPo.id,
              payment_slip_no: editSlipNo.trim() || null,
              received_amount: recAmt,
              deduction_notes: editDeductionNotes.trim() || null,
              payment_status: "PAID",
              paid_at: new Date().toISOString(),
            }),
          });
        } else if (hire) {
          await fetch("/api/payment", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              type: "hire",
              id: hire.id,
              payment_slip_no: editSlipNo.trim() || null,
              received_amount: recAmt,
              deduction_notes: editDeductionNotes.trim() || null,
              payment_status: "PAID",
              paid_at: new Date().toISOString(),
            }),
          });
        }
        setEditingId(null);
        if (onRefresh) onRefresh();
      } catch (err) {
        console.error("Save payment details failed:", err);
      }
    });
  }

  return (
    <div className="space-y-4">
      {/* Top Ledger Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 text-amber-600 flex items-center justify-center font-bold text-lg border border-amber-500/20">
            📖
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              Digital Book View
              <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200">
                Notebook Style
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              Clean ledger layout just like your physical desk book. Tap any row to toggle Paid.
            </p>
          </div>
        </div>

        {/* Action Controls: Search, Month, Status, Print */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search lorry, ref, PO..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs font-medium focus:ring-2 focus:ring-blue-500 w-48"
            />
          </div>

          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white cursor-pointer"
          >
            <option value="ALL">All Months ({sorted.length})</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "ALL" | "PAID" | "UNPAID")}
            className="px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold bg-white cursor-pointer"
          >
            <option value="ALL">All Status</option>
            <option value="UNPAID">Unpaid Only</option>
            <option value="PAID">Paid Only</option>
          </select>

          <button
            type="button"
            onClick={() => window.print()}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Ledger</span>
          </button>
        </div>
      </div>

      {/* Printable / Notebook Ledger Table */}
      <div className="bg-white rounded-2xl border-2 border-slate-300 shadow-sm overflow-hidden print:border-none print:shadow-none">
        <div className="p-4 border-b border-slate-200 bg-amber-50/40 flex items-center justify-between">
          <div className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
            <span>📒 Chithila Transport Service — Transport Ledger Book</span>
            <span className="text-[11px] font-normal text-slate-500 lowercase">
              ({filtered.length} entries shown)
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs font-bold">
            <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
              Paid: {totalPaidCount}
            </span>
            <span className="text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
              Unpaid: {filtered.length - totalPaidCount}
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-300 select-none">
                <th className="py-2.5 px-3 border-r border-slate-200 w-10 text-center">#</th>
                <th className="py-2.5 px-3 border-r border-slate-200 w-24">Date</th>
                <th className="py-2.5 px-3 border-r border-slate-200 w-28">Lorry No</th>
                <th className="py-2.5 px-3 border-r border-slate-200">Route / Destination</th>
                <th className="py-2.5 px-3 border-r border-slate-200 w-28 font-mono">Ref No</th>
                <th className="py-2.5 px-3 border-r border-slate-200 w-28 text-right font-mono">Amount (LKR)</th>
                <th className="py-2.5 px-3 border-r border-slate-200 w-32 font-mono">PO Number</th>
                <th className="py-2.5 px-3 border-r border-slate-200 w-32 text-center">Payment Status</th>
                <th className="py-2.5 px-3 text-center w-28 print:hidden">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-slate-400 italic">
                    No ledger entries found matching filters.
                  </td>
                </tr>
              ) : (
                filtered.map((bundle, idx) => {
                  const firstPo = bundle.pos[0];
                  const hire = bundle.hire;
                  const dateStr =
                    hire?.trip_date ||
                    firstPo?.cusdec_close_on ||
                    firstPo?.created_at?.slice(0, 10) ||
                    "-";
                  const lorryNo = hire?.vehicle_no || firstPo?.vehicle_no || "-";
                  const route =
                    hire?.transport_to ||
                    hire?.shipper ||
                    firstPo?.vendor ||
                    "Advantis Free Zone";
                  const billedAmt = Number(firstPo?.invoice_amount || hire?.transport_charge || 0);
                  const receivedAmt = Number(firstPo?.received_amount || hire?.received_amount || 0);
                  const isPaid =
                    bundle.pos.some((p) => p.payment_status === "PAID") ||
                    hire?.payment_status === "PAID";
                  const slipNo = firstPo?.payment_slip_no || hire?.payment_slip_no || "";
                  const poNum = firstPo?.po_number || hire?.matched_po_number || "-";

                  // Notebook styling: Paid rows highlighted in soft green/emerald, Unpaid in soft rose/white
                  const rowBg = isPaid
                    ? "bg-emerald-50/70 hover:bg-emerald-100/70 text-slate-900 font-medium"
                    : "bg-rose-50/30 hover:bg-rose-100/40 text-slate-800";

                  return (
                    <tr key={bundle.transportRefNo} className={`${rowBg} transition`}>
                      <td className="py-2.5 px-3 border-r border-slate-200 text-center text-slate-400 font-mono text-[11px]">
                        {idx + 1}
                      </td>

                      <td className="py-2.5 px-3 border-r border-slate-200 font-medium whitespace-nowrap">
                        {dateStr}
                      </td>

                      <td className="py-2.5 px-3 border-r border-slate-200 font-bold uppercase text-slate-900">
                        {lorryNo}
                      </td>

                      <td className="py-2.5 px-3 border-r border-slate-200 truncate max-w-[200px]" title={route}>
                        {route}
                      </td>

                      <td className="py-2.5 px-3 border-r border-slate-200 font-mono font-bold text-blue-700 whitespace-nowrap">
                        {bundle.transportRefNo}
                      </td>

                      <td className="py-2.5 px-3 border-r border-slate-200 text-right font-mono font-bold text-slate-900 whitespace-nowrap">
                        {billedAmt > 0 ? billedAmt.toLocaleString("en-US", { minimumFractionDigits: 2 }) : "-"}
                      </td>

                      <td className="py-2.5 px-3 border-r border-slate-200 font-mono font-semibold text-slate-800 whitespace-nowrap">
                        {poNum !== "-" ? (
                          <span className="px-1.5 py-0.5 rounded bg-blue-100/70 text-blue-800 text-[11px]">
                            {poNum}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">None</span>
                        )}
                      </td>

                      {/* Tap to Toggle Paid Highlight */}
                      <td
                        onClick={() => handleTogglePaid(bundle)}
                        className="py-2.5 px-3 border-r border-slate-200 text-center cursor-pointer select-none group"
                        title="Click to toggle Paid / Unpaid"
                      >
                        {isPaid ? (
                          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-600 text-white font-bold text-[11px] shadow-sm">
                            <Check className="w-3 h-3" />
                            <span>PAID</span>
                            {slipNo && <span className="opacity-80 text-[10px]">({slipNo})</span>}
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 font-bold text-[11px] group-hover:bg-rose-200 transition">
                            <span>UNPAID</span>
                          </div>
                        )}
                      </td>

                      {/* Actions: Edit Slip No / Short Payment */}
                      <td className="py-2.5 px-3 text-center print:hidden">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(bundle.transportRefNo);
                            setEditSlipNo(slipNo);
                            setEditReceivedAmount(receivedAmt > 0 ? String(receivedAmt) : String(billedAmt));
                            setEditDeductionNotes(firstPo?.deduction_notes || hire?.deduction_notes || "");
                          }}
                          className="px-2 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold text-[11px] transition inline-flex items-center gap-1 shadow-2xs"
                        >
                          <Edit2 className="w-2.5 h-2.5 text-slate-500" />
                          <span>Slip / Notes</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Ledger Bottom Summary Bar */}
        <div className="bg-slate-100 border-t-2 border-slate-300 p-4 flex flex-wrap items-center justify-between gap-4 font-mono">
          <div className="text-xs font-bold text-slate-700">
            TOTAL: {filtered.length} TRIPS RECORDED
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs">
            <div>
              <span className="text-slate-500">Total Billed: </span>
              <span className="font-bold text-slate-900">
                RS {totalBilled.toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div>
              <span className="text-emerald-700">Total Received: </span>
              <span className="font-bold text-emerald-700">
                RS {totalReceived.toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </span>
            </div>

            <div className="px-3 py-1 bg-rose-100 text-rose-800 rounded-lg font-bold">
              <span>BALANCE DUE: </span>
              <span>RS {totalBalanceDue.toLocaleString("en-US", { minimumFractionDigits: 2 })}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Slip / Deduction Modal */}
      {editingId && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="text-sm font-bold text-slate-900">
                Payment Details — Ref {editingId}
              </h3>
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Cheque / Bank Slip No
                </label>
                <input
                  type="text"
                  placeholder="e.g. CHQ-8891 or Slip #0492"
                  value={editSlipNo}
                  onChange={(e) => setEditSlipNo(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Received Amount (LKR)
                </label>
                <input
                  type="number"
                  placeholder="e.g. 11500"
                  value={editReceivedAmount}
                  onChange={(e) => setEditReceivedAmount(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-bold"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Short-Payment / Deduction Notes
                </label>
                <input
                  type="text"
                  placeholder="e.g. Rs 500 deducted for diesel advance"
                  value={editDeductionNotes}
                  onChange={(e) => setEditDeductionNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => setEditingId(null)}
                className="px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  const targetBundle = bundles.find((b) => b.transportRefNo === editingId);
                  if (targetBundle) handleSavePaymentDetails(targetBundle);
                }}
                className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold shadow-sm"
              >
                {isPending ? "Saving..." : "Save Payment"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
