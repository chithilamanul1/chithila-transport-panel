"use client";

import { useEffect, useState, useTransition } from "react";
import { AlertTriangle, ArchiveRestore, RefreshCw, Trash2, X } from "lucide-react";
import type { PORequestRecord, TripHireRecord } from "@/lib/types";

interface TrashBinModalProps {
  isOpen: boolean;
  onClose: () => void;
  onRestored: () => void;
}

export function TrashBinModal({ isOpen, onClose, onRestored }: TrashBinModalProps) {
  const [pos, setPos] = useState<PORequestRecord[]>([]);
  const [hires, setHires] = useState<TripHireRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<"ALL" | "POS" | "HIRES">("ALL");
  const [isPending, startTransition] = useTransition();

  const loadTrash = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/trash");
      if (res.ok) {
        const data = await res.json();
        setPos(data.pos || []);
        setHires(data.hires || []);
      }
    } catch (err) {
      console.error("Failed to load trash:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadTrash();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  async function handleRestore(type: "po" | "hire", id: string) {
    startTransition(async () => {
      try {
        const res = await fetch("/api/trash/restore", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ type, id }),
        });
        if (res.ok) {
          await loadTrash();
          onRestored();
        }
      } catch (err) {
        console.error("Restore failed:", err);
      }
    });
  }

  async function handleEmptyTrash() {
    if (!confirm("Are you sure you want to permanently delete all items in trash? This cannot be undone.")) {
      return;
    }

    startTransition(async () => {
      try {
        const res = await fetch("/api/trash", { method: "DELETE" });
        if (res.ok) {
          await loadTrash();
          onRestored();
        }
      } catch (err) {
        console.error("Empty trash failed:", err);
      }
    });
  }

  const totalCount = pos.length + hires.length;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="p-4 px-6 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center font-bold">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                Trash Bin (30-Day Recovery)
                <span className="text-xs px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 font-semibold">
                  {totalCount} item{totalCount === 1 ? "" : "s"}
                </span>
              </h2>
              <p className="text-xs text-slate-500">
                Deleted POs and Trips are kept safely here. You can restore them anytime with 1 click.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {totalCount > 0 && (
              <button
                type="button"
                disabled={isPending}
                onClick={handleEmptyTrash}
                className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition flex items-center gap-1 border border-rose-200 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Empty Trash</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-slate-200 text-slate-500 transition"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Filters */}
        <div className="px-6 py-2.5 bg-white border-b border-slate-100 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("ALL")}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
              activeTab === "ALL"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            All Items ({totalCount})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("POS")}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
              activeTab === "POS"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            POs ({pos.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("HIRES")}
            className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
              activeTab === "HIRES"
                ? "bg-slate-900 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            Trips / Hires ({hires.length})
          </button>
        </div>

        {/* Trash Content List */}
        <div className="flex-1 overflow-y-auto p-6 space-y-3">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
              <RefreshCw className="w-6 h-6 animate-spin text-blue-500" />
              <span className="text-xs">Loading trash items...</span>
            </div>
          ) : totalCount === 0 ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 flex items-center justify-center text-slate-400 text-xl">
                🗑️
              </div>
              <p className="text-sm font-semibold text-slate-600">Trash is completely empty</p>
              <p className="text-xs text-slate-400">Any accidentally deleted trips or POs will appear here.</p>
            </div>
          ) : (
            <>
              {/* Deleted POs */}
              {(activeTab === "ALL" || activeTab === "POS") &&
                pos.map((po) => (
                  <div
                    key={po.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-white transition flex items-center justify-between gap-3 shadow-2xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[11px] font-bold">
                          PO #{po.po_number}
                        </span>
                        {po.ref_no && (
                          <span className="text-xs font-bold text-slate-800">{po.ref_no}</span>
                        )}
                        <span className="text-xs text-slate-500">{po.vehicle_no || "No Lorry"}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1 flex items-center gap-2">
                        <span>Deleted: {po.deleted_at?.slice(0, 10) || "Recently"}</span>
                        <span>•</span>
                        <span>Amount: RS {Number(po.invoice_amount || 0).toLocaleString()}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleRestore("po", po.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition shrink-0 cursor-pointer"
                    >
                      <ArchiveRestore className="w-3.5 h-3.5" />
                      <span>Restore PO</span>
                    </button>
                  </div>
                ))}

              {/* Deleted Hires */}
              {(activeTab === "ALL" || activeTab === "HIRES") &&
                hires.map((hire) => (
                  <div
                    key={hire.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 hover:bg-white transition flex items-center justify-between gap-3 shadow-2xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[11px] font-bold">
                          Trip Ref {hire.transport_ref_no || "N/A"}
                        </span>
                        <span className="text-xs font-bold text-slate-800">{hire.vehicle_no}</span>
                        <span className="text-xs text-slate-500">➔ {hire.transport_to || hire.shipper || "Destination"}</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-1 flex items-center gap-2">
                        <span>Deleted: {hire.deleted_at?.slice(0, 10) || "Recently"}</span>
                        <span>•</span>
                        <span>Date: {hire.trip_date || hire.start_date || "-"}</span>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleRestore("hire", hire.id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition shrink-0 cursor-pointer"
                    >
                      <ArchiveRestore className="w-3.5 h-3.5" />
                      <span>Restore Trip</span>
                    </button>
                  </div>
                ))}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 px-6 bg-slate-50 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
          <span>Items in trash are automatically purged after 30 days.</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 font-semibold transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
