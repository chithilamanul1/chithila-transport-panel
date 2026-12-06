"use client";

import {
  Archive,
  CheckCircle2,
  Circle,
  Download,
  Edit3,
  Eye,
  FilePlus2,
  FileText,
  Mail,
  Printer,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { enhanceDocumentImage } from "@/lib/scanEnhance";
import {
  DOC_TYPES,
  getDocTypeLabel,
  getPoDocChecklist,
  type DocType,
  type PORequestRecord,
  type PaymentStatus,
} from "@/lib/types";
import { InvoiceGeneratorModal } from "./InvoiceGeneratorModal";
import { ZipPreviewModal } from "./ZipPreviewModal";

interface QueuedFileItem {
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

export function UploadDispatchModal({
  po,
  demoMode = false,
  onClose,
  onUpdated,
}: {
  po: PORequestRecord;
  demoMode?: boolean;
  onClose: () => void;
  onUpdated: () => Promise<void>;
}) {
  const [currentPo, setCurrentPo] = useState<PORequestRecord>(po);
  const [extraFiles, setExtraFiles] = useState<QueuedFileItem[]>([]);
  const [docType, setDocType] = useState<DocType>("INVOICE");
  const [customLabel, setCustomLabel] = useState("");
  const [notes, setNotes] = useState(po.notes || "");
  const [convertToPdf, setConvertToPdf] = useState(true);
  const [enhanceScan, setEnhanceScan] = useState(true);
  const [cleanFileNames, setCleanFileNames] = useState(true);
  const [mergeIntoSinglePdf, setMergeIntoSinglePdf] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const [showEditDetails, setShowEditDetails] = useState(false);
  const [editVehicle, setEditVehicle] = useState(po.vehicle_no || "");
  const [editRef, setEditRef] = useState(po.ref_no || "");
  const [editCusdec, setEditCusdec] = useState(po.cusdec_no || "");
  const [editSeal, setEditSeal] = useState(po.seal_no || "");
  const [editTransportRef, setEditTransportRef] = useState(po.transport_ref_no || "");
  const [editFromEmail, setEditFromEmail] = useState(po.from_email || "");
  const [editInvoiceNo, setEditInvoiceNo] = useState(po.invoice_number || "");
  const [editInvoiceAmt, setEditInvoiceAmt] = useState(
    po.invoice_amount !== null && po.invoice_amount !== undefined
      ? String(po.invoice_amount)
      : ""
  );
  const [editPaymentStatus, setEditPaymentStatus] = useState<PaymentStatus>(
    po.payment_status || "UNBILLED"
  );
  const [savingDetails, setSavingDetails] = useState(false);
  const [deletingPo, setDeletingPo] = useState(false);
  const [showZipPreview, setShowZipPreview] = useState(false);
  const [showInvoiceGenerator, setShowInvoiceGenerator] = useState(false);

  const [stagingFiles, setStagingFiles] = useState(false);
  const [zippingOnly, setZippingOnly] = useState(false);
  const [markingSubmitted, setMarkingSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [infoBanner, setInfoBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [showPreview, setShowPreview] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [replyToInput, setReplyToInput] = useState(
    po.from_email?.trim() || ""
  );
  const [replyCcInput, setReplyCcInput] = useState(
    Array.from(new Set([...(po.to_emails || []), ...(po.cc_emails || [])]))
      .filter((e) => e && e.toLowerCase() !== (po.from_email || "").trim().toLowerCase())
      .join(", ")
  );
  const [replySubjectInput, setReplySubjectInput] = useState(() => {
    const raw = po.email_subject?.trim() || `CHITHILA PO REPORT - PO ${po.po_number}`;
    return /^re:/i.test(raw) ? raw : `Re: ${raw}`;
  });
  const [deliveryProvider, setDeliveryProvider] = useState<"auto" | "gmail" | "titan">("auto");
  const [providerStatus, setProviderStatus] = useState<{
    demoMode: boolean;
    gmailConnectedEmail: string | null;
    titanConfigured: boolean;
    titanEmail: string | null;
  } | null>(null);
  const [previewData, setPreviewData] = useState<{
    subject: string;
    recipients: { to: string[]; cc: string[] };
    html: string;
    zipFilename: string;
  } | null>(null);

  const [zipSuccess, setZipSuccess] = useState<{
    zipFilename: string;
    zipUrl: string;
    zipSizeBytes: number;
    includedFiles: string[];
  } | null>(null);

  const [submitSuccess, setSubmitSuccess] = useState<{
    deliveryMode: string;
    zipFilename: string;
    zipUrl: string;
    zipSizeBytes: number;
    includedFiles: string[];
    emailPreview: { subject: string; to: string[]; cc: string[]; html: string };
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/email-preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ poId: po.id, notes: po.notes || "" }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        if (data.availableProviders) {
          setProviderStatus(data.availableProviders);
        }
        if (data.recipients?.to?.length) {
          setReplyToInput(data.recipients.to.join(", "));
        }
        if (data.recipients?.cc) {
          setReplyCcInput(data.recipients.cc.join(", "));
        }
        if (data.subject) {
          setReplySubjectInput(data.subject);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [po.id, po.notes]);

  async function loadEmailPreview() {
    const nextOpen = !showPreview;
    setShowPreview(nextOpen);
    if (!nextOpen) return;

    setPreviewLoading(true);
    try {
      const res = await fetch("/api/email-preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          poId: currentPo.id,
          notes,
          deliveryProvider,
          toEmails: replyToInput,
          ccEmails: replyCcInput,
          subject: replySubjectInput,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setPreviewData(data);
        if (data.availableProviders) {
          setProviderStatus(data.availableProviders);
        }
      }
    } catch {
      setError("Could not load email preview.");
    } finally {
      setPreviewLoading(false);
    }
  }

  async function appendFilesWithEnhance(picked: File[]) {
    if (!picked.length) return;
    const processed: QueuedFileItem[] = [];
    for (const f of picked) {
      const guessed = guessDocTypeFromFilename(f.name, docType);
      const finalFile =
        enhanceScan && f.type.startsWith("image/") ? await enhanceDocumentImage(f) : f;
      processed.push({ file: finalFile, docType: guessed });
    }
    setExtraFiles((prev) => [...prev, ...processed]);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragActive(false);
    const dropped = Array.from(e.dataTransfer.files || []);
    void appendFilesWithEnhance(dropped);
  }

  async function handleSaveDetails() {
    setSavingDetails(true);
    setError(null);
    setInfoBanner(null);
    try {
      const res = await fetch(`/api/po/${currentPo.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          vehicle_no: editVehicle,
          ref_no: editRef,
          cusdec_no: editCusdec,
          seal_no: editSeal,
          transport_ref_no: editTransportRef,
          from_email: editFromEmail,
          invoice_number: editInvoiceNo,
          invoice_amount: editInvoiceAmt === "" ? null : Number(editInvoiceAmt),
          payment_status: editPaymentStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update PO details");
        return;
      }
      setCurrentPo(data.po);
      if (editFromEmail.trim()) {
        setReplyToInput(editFromEmail.trim());
      }
      setPreviewData(null);
      setShowEditDetails(false);
      setInfoBanner("Updated PO & invoice tracking details.");
      await onUpdated();
    } catch {
      setError("Network error while saving PO details.");
    } finally {
      setSavingDetails(false);
    }
  }

  async function handleDeletePo() {
    if (
      !confirm(
        `Delete PO ${currentPo.po_number} and all its staged files? This cannot be undone.`
      )
    ) {
      return;
    }
    setDeletingPo(true);
    setError(null);
    try {
      const res = await fetch(`/api/po/${currentPo.id}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to delete PO");
        return;
      }
      await onUpdated();
      onClose();
    } catch {
      setError("Network error while deleting PO.");
    } finally {
      setDeletingPo(false);
    }
  }

  async function handleRemoveStagedDoc(docId: string) {
    setError(null);
    try {
      const res = await fetch(
        `/api/po/${currentPo.id}/stage?docId=${encodeURIComponent(docId)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error || "Could not remove document.");
        return;
      }
      setCurrentPo((prev) => ({
        ...prev,
        documents: (prev.documents || []).filter((d) => d.id !== docId),
      }));
      await onUpdated();
    } catch {
      setError("Network error while removing document.");
    }
  }

  function appendQueuedFilesToFormData(fd: FormData) {
    fd.set("docType", docType);
    if (docType === "OTHER" && customLabel.trim()) {
      fd.set("customLabel", customLabel.trim());
    }
    fd.set("notes", notes);
    fd.set("convertToPdf", String(convertToPdf));
    fd.set("cleanFileNames", String(cleanFileNames));
    fd.set("mergeIntoSinglePdf", String(mergeIntoSinglePdf));
    fd.set(
      "fileDocTypes",
      JSON.stringify(extraFiles.map((q) => q.docType))
    );
    for (const q of extraFiles) {
      fd.append("files", q.file);
    }
  }

  async function handleSaveFilesOnly() {
    if (extraFiles.length === 0) return;
    setError(null);
    setInfoBanner(null);
    setStagingFiles(true);
    try {
      const fd = new FormData();
      appendQueuedFilesToFormData(fd);
      const res = await fetch(`/api/po/${currentPo.id}/stage`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save files");
        return;
      }
      setCurrentPo(data.po);
      setEditInvoiceNo(data.po.invoice_number || "");
      setEditInvoiceAmt(
        data.po.invoice_amount !== null && data.po.invoice_amount !== undefined
          ? String(data.po.invoice_amount)
          : ""
      );
      setEditPaymentStatus(data.po.payment_status || "UNBILLED");
      setExtraFiles([]);
      setCustomLabel("");
      setZipSuccess(null);
      setInfoBanner(`Saved ${data.uploaded?.length || 1} file(s) onto PO ${currentPo.po_number}.`);
      await onUpdated();
    } catch {
      setError("Network error while saving files.");
    } finally {
      setStagingFiles(false);
    }
  }

  async function handleCreateZipOnly(markSubmitted = false) {
    setError(null);
    setInfoBanner(null);
    setZippingOnly(true);
    try {
      const fd = new FormData();
      fd.set("includeStaged", "true");
      fd.set("markSubmitted", String(markSubmitted));
      appendQueuedFilesToFormData(fd);

      const res = await fetch(`/api/po/${currentPo.id}/zip`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create ZIP archive");
        return;
      }

      setCurrentPo(data.po);
      setExtraFiles([]);
      setZipSuccess({
        zipFilename: data.zipFilename,
        zipUrl: data.zipUrl,
        zipSizeBytes: data.zipSizeBytes,
        includedFiles: data.includedFiles || [],
      });
      setInfoBanner(
        markSubmitted
          ? `Created ${data.zipFilename} and marked PO ${currentPo.po_number} as Submitted.`
          : `Created ${data.zipFilename} (${formatBytes(data.zipSizeBytes)}). Ready to download!`
      );
      await onUpdated();
    } catch {
      setError("Network error while creating ZIP archive.");
    } finally {
      setZippingOnly(false);
    }
  }

  async function handleMarkSubmittedManual() {
    setMarkingSubmitted(true);
    setError(null);
    try {
      const res = await fetch(`/api/po/${currentPo.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "SUBMITTED" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update PO status");
        return;
      }
      setCurrentPo(data.po);
      setInfoBanner(`PO ${currentPo.po_number} marked as Submitted.`);
      await onUpdated();
    } catch {
      setError("Network error while marking PO as sent.");
    } finally {
      setMarkingSubmitted(false);
    }
  }

  async function handleSubmit() {
    setError(null);
    setInfoBanner(null);
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.set("poId", currentPo.id);
      fd.set("includeStaged", "true");
      fd.set("deliveryProvider", deliveryProvider);
      if (replyToInput.trim()) fd.set("toEmails", replyToInput.trim());
      fd.set("ccEmails", replyCcInput.trim());
      if (replySubjectInput.trim()) fd.set("subject", replySubjectInput.trim());
      appendQueuedFilesToFormData(fd);

      const res = await fetch("/api/submit-po", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.zipUrl && data.zipFilename) {
          setZipSuccess({
            zipFilename: data.zipFilename,
            zipUrl: data.zipUrl,
            zipSizeBytes: 0,
            includedFiles: [],
          });
        }
        setError(data.error || "Failed to bundle ZIP and send Reply-All");
        return;
      }

      if (data.po) setCurrentPo(data.po);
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
  const hasAnySender =
    demoMode ||
    Boolean(providerStatus?.demoMode) ||
    Boolean(providerStatus?.gmailConnectedEmail) ||
    Boolean(providerStatus?.titanConfigured);
  const canReplyAll = Boolean(replyToInput.trim() || currentPo.from_email?.trim()) || demoMode;
  const checklist = getPoDocChecklist(currentPo);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full max-w-2xl rounded-t-3xl sm:rounded-2xl max-h-[92vh] overflow-y-auto overflow-x-hidden shadow-2xl">
        {/* Modal Header */}
        <div className="sticky top-0 bg-white border-b border-slate-200 px-4 sm:px-6 py-4 flex items-center justify-between gap-2 z-10">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-lg font-bold text-slate-900">
                PO {currentPo.po_number}
              </h2>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-bold">
                {currentPo.vehicle_no || "No Lorry"}
              </span>
              {currentPo.mail_provider === "manual" && (
                <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold">
                  Manual PO
                </span>
              )}
              <button
                type="button"
                onClick={() => setShowInvoiceGenerator(true)}
                className="px-2.5 py-0.5 rounded-md bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer"
              >
                <Printer className="w-3 h-3" />
                Make / Print Invoice
              </button>
              <button
                type="button"
                onClick={() => setShowEditDetails((v) => !v)}
                className="px-2 py-0.5 rounded-md border border-slate-200 hover:bg-slate-100 text-slate-600 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
              >
                <Edit3 className="w-3 h-3" />
                Edit Details
              </button>
              <button
                type="button"
                disabled={deletingPo}
                onClick={handleDeletePo}
                className="px-2 py-0.5 rounded-md border border-rose-200 hover:bg-rose-50 text-rose-600 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                title="Delete PO"
              >
                <Trash2 className="w-3 h-3" />
                Delete
              </button>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Ref: {currentPo.ref_no || "—"} • Cusdec: {currentPo.cusdec_no || "—"} • ZIP:{" "}
              <code className="font-semibold text-slate-800">
                Po {currentPo.po_number}.zip
              </code>
              {currentPo.invoice_amount ? (
                <>
                  {" "}
                  • <strong>LKR {Number(currentPo.invoice_amount).toLocaleString()}</strong> (
                  {currentPo.payment_status || "INVOICED"})
                </>
              ) : null}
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

        <div className="p-4 sm:p-6 space-y-5">
          {/* Document Completeness Checklist */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-700 uppercase tracking-wider">
                Files Check ({checklist.completedCount}/{checklist.totalCount})
              </span>
              {checklist.isComplete ? (
                <span className="text-emerald-700 font-bold">All Main Files Added</span>
              ) : (
                <span className="text-amber-700 font-semibold">
                  Missing: {checklist.missingLabels.join(", ")}
                </span>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {checklist.items.map((item) => (
                <span
                  key={item.docType}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                    item.present
                      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                      : "bg-white border-slate-200 text-slate-500"
                  }`}
                >
                  {item.present ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Circle className="w-3.5 h-3.5 text-slate-300" />
                  )}
                  {item.label}
                </span>
              ))}
            </div>
          </div>

          {showEditDetails && (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Edit PO &amp; Invoice Billing Details
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Vehicle No</label>
                  <input
                    type="text"
                    value={editVehicle}
                    onChange={(e) => setEditVehicle(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Ref No</label>
                  <input
                    type="text"
                    value={editRef}
                    onChange={(e) => setEditRef(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Cusdec No</label>
                  <input
                    type="text"
                    value={editCusdec}
                    onChange={(e) => setEditCusdec(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Seal No</label>
                  <input
                    type="text"
                    value={editSeal}
                    onChange={(e) => setEditSeal(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Invoice Number</label>
                  <input
                    type="text"
                    value={editInvoiceNo}
                    onChange={(e) => setEditInvoiceNo(e.target.value)}
                    placeholder="e.g. INV-2026-041"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    Invoice Amount (LKR)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={editInvoiceAmt}
                    onChange={(e) => setEditInvoiceAmt(e.target.value)}
                    placeholder="e.g. 45000"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Payment Status</label>
                  <select
                    value={editPaymentStatus}
                    onChange={(e) => setEditPaymentStatus(e.target.value as PaymentStatus)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                  >
                    <option value="UNBILLED">Unbilled</option>
                    <option value="INVOICED">Invoiced</option>
                    <option value="PAID">Paid</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">
                    Transport Ref. NO
                  </label>
                  <input
                    type="text"
                    value={editTransportRef}
                    onChange={(e) => setEditTransportRef(e.target.value)}
                    placeholder="H.F.Z - 015"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-600 mb-1">
                    Reply-To Email (for Reply-All)
                  </label>
                  <input
                    type="email"
                    value={editFromEmail}
                    onChange={(e) => setEditFromEmail(e.target.value)}
                    placeholder="bhagya.srimali@advantis.world"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowEditDetails(false)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingDetails}
                  onClick={handleSaveDetails}
                  className="px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                >
                  {savingDetails ? "Saving..." : "Save Details"}
                </button>
              </div>
            </div>
          )}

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
              {infoBanner && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
                  {infoBanner}
                </div>
              )}

              {/* Existing or Newly Created Manual ZIP Box */}
              {(zipSuccess || currentPo.zip_url) && (
                <div className="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-emerald-900">
                    <div className="font-bold flex items-center gap-1.5">
                      <Archive className="w-4 h-4 text-emerald-600" />
                      {zipSuccess?.zipFilename || currentPo.zip_filename || `Po ${currentPo.po_number}.zip`}
                    </div>
                    {zipSuccess && (
                      <div className="text-emerald-700 mt-0.5">
                        {formatBytes(zipSuccess.zipSizeBytes)} •{" "}
                        {zipSuccess.includedFiles.length} file(s):{" "}
                        {zipSuccess.includedFiles.join(", ")}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowZipPreview(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-900 text-xs font-bold cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview ZIP
                    </button>
                    <a
                      href={`${(zipSuccess?.zipUrl || currentPo.zip_url)!}${
                        (zipSuccess?.zipUrl || currentPo.zip_url)!.includes("?") ? "&" : "?"
                      }download=1`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download ZIP
                    </a>
                    {currentPo.status !== "SUBMITTED" && (
                      <button
                        type="button"
                        disabled={markingSubmitted}
                        onClick={handleMarkSubmittedManual}
                        className="px-3 py-2 rounded-xl bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-900 text-xs font-bold cursor-pointer"
                      >
                        {markingSubmitted ? "Updating..." : "Mark as Sent"}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Staged Documents */}
              {stagedCount > 0 && (
                <div>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                    Added Files ({stagedCount})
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

              {/* Add Additional Files */}
              <div>
                <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                    Add Files (Invoice, Time Sheet, Gate Pass, Photos)
                  </label>
                  <select
                    value={docType}
                    onChange={(e) => setDocType(e.target.value as DocType)}
                    className="text-xs font-semibold border border-slate-300 rounded-lg px-2.5 py-1 bg-white text-slate-800"
                  >
                    {DOC_TYPES.map((dt) => (
                      <option key={dt.value} value={dt.value}>
                        Default Tag: {dt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {docType === "OTHER" && (
                  <input
                    type="text"
                    placeholder="Custom document label (e.g. Weighbridge Slip)"
                    value={customLabel}
                    onChange={(e) => setCustomLabel(e.target.value)}
                    className="mb-2.5 w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                  />
                )}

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
                      Drop PDFs / Scans (Invoice, Time Sheet, Gate Pass) or tap to select
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      PDF, JPEG, PNG, WebP • Uploading an Invoice also auto-reads Invoice No &amp; Amount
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
                    Auto-Convert Photos to PDF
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
                    Simple File Names in ZIP (e.g. Invoice_{currentPo.po_number}.pdf)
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

                {extraFiles.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {extraFiles.map((item, idx) => (
                      <div
                        key={`${item.file.name}-${idx}`}
                        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-1">
                          <FileText className="w-4 h-4 text-slate-600 shrink-0" />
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
                              setExtraFiles((prev) =>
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
                              setExtraFiles((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}

                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={stagingFiles}
                        onClick={handleSaveFilesOnly}
                        className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <FilePlus2 className="w-3.5 h-3.5" />
                        {stagingFiles
                          ? "Saving Files..."
                          : `Save ${extraFiles.length} File(s) to PO`}
                      </button>
                    </div>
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

              {/* Reply Email Settings + Recipients */}
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-700">
                    <Mail className="w-4 h-4 text-blue-600" />
                    Hayleys Email Reply Details
                  </div>
                  <select
                    value={deliveryProvider}
                    onChange={(e) => {
                      setDeliveryProvider(e.target.value as "auto" | "gmail" | "titan");
                      setPreviewData(null);
                    }}
                    className="text-xs font-semibold px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800"
                  >
                    <option value="auto">Auto Sender (Recommended)</option>
                    <option value="gmail">
                      Gmail{providerStatus?.gmailConnectedEmail ? ` (${providerStatus.gmailConnectedEmail})` : " (Not Connected)"}
                    </option>
                    <option value="titan">
                      Titan Mail{providerStatus?.titanEmail ? ` (${providerStatus.titanEmail})` : ""}
                    </option>
                  </select>
                </div>

                {providerStatus && !hasAnySender && (
                  <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
                    <span>
                      Connect Gmail (or configure Titan Mail) in Settings to send emails directly.
                    </span>
                    <Link
                      href="/settings"
                      className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-bold text-[11px]"
                    >
                      Open Settings
                    </Link>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      To (Hayleys Coordinator Email)
                    </label>
                    <input
                      type="text"
                      value={replyToInput}
                      onChange={(e) => {
                        setReplyToInput(e.target.value);
                        setPreviewData(null);
                      }}
                      placeholder="bhagya.srimali@advantis.world"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Cc (Reply-All Team Emails)
                    </label>
                    <input
                      type="text"
                      value={replyCcInput}
                      onChange={(e) => {
                        setReplyCcInput(e.target.value);
                        setPreviewData(null);
                      }}
                      placeholder="Optional comma-separated CC emails"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-600 mb-1">
                      Email Subject {currentPo.rfc_message_id ? "(Threaded Reply)" : ""}
                    </label>
                    <input
                      type="text"
                      value={replySubjectInput}
                      onChange={(e) => {
                        setReplySubjectInput(e.target.value);
                        setPreviewData(null);
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-medium"
                    />
                  </div>
                </div>

                {/* Email & Signature Preview Toggle */}
                <div className="rounded-xl border border-slate-200 overflow-hidden bg-white">
                  <button
                    type="button"
                    onClick={loadEmailPreview}
                    className="w-full px-3.5 py-2.5 bg-white hover:bg-slate-50 flex items-center justify-between text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <Eye className="w-3.5 h-3.5 text-blue-600" />
                      {previewLoading
                        ? "Loading Email Preview..."
                        : "Preview Reply Email & Company Signature"}
                    </span>
                    <span>{showPreview ? "Hide" : "Show"}</span>
                  </button>

                  {showPreview && previewData && (
                    <div className="p-3.5 bg-white border-t border-slate-200 text-xs space-y-2">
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
                      <div className="mt-2 p-3 rounded-lg bg-slate-50 border border-slate-200 overflow-x-auto">
                        <div dangerouslySetInnerHTML={{ __html: previewData.html }} />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-sm font-medium text-rose-800">
                  {error}
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
                <button
                  type="button"
                  disabled={zippingOnly || submitting || totalCount === 0}
                  onClick={() => handleCreateZipOnly(false)}
                  className="flex-1 min-h-[46px] py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow cursor-pointer"
                >
                  <Archive className="w-4 h-4" />
                  {zippingOnly
                    ? "Making ZIP..."
                    : `Make ZIP (${totalCount})`}
                </button>

                <button
                  type="button"
                  disabled={submitting || zippingOnly || totalCount === 0 || !canReplyAll}
                  onClick={handleSubmit}
                  title={
                    !canReplyAll
                      ? "Enter a To email address above or use Make ZIP"
                      : undefined
                  }
                  className="flex-1 min-h-[46px] py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  {submitting
                    ? "Sending Email..."
                    : currentPo.status === "SUBMITTED"
                      ? `Re-send Email with ZIP (${totalCount})`
                      : `Send Email with ZIP (${totalCount})`}
                </button>
              </div>
              {!canReplyAll && (
                <p className="text-[11px] text-slate-500 text-center">
                  Enter a Hayleys recipient email in <strong>To</strong> above to send, or click{" "}
                  <strong>Make ZIP</strong> to download manually.
                </p>
              )}
            </>
          )}
        </div>
      </div>

      {showZipPreview && (
        <ZipPreviewModal po={currentPo} onClose={() => setShowZipPreview(false)} />
      )}

      {showInvoiceGenerator && (
        <InvoiceGeneratorModal
          po={currentPo}
          onClose={() => setShowInvoiceGenerator(false)}
          onSavedToPo={async (updatedPo) => {
            setCurrentPo(updatedPo);
            setEditInvoiceNo(updatedPo.invoice_number || "");
            setEditInvoiceAmt(
              updatedPo.invoice_amount !== null && updatedPo.invoice_amount !== undefined
                ? String(updatedPo.invoice_amount)
                : ""
            );
            setEditPaymentStatus(updatedPo.payment_status || "INVOICED");
            setEditTransportRef(updatedPo.transport_ref_no || "");
            await onUpdated();
          }}
        />
      )}
    </div>
  );
}
