"use client";

import { Archive, CheckCircle2, Trash2, Upload, X } from "lucide-react";
import { useState } from "react";

function detectPosFromFilename(name: string): string {
  const base = name.replace(/\.zip$/i, "");
  const matches = base.match(/\d{7,12}/g) || [];
  return Array.from(new Set(matches)).join(", ");
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ImportPastZipsModal({
  onClose,
  onImported,
}: {
  onClose: () => void;
  onImported: () => Promise<void>;
}) {
  const [files, setFiles] = useState<File[]>([]);
  const [poOverrides, setPoOverrides] = useState<Record<string, string>>({});
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<
    Array<{
      fileName: string;
      poNumbers: string[];
      innerFileCount: number;
      status: "imported" | "updated_existing" | "error";
      error?: string;
    }>
  >([]);

  function addZipFiles(picked: File[]) {
    const zips = picked.filter((f) => f.name.toLowerCase().endsWith(".zip"));
    if (zips.length === 0) {
      setError("Please select .zip files (e.g. Po 6530010525.zip).");
      return;
    }
    setError(null);
    setFiles((prev) => [...prev, ...zips]);
    setPoOverrides((prev) => {
      const next = { ...prev };
      for (const z of zips) {
        if (!next[z.name]) next[z.name] = detectPosFromFilename(z.name);
      }
      return next;
    });
  }

  async function handleImport() {
    if (!files.length) return;
    setUploading(true);
    setError(null);
    setResults([]);

    try {
      const fd = new FormData();
      for (const f of files) {
        fd.append("files", f);
      }
      fd.set("poOverrides", JSON.stringify(poOverrides));

      const res = await fetch("/api/po/import-zips", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed importing ZIP archives");
        return;
      }

      setResults(data.results || []);
      setFiles([]);
      await onImported();
    } catch {
      setError("Network error while importing ZIP archives.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-2xl max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between z-10">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Archive className="w-5 h-5 text-emerald-600" />
              Import Past PO ZIP Archives
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Bulk-upload previous PO `.zip` files (supports multi-PO names like{" "}
              <code>Po6530010674,Po6530010672.zip</code>) straight into Submitted History.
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

        <div className="p-6 space-y-4">
          {results.length > 0 && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2">
              <div className="flex items-center gap-2 text-emerald-900 font-bold text-sm">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                Archive Import Finished ({results.filter((r) => r.status !== "error").length}/
                {results.length} succeeded)
              </div>
              <div className="max-h-48 overflow-y-auto space-y-1 text-xs">
                {results.map((r, i) => (
                  <div
                    key={`${r.fileName}-${i}`}
                    className={`flex justify-between gap-2 px-2.5 py-1.5 rounded-lg ${
                      r.status === "error"
                        ? "bg-rose-100 text-rose-800"
                        : "bg-white text-slate-800"
                    }`}
                  >
                    <span className="truncate font-semibold">{r.fileName}</span>
                    <span className="shrink-0">
                      {r.status === "error"
                        ? r.error
                        : `PO ${r.poNumbers.join(", ")} (${r.innerFileCount} files)`}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              addZipFiles(Array.from(e.dataTransfer.files || []));
            }}
            className={`flex flex-col items-center justify-center gap-2 p-7 rounded-2xl border-2 border-dashed transition cursor-pointer ${
              dragActive
                ? "border-emerald-600 bg-emerald-50"
                : "border-slate-300 bg-slate-50 hover:bg-slate-100"
            }`}
          >
            <Upload className="w-8 h-8 text-emerald-600" />
            <div className="text-center">
              <p className="text-sm font-bold text-slate-900">
                Drop all your past PO `.zip` files here or click to browse
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                Automatically detects PO numbers from filenames and marks matching open POs as
                Submitted
              </p>
            </div>
            <input
              type="file"
              multiple
              accept=".zip,application/zip"
              onChange={(e) => {
                addZipFiles(Array.from(e.target.files || []));
                e.target.value = "";
              }}
              className="hidden"
            />
          </label>

          {files.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Ready to Import ({files.length} ZIP files)
              </div>
              <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                {files.map((f, idx) => (
                  <div
                    key={`${f.name}-${idx}`}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 truncate">{f.name}</p>
                      <p className="text-slate-500">{formatBytes(f.size)}</p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <input
                        type="text"
                        value={poOverrides[f.name] ?? ""}
                        onChange={(e) =>
                          setPoOverrides((prev) => ({
                            ...prev,
                            [f.name]: e.target.value,
                          }))
                        }
                        placeholder="PO Number(s)"
                        className="w-44 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white font-semibold text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-300 text-xs font-bold text-slate-700"
            >
              Close
            </button>
            <button
              type="button"
              disabled={uploading || files.length === 0}
              onClick={handleImport}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 cursor-pointer"
            >
              <Archive className="w-4 h-4" />
              {uploading
                ? "Importing Archives..."
                : `Import ${files.length || ""} ZIP(s) to History`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
