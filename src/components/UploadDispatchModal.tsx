"use client";

import {
  Archive,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Mail,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useState } from "react";
import { enhanceDocumentImage } from "@/lib/scanEnhance";
import {
  DOC_TYPES,
  getDocTypeLabel,
  type DocType,
  type PORequestRecord,
} from "@/lib/types";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function UploadDispatchModal({
  po,
  onClose,
  onUpdated,
}: {
  po: PORequestRecord;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}) {
  const [currentPo, setCurrentPo] = useState<PORequestRecord>(po);
  const [extraFiles, setExtraFiles] = useState<File[]>([]);
  const [docType, setDocType] = useState<DocType>("OTHER");
  const [notes, setNotes] = useState(po.notes || "");
  const [convertToPdf, setConvertToPdf] = useState(true);
  const [enhanceScan, setEnhanceScan] = useState(true);
  const [dragActive, setDragActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [showPreview, setShowPreview] = useState(false);
  const [previewData, setPreviewData] = useState<{
    subject: string;
    recipients: { to: string[]; cc: string[] };
    html: string;
    zipFilename: string;
  } | null>(null);

  const [submitSuccess, setSubmitSuccess] = useState<{
    deliveryMode: string;
    zipFilename: string;
    zipUrl: string;
    zipSizeBytes: number;
    includedFiles: string[];
    emailPreview: { subject: string; to: string[]; cc: string[]; html: string };
  } | null>(null);

  async function loadEmailPreview() {
    setShowPreview((v) => !v);
    if (!previewData) {
      const res = await fetch("/api/email-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ poId: currentPo.id, notes }),
      });
      if (res.ok) {
        const data = await res.json();
        setPreviewData(data);
      }
    }
  }

  async function appendFilesWithEnhance(picked: File[]) {
    if (!picked.length) return;
    if (!enhanceScan) {
      setExtraFiles((prev) => [...prev, ...picked]);
      return;
    }
    const enhanced: File[] = [];
    for (const f of picked) {
      enhanced.push(f.type.startsWith("image/") ? await enhanceDocumentImage(f) : f);
    }
    setExtraFiles((prev) => [...prev, ...enhanced]);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragActive(false);
    const dropped = Array.from(e.dataTransfer.files || []);
    void appendFilesWithEnhance(dropped);
  }

  async function handleRemoveStagedDoc(docId: string) {
    const res = await fetch(
      `/api/po/${currentPo.id}/stage?docId=${encodeURIComponent(docId)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setCurrentPo((prev) => ({
        ...prev,
        documents: (prev.documents || []).filter((d) => d.id !== docId),
      }));
      await onUpdated();
    }
  }

  async function handleSubmit() {
    setError(null);
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.set("poId", currentPo.id);
      fd.set("docType", docType);
      fd.set("notes", notes);
      fd.set("includeStaged", "true");
      fd.set("convertToPdf", String(convertToPdf));
      for (const f of extraFiles) {
        fd.append("files", f);
      }

      const res = await fetch("/api/submit-po", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to bundle ZIP and send Reply-All");
        return;
      }

      setSubmitSuccess(data);
      setExtraFiles([]);
      await onUpdated();
    } catch {
      setError("Network error while creating ZIP and sending reply.");
    } finally {
      setSubmitting(false);
    }
  }

  const stagedCount = currentPo.documents?.length || 0;
  const totalCount = stagedCount + extraFiles.length;

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-2xl max-h-[92vh] overflow-y-auto shadow-2xl">
        {/* Modal Header */}
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between z-10">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">
                PO {currentPo.po_number}
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-bold">
                {currentPo.vehicle_no}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Ref: {currentPo.ref_no || "—"} • Cusdec: {currentPo.cusdec_no || "—"} • ZIP:{" "}
              <code className="font-semibold text-slate-800">
                Po {currentPo.po_number}.zip
              </code>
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
          {submitSuccess ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base font-bold text-emerald-900">
                    {submitSuccess.deliveryMode === "DEMO_PREVIEW"
                      ? "ZIP Created & Demo Reply-All Payload Ready!"
                      : "Reply-All Sent to Hayleys Successfully!"}
                  </h3>
                  <p className="text-xs text-emerald-800 mt-1">
                    Archive <strong>{submitSuccess.zipFilename}</strong> (
                    {formatBytes(submitSuccess.zipSizeBytes)},{" "}
                    {submitSuccess.includedFiles.length} files) saved to backup storage.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3">
                <a
                  href={`${submitSuccess.zipUrl}${submitSuccess.zipUrl.includes("?") ? "&" : "?"}download=1`}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold"
                >
                  <Download className="w-4 h-4" />
                  Download {submitSuccess.zipFilename}
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700"
                >
                  Done
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs space-y-2">
                <div>
                  <strong>Subject:</strong> {submitSuccess.emailPreview.subject}
                </div>
                <div>
                  <strong>To:</strong> {submitSuccess.emailPreview.to.join(", ")}
                </div>
                {submitSuccess.emailPreview.cc.length > 0 && (
                  <div>
                    <strong>Cc:</strong> {submitSuccess.emailPreview.cc.join(", ")}
                  </div>
                )}
                <div className="pt-2 border-t border-slate-200 bg-white p-3 rounded-lg">
                  <div
                    dangerouslySetInnerHTML={{ __html: submitSuccess.emailPreview.html }}
                  />
                </div>
              </div>
            </div>
          ) : (
            <>
              {/* Driver / WhatsApp Staged Files */}
              {stagedCount > 0 && (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                    Staged Documents from Drivers / WhatsApp ({stagedCount})
                  </h3>
                  <div className="space-y-2">
                    {currentPo.documents!.map((doc) => (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-2 p-3 rounded-xl bg-blue-50/60 border border-blue-200 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText className="w-4 h-4 text-blue-700 shrink-0" />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-1.5 py-0.5 rounded bg-blue-600 text-white font-bold text-[10px]">
                                {getDocTypeLabel(doc.doc_type, doc.custom_label)}
                              </span>
                              <span className="font-semibold text-slate-900 truncate">
                                {doc.file_name}
                              </span>
                            </div>
                            <p className="text-slate-500 mt-0.5">
                              {formatBytes(doc.file_size)} • Uploaded by{" "}
                              <strong>{doc.uploaded_by_name}</strong> ({doc.source})
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <a
                            href={doc.file_url}
                            target="_blank"
                            rel="noreferrer"
                            className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700"
                            title="Preview file"
                          >
                            <Eye className="w-4 h-4" />
                          </a>
                          <button
                            type="button"
                            onClick={() => handleRemoveStagedDoc(doc.id)}
                            className="p-1.5 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-rose-600"
                            title="Remove file"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Add Additional Files (CamScanner PDFs / Photos) */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Add CamScanner PDFs / Photos
                  </label>
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value as DocType)}
                    className="text-xs font-semibold border border-slate-300 rounded-lg px-2.5 py-1 bg-white text-slate-800"
                  >
                    {DOC_TYPES.map((dt) => (
                      <option key={dt.value} value={dt.value}>
                        Tag: {dt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragActive(true);
                  }}
                  onDragLeave={() => setDragActive(false)}
                  onDrop={handleDrop}
                  className={`flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed transition cursor-pointer ${
                    dragActive
                      ? "border-blue-600 bg-blue-50"
                      : "border-slate-300 bg-slate-50 hover:bg-slate-100"
                  }`}
                >
                  <Upload className="w-7 h-7 text-slate-500" />
                  <div className="text-center">
                    <p className="text-sm font-semibold text-slate-800">
                      Drop Dad&apos;s CamScanner PDFs or tap to select
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      PDF, JPEG, PNG, WebP • Multiple files supported
                    </p>
                  </div>
                  <input
                    type="file"
                    multiple
                    accept="application/pdf,image/*"
                    onChange={(e) => {
                      const picked = Array.from(e.target.files || []);
                      void appendFilesWithEnhance(picked);
                      e.target.value = "";
                    }}
                    className="hidden"
                  />
                </label>

                <div className="mt-2.5 flex flex-wrap gap-4 text-xs text-slate-700 bg-slate-50 px-3 py-2 rounded-xl border border-slate-200">
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={convertToPdf}
                      onChange={(e) => setConvertToPdf(e.target.checked)}
                    />
                    Auto-Convert Photos to PDF (Replaces CamScanner)
                  </label>
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={enhanceScan}
                      onChange={(e) => setEnhanceScan(e.target.checked)}
                    />
                    Crisp Scan B&amp;W Filter
                  </label>
                </div>

                {extraFiles.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {extraFiles.map((f, idx) => (
                      <div
                        key={`${f.name}-${idx}`}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-slate-600 shrink-0" />
                          <span className="font-semibold text-slate-900 truncate">
                            {f.name}
                          </span>
                          <span className="text-slate-500 shrink-0">
                            ({formatBytes(f.size)})
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setExtraFiles((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Optional Note */}
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Optional Note to Hayleys Team
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value);
                    setPreviewData(null);
                  }}
                  placeholder="Optional note added above your company signature..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {/* Email & Signature Preview Toggle */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <button
                  type="button"
                  onClick={loadEmailPreview}
                  className="w-full px-4 py-2.5 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-xs font-bold text-slate-700 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Mail className="w-4 h-4 text-blue-600" />
                    Preview Reply-All Recipients &amp; Company Signature
                  </span>
                  <span>{showPreview ? "Hide" : "Show"}</span>
                </button>

                {showPreview && previewData && (
                  <div className="p-4 bg-white border-t border-slate-200 text-xs space-y-2">
                    <div>
                      <strong>Subject:</strong> {previewData.subject}
                    </div>
                    <div>
                      <strong>To:</strong> {previewData.recipients.to.join(", ") || "N/A"}
                    </div>
                    {previewData.recipients.cc.length > 0 && (
                      <div>
                        <strong>Cc:</strong> {previewData.recipients.cc.join(", ")}
                      </div>
                    )}
                    <div>
                      <strong>Attachment:</strong>{" "}
                      <code className="bg-slate-100 px-1.5 py-0.5 rounded font-semibold">
                        {previewData.zipFilename}
                      </code>
                    </div>
                    <div className="mt-2 p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div dangerouslySetInnerHTML={{ __html: previewData.html }} />
                    </div>
                  </div>
                )}
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-sm font-medium text-rose-800">
                  {error}
                </div>
              )}

              {/* Primary CTA */}
              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <button
                  type="button"
                  disabled={submitting || totalCount === 0}
                  onClick={handleSubmit}
                  className="flex-1 py-3.5 px-5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                >
                  <Archive className="w-4 h-4" />
                  <Send className="w-4 h-4" />
                  {submitting
                    ? "Zipping & Sending Reply-All..."
                    : `Zip (${totalCount}) & Reply All to Hayleys`}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
