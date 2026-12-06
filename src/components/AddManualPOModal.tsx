"use client";

import {
  Archive,
  CheckCircle2,
  Download,
  FileText,
  PlusCircle,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import {
  buildInvoicePayloadFromRefBundle,
  calculateInvoiceTotalBalance,
} from "@/lib/invoiceDefaults";
import { enhanceDocumentImage } from "@/lib/scanEnhance";
import {
  DOC_TYPES,
  type DocType,
  type PORequestRecord,
  type PaymentStatus,
  type RefLookupBundle,
} from "@/lib/types";

interface QueuedManualFile {
  file: File;
  docType: DocType;
}

function guessDocTypeFromFilename(name: string, fallback: DocType): DocType {
  const lower = name.toLowerCase();
  if (/invoice|tax[\s_-]*inv|\binv\b/.test(lower)) return "INVOICE";
  if (/time[\s_-]*sheet|timesheet/.test(lower)) return "TIME_SHEET";
  if (/gate[\s_-]*pass/.test(lower)) return "GATE_PASS";
  if (/boi/.test(lower)) return "BOI_PASS";
  if (/highway|toll/.test(lower)) return "HIGHWAY_PASS";
  if (/cusdec/.test(lower)) return "CUSDEC";
  if (/pod|delivery/.test(lower)) return "POD";
  if (/seal/.test(lower)) return "SEAL_PHOTO";
  return fallback;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function AddManualPOModal({
  onClose,
  onCreated,
  onOpenExistingPo,
}: {
  onClose: () => void;
  onCreated: (po: PORequestRecord, openDispatchModal: boolean) => Promise<void>;
  onOpenExistingPo: (po: PORequestRecord) => void;
}) {
  const [poNumber, setPoNumber] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [refNo, setRefNo] = useState("");
  const [cusdecNo, setCusdecNo] = useState("");
  const [sealNo, setSealNo] = useState("");
  const [transportRefNo, setTransportRefNo] = useState("");
  const [recentRefs, setRecentRefs] = useState<RefLookupBundle[]>([]);
  const [refLookupBusy, setRefLookupBusy] = useState(false);
  const [containerNo, setContainerNo] = useState("");
  const [vehicleSize, setVehicleSize] = useState("");
  const [notes, setNotes] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  const [invoiceAmount, setInvoiceAmount] = useState("");
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>("UNBILLED");

  const [defaultDocType, setDefaultDocType] = useState<DocType>("INVOICE");
  const [queuedFiles, setQueuedFiles] = useState<QueuedManualFile[]>([]);
  const [convertToPdf, setConvertToPdf] = useState(true);
  const [enhanceScan, setEnhanceScan] = useState(true);
  const [cleanFileNames, setCleanFileNames] = useState(true);
  const [mergeIntoSinglePdf, setMergeIntoSinglePdf] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [detecting, setDetecting] = useState(false);
  const [detectBanner, setDetectBanner] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existingPo, setExistingPo] = useState<PORequestRecord | null>(null);
  const [zipSuccess, setZipSuccess] = useState<{
    po: PORequestRecord;
    zipFilename: string;
    zipUrl: string;
    includedFiles: string[];
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/ref-lookup")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (data.nextRefNo) {
          setTransportRefNo((prev) => prev || data.nextRefNo);
        }
        if (Array.isArray(data.matches)) {
          setRecentRefs(data.matches);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  async function applyRefBundleDetails(queryOrBundle: string | RefLookupBundle) {
    setError(null);
    let picked: RefLookupBundle | undefined =
      typeof queryOrBundle === "string" ? undefined : queryOrBundle;

    if (typeof queryOrBundle === "string") {
      const q = queryOrBundle.trim();
      if (!q) return;
      setRefLookupBusy(true);
      try {
        const res = await fetch(`/api/ref-lookup?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (res.ok && Array.isArray(data.matches) && data.matches.length > 0) {
          picked = data.matches[0];
        } else {
          setError(`No saved trip/invoice found for Ref "${q}".`);
          return;
        }
      } finally {
        setRefLookupBusy(false);
      }
    }

    if (!picked) return;
    const inv = buildInvoicePayloadFromRefBundle(picked);
    const total = calculateInvoiceTotalBalance(inv);
    setTransportRefNo(inv.transport_ref_no || picked.transportRefNo);
    if (inv.vehicle_no) setVehicleNo(inv.vehicle_no);
    if (inv.cusdec_no) setCusdecNo(inv.cusdec_no);
    if (inv.container_no) setContainerNo(inv.container_no);
    if (inv.invoice_no) setInvoiceNumber(inv.invoice_no);
    if (total > 0) {
      setInvoiceAmount(String(total));
      if (paymentStatus === "UNBILLED") setPaymentStatus("INVOICED");
    }
    setDetectBanner(
      `Loaded saved details from Ref ${inv.transport_ref_no || picked.transportRefNo}.`
    );
  }

  async function tryExtractFromInvoice(file: File) {
    setDetecting(true);
    setDetectBanner(null);
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await fetch("/api/po/extract-invoice", { method: "POST", body: fd });
      if (!res.ok) return;
      const data = await res.json();
      if (data.poNumber || data.invoiceNumber || data.invoiceAmount) {
        if (data.poNumber && !poNumber.trim()) setPoNumber(data.poNumber);
        if (!vehicleNo.trim() && data.vehicleNo) setVehicleNo(data.vehicleNo);
        if (!refNo.trim() && data.refNo) setRefNo(data.refNo);
        if (!invoiceNumber.trim() && data.invoiceNumber) setInvoiceNumber(data.invoiceNumber);
        if (!invoiceAmount.trim() && data.invoiceAmount) {
          setInvoiceAmount(String(data.invoiceAmount));
          if (paymentStatus === "UNBILLED") setPaymentStatus("INVOICED");
        }
        if (data.existingPo) {
          setExistingPo(data.existingPo);
        }
        const parts = [
          data.poNumber ? `PO ${data.poNumber}` : null,
          data.invoiceNumber ? `Inv ${data.invoiceNumber}` : null,
          data.invoiceAmount ? `LKR ${Number(data.invoiceAmount).toLocaleString()}` : null,
        ].filter(Boolean);
        setDetectBanner(
          `Detected ${parts.join(" • ")} from "${file.name}" (${data.source.replace("_", " ")}).`
        );
      }
    } finally {
      setDetecting(false);
    }
  }

  async function appendFiles(picked: File[]) {
    if (!picked.length) return;
    const processed: QueuedManualFile[] = [];
    for (const f of picked) {
      const docType = guessDocTypeFromFilename(f.name, defaultDocType);
      const finalFile =
        enhanceScan && f.type.startsWith("image/") ? await enhanceDocumentImage(f) : f;
      processed.push({ file: finalFile, docType });
    }
    setQueuedFiles((prev) => [...prev, ...processed]);

    // If PO number is not yet entered, try reading it from the first invoice/PDF/photo
    if (!poNumber.trim() && picked[0]) {
      void tryExtractFromInvoice(picked[0]);
    }
  }

  async function handleSubmit(mode: "CREATE_AND_OPEN" | "CREATE_AND_ZIP") {
    setError(null);
    setExistingPo(null);
    const cleanPo = poNumber.trim().replace(/^po[\s.:#-]*/i, "").trim();
    if (!cleanPo) {
      setError("Please enter a PO Number.");
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.set("poNumber", cleanPo);
      fd.set("vehicleNo", vehicleNo);
      fd.set("refNo", refNo);
      fd.set("cusdecNo", cusdecNo);
      fd.set("sealNo", sealNo);
      if (transportRefNo.trim()) fd.set("transportRefNo", transportRefNo.trim());
      fd.set("containerNo", containerNo);
      fd.set("vehicleSize", vehicleSize);
      fd.set("notes", notes);
      if (invoiceNumber.trim()) fd.set("invoiceNumber", invoiceNumber.trim());
      if (invoiceAmount.trim()) fd.set("invoiceAmount", invoiceAmount.trim());
      fd.set("paymentStatus", paymentStatus);
      fd.set("docType", defaultDocType);
      fd.set("convertToPdf", String(convertToPdf));
      fd.set("cleanFileNames", String(cleanFileNames));
      fd.set("mergeIntoSinglePdf", String(mergeIntoSinglePdf));
      fd.set("createZip", String(mode === "CREATE_AND_ZIP"));
      fd.set(
        "fileDocTypes",
        JSON.stringify(queuedFiles.map((q) => q.docType))
      );
      for (const q of queuedFiles) {
        fd.append("files", q.file);
      }

      const res = await fetch("/api/po", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create PO");
        if (data.existingPo) setExistingPo(data.existingPo);
        return;
      }

      if (mode === "CREATE_AND_ZIP" && data.zip) {
        setZipSuccess({
          po: data.po,
          zipFilename: data.zip.zipFilename,
          zipUrl: data.zip.zipUrl,
          includedFiles: data.zip.includedFiles || [],
        });
        await onCreated(data.po, false);
        return;
      }

      await onCreated(data.po, queuedFiles.length === 0);
      onClose();
    } catch {
      setError("Network error while creating manual PO.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-2xl max-h-[92vh] overflow-y-auto shadow-2xl">
        <div className="sticky top-0 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between z-10">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <PlusCircle className="w-5 h-5 text-blue-600" />
              Add PO Manually
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Type a PO number (or drop an Invoice to read it) and add files or make a ZIP.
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
          {zipSuccess ? (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h3 className="text-base font-bold text-emerald-900">
                    PO {zipSuccess.po.po_number} Created &amp; ZIP Ready!
                  </h3>
                  <p className="text-xs text-emerald-800 mt-1">
                    Created <strong>{zipSuccess.zipFilename}</strong> with{" "}
                    {zipSuccess.includedFiles.length} file(s):{" "}
                    {zipSuccess.includedFiles.join(", ")}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-3">
                <a
                  href={`${zipSuccess.zipUrl}${zipSuccess.zipUrl.includes("?") ? "&" : "?"}download=1`}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold"
                >
                  <Download className="w-4 h-4" />
                  Download {zipSuccess.zipFilename}
                </a>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenExistingPo(zipSuccess.po);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
                >
                  Manage Files / Dispatch
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    PO Number <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={poNumber}
                    onChange={(e) => setPoNumber(e.target.value)}
                    placeholder="e.g. 6530011021"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Vehicle / Lorry No
                  </label>
                  <input
                    type="text"
                    value={vehicleNo}
                    onChange={(e) => setVehicleNo(e.target.value.toUpperCase())}
                    placeholder="e.g. DAC-1694"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Ref No
                  </label>
                  <input
                    type="text"
                    value={refNo}
                    onChange={(e) => setRefNo(e.target.value)}
                    placeholder="e.g. FZ-GFI-26/11-0000069"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Cusdec No
                  </label>
                  <input
                    type="text"
                    value={cusdecNo}
                    onChange={(e) => setCusdecNo(e.target.value)}
                    placeholder="e.g. S58288CBBII26"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Seal No
                    </label>
                    <input
                      type="text"
                      value={sealNo}
                      onChange={(e) => setSealNo(e.target.value)}
                      placeholder="e.g. SEAL"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2 p-3 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-bold text-indigo-950">
                        System Ref No (for handwritten book &amp; auto-fill)
                      </label>
                      {recentRefs.length > 0 && (
                        <select
                          value=""
                          onChange={(e) => {
                            const found = recentRefs.find(
                              (b) => b.transportRefNo === e.target.value
                            );
                            if (found) void applyRefBundleDetails(found);
                          }}
                          className="text-xs px-2 py-1 rounded-lg border border-indigo-200 bg-white font-semibold"
                        >
                          <option value="">Fill from saved Ref No...</option>
                          {recentRefs.map((b) => (
                            <option key={b.transportRefNo} value={b.transportRefNo}>
                              {b.transportRefNo}
                              {b.hire?.vehicle_no ? ` • ${b.hire.vehicle_no}` : ""}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={transportRefNo}
                        onChange={(e) => setTransportRefNo(e.target.value)}
                        placeholder="e.g. H.F.Z - 019"
                        className="flex-1 px-3 py-2 rounded-xl border border-indigo-200 bg-white text-sm font-bold text-indigo-800"
                      />
                      <button
                        type="button"
                        disabled={refLookupBusy || !transportRefNo.trim()}
                        onClick={() => applyRefBundleDetails(transportRefNo)}
                        className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold cursor-pointer"
                      >
                        {refLookupBusy ? "Loading..." : "Load Ref Details"}
                      </button>
                    </div>
                  </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Container No
                    </label>
                    <input
                      type="text"
                      value={containerNo}
                      onChange={(e) => setContainerNo(e.target.value)}
                      placeholder="e.g. LCL"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Vehicle Size
                    </label>
                    <input
                      type="text"
                      value={vehicleSize}
                      onChange={(e) => setVehicleSize(e.target.value)}
                      placeholder="e.g. 8.5"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Attach Files Section */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Attach Invoice / Time Sheet / Supporting Docs (Optional)
                  </label>
                  <select
                    value={defaultDocType}
                    onChange={(e) => setDefaultDocType(e.target.value as DocType)}
                    className="text-xs font-semibold border border-slate-300 rounded-lg px-2.5 py-1 bg-white text-slate-800"
                  >
                    {DOC_TYPES.map((dt) => (
                      <option key={dt.value} value={dt.value}>
                        Default Tag: {dt.label}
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
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragActive(false);
                    void appendFiles(Array.from(e.dataTransfer.files || []));
                  }}
                  className={`flex flex-col items-center justify-center gap-2 p-5 rounded-2xl border-2 border-dashed transition cursor-pointer ${
                    dragActive
                      ? "border-blue-600 bg-blue-50"
                      : "border-slate-300 bg-slate-50 hover:bg-slate-100"
                  }`}
                >
                  <Upload className="w-6 h-6 text-slate-500" />
                  <div className="text-center">
                    <p className="text-sm font-semibold text-slate-800">
                      Drop Invoice, Time Sheet, Gate Pass PDFs or Photos
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      If PO Number is blank, dropping an Invoice auto-scans the PO number on it
                    </p>
                  </div>
                  <input
                    type="file"
                    multiple
                    accept="application/pdf,image/*"
                    onChange={(e) => {
                      const picked = Array.from(e.target.files || []);
                      void appendFiles(picked);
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
                    Turn Photos into PDF
                  </label>
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={enhanceScan}
                      onChange={(e) => setEnhanceScan(e.target.checked)}
                    />
                    Clear Black &amp; White Scan
                  </label>
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={cleanFileNames}
                      onChange={(e) => setCleanFileNames(e.target.checked)}
                    />
                    Simple File Names in ZIP
                  </label>
                  <label className="flex items-center gap-1.5 font-semibold">
                    <input
                      type="checkbox"
                      checked={mergeIntoSinglePdf}
                      onChange={(e) => setMergeIntoSinglePdf(e.target.checked)}
                    />
                    Combine All into 1 PDF
                  </label>
                </div>

                {(detecting || detectBanner) && (
                  <div className="mt-2.5 p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-xs font-semibold text-blue-800 flex items-center gap-2">
                    <Sparkles className="w-4 h-4 shrink-0" />
                    <span>
                      {detecting ? "Reading PO number from invoice..." : detectBanner}
                    </span>
                  </div>
                )}

                {queuedFiles.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {queuedFiles.map((item, idx) => (
                      <div
                        key={`${item.file.name}-${idx}`}
                        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                          <span className="font-semibold text-slate-900 truncate">
                            {item.file.name}
                          </span>
                          <span className="text-slate-500 shrink-0">
                            ({formatBytes(item.file.size)})
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <select
                            value={item.docType}
                            onChange={(e) => {
                              const nextType = e.target.value as DocType;
                              setQueuedFiles((prev) =>
                                prev.map((q, i) => (i === idx ? { ...q, docType: nextType } : q))
                              );
                            }}
                            className="px-2 py-1 rounded-lg border border-slate-300 bg-white font-semibold text-slate-800"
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
                              setQueuedFiles((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Invoice No (Optional)
                  </label>
                  <input
                    type="text"
                    value={invoiceNumber}
                    onChange={(e) => {
                      setInvoiceNumber(e.target.value);
                      if (e.target.value.trim() && paymentStatus === "UNBILLED") {
                        setPaymentStatus("INVOICED");
                      }
                    }}
                    placeholder="e.g. INV-2026-041"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Amount (LKR)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={invoiceAmount}
                    onChange={(e) => {
                      setInvoiceAmount(e.target.value);
                      if (Number(e.target.value) > 0 && paymentStatus === "UNBILLED") {
                        setPaymentStatus("INVOICED");
                      }
                    }}
                    placeholder="e.g. 45000"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Payment Status
                  </label>
                  <select
                    value={paymentStatus}
                    onChange={(e) => setPaymentStatus(e.target.value as PaymentStatus)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white font-semibold"
                  >
                    <option value="UNBILLED">Unbilled</option>
                    <option value="INVOICED">Invoiced</option>
                    <option value="PAID">Paid</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional note for this PO..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex flex-wrap items-center justify-between gap-2">
                  <span>{error}</span>
                  {existingPo && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenExistingPo(existingPo);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                    >
                      Open PO {existingPo.po_number}
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSubmit("CREATE_AND_OPEN")}
                  className="flex-1 py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  {submitting
                    ? "Saving PO..."
                    : queuedFiles.length > 0
                      ? `Save PO & ${queuedFiles.length} File(s)`
                      : "Save PO & Add Files"}
                </button>
                {queuedFiles.length > 0 && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleSubmit("CREATE_AND_ZIP")}
                    className="flex-1 py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Archive className="w-4 h-4" />
                    {submitting ? "Building ZIP..." : "Save PO & Make ZIP"}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
