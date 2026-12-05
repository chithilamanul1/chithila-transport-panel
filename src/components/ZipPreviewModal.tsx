"use client";

import { Archive, Download, FileText, X } from "lucide-react";
import { useEffect, useState } from "react";
import type { PORequestRecord } from "@/lib/types";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ZipPreviewModal({
  po,
  onClose,
}: {
  po: PORequestRecord;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<{
    filename: string;
    zipUrl: string;
    totalBytes: number;
    entries: Array<{ name: string; size: number }>;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/po/${po.id}/zip`)
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Failed to load ZIP contents");
        return json;
      })
      .then((json) => {
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to preview ZIP");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [po.id]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-lg rounded-t-3xl sm:rounded-2xl max-h-[88vh] overflow-y-auto shadow-2xl">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-5 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Archive className="w-5 h-5 text-emerald-600" />
              ZIP Preview • PO {po.po_number}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {po.zip_filename || `Po ${po.po_number}.zip`}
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

        <div className="p-5 space-y-4">
          {loading ? (
            <p className="text-xs text-slate-500 text-center py-6">Reading ZIP archive...</p>
          ) : error ? (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
              {error}
            </div>
          ) : data ? (
            <>
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between">
                <span>
                  <strong>{data.entries.length}</strong> file(s) inside archive
                </span>
                <span className="font-semibold">{formatBytes(data.totalBytes)}</span>
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto">
                {data.entries.map((entry, idx) => (
                  <div
                    key={`${entry.name}-${idx}`}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                      <span className="font-semibold text-slate-900 truncate">{entry.name}</span>
                    </div>
                    <span className="text-slate-500 shrink-0">{formatBytes(entry.size)}</span>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
                >
                  Close
                </button>
                <a
                  href={`${data.zipUrl}${data.zipUrl.includes("?") ? "&" : "?"}download=1`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                >
                  <Download className="w-4 h-4" />
                  Download {data.filename}
                </a>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
