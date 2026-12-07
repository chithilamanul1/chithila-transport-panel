"use client";

import { Bot, CheckCircle2, FileText, MessageSquare, QrCode, RefreshCw, Smartphone, Sparkles, Upload } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { PORequestRecord } from "@/lib/types";
import { getDocTypeLabel } from "@/lib/types";

export function WhatsAppAIModal({
  onMatchedAndAttached,
}: {
  onMatchedAndAttached: () => Promise<void>;
}) {
  const [senderName, setSenderName] = useState("Thatha (WhatsApp)");
  const [messageText, setMessageText] = useState("Po 6530010932");
  const [files, setFiles] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<{
    configured?: boolean;
    provider?: string;
    status?: string;
    qrDataUrl?: string | null;
    pairingCode?: string | null;
    phoneNumber?: string | null;
    profileName?: string | null;
    instanceName?: string;
    error?: string | null;
    message?: string;
  } | null>(null);
  const [resettingQr, setResettingQr] = useState(false);
  const [testMatchResult, setTestMatchResult] = useState<{
    matchedPoNumber: string | null;
    confidence: number;
    detectedDocType: string;
    reason: string;
    usedAi: boolean;
    model: string;
    matchedPo?: PORequestRecord | null;
  } | null>(null);
  const [ingestResult, setIngestResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refreshBridgeStatus() {
    try {
      const res = await fetch("/api/whatsapp/bridge");
      if (res.ok) {
        setBridgeStatus(await res.json());
      }
    } catch {
      // ignore
    }
  }

  async function handleResetQr() {
    setResettingQr(true);
    try {
      const res = await fetch("/api/whatsapp/bridge", { method: "POST" });
      const data = await res.json();
      if (data?.qrDataUrl || data?.pairingCode) {
        setBridgeStatus((prev) => ({
          ...prev,
          status: "connecting",
          qrDataUrl: data.qrDataUrl,
          pairingCode: data.pairingCode,
          message: data.message,
        }));
      } else {
        await refreshBridgeStatus();
      }
    } finally {
      setResettingQr(false);
    }
  }

  useEffect(() => {
    let active = true;
    const poll = () => {
      fetch("/api/whatsapp/bridge")
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (active && data) setBridgeStatus(data);
        })
        .catch(() => undefined);
    };
    poll();
    const timer = setInterval(poll, 3500);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  async function handleRunAIMatch() {
    setError(null);
    setIngestResult(null);
    setLoading(true);
    try {
      const res = await fetch("/api/ai/match", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: messageText,
          fileNames: files.map((f) => f.name),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "AI matching failed");
        return;
      }
      setTestMatchResult({ ...data.result, matchedPo: data.matchedPo });
    } finally {
      setLoading(false);
    }
  }

  async function handleAttachViaWhatsAppIngest() {
    setError(null);
    setIngestResult(null);
    setLoading(true);
    try {
      const fd = new FormData();
      fd.set("senderName", senderName);
      fd.set("senderPhone", "WhatsApp");
      fd.set("messageText", messageText);
      for (const f of files) {
        fd.append("files", f);
      }

      const res = await fetch("/api/whatsapp/ingest", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "WhatsApp ingest failed");
        return;
      }

      if (data.matchedPo) {
        setIngestResult(
          `Matched to PO ${data.matchedPo.po_number} (${data.matchedPo.vehicle_no}) via ${data.aiResult.model}. Attached ${data.attachedCount} file(s)!`
        );
        setFiles([]);
        await onMatchedAndAttached();
      } else {
        setError(
          `No open PO matched "${messageText}". Try including a PO number or lorry number.`
        );
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Left: WhatsApp + OpenRouter AI Quick Ingest */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <MessageSquare className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              WhatsApp + OpenRouter AI Matcher
            </h2>
            <p className="text-xs text-slate-500">
              Drop Dad&apos;s CamScanner PDFs + paste WhatsApp text — AI matches PO &amp; doc type
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              WhatsApp Sender Name
            </label>
            <input
              type="text"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              WhatsApp Message / Caption
            </label>
            <textarea
              rows={3}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder='e.g. "Po 6530010932" or "gate pass and boi pass for lorry DAC-1694"'
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              CamScanner PDFs / Photos from WhatsApp
            </label>
            <label className="flex items-center justify-center gap-2 p-4 rounded-xl border-2 border-dashed border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
              <Upload className="w-4 h-4" />
              <span>
                {files.length
                  ? `${files.length} file(s) selected`
                  : "Select CamScanner PDFs or images"}
              </span>
              <input
                type="file"
                multiple
                accept="application/pdf,image/*"
                onChange={(e) => setFiles(Array.from(e.target.files || []))}
                className="hidden"
              />
            </label>
            {files.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {files.map((f, i) => (
                  <span
                    key={`${f.name}-${i}`}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 text-xs text-slate-800"
                  >
                    <FileText className="w-3 h-3" />
                    {f.name}
                  </span>
                ))}
              </div>
            )}
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}
          {ingestResult && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{ingestResult}</span>
            </div>
          )}

          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              disabled={loading}
              onClick={handleRunAIMatch}
              className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-blue-600" />
              Test AI Match Only
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={handleAttachViaWhatsAppIngest}
              className="flex-1 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Bot className="w-4 h-4" />
              {loading ? "Analyzing..." : "Match & Attach Files to PO"}
            </button>
          </div>
        </div>
      </div>

      {/* Right: AI Result + Dokploy WhatsApp Webhook Endpoints */}
      <div className="space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
            <Bot className="w-4 h-4 text-blue-600" />
            AI Match Output
          </h3>
          {testMatchResult ? (
            <div className="space-y-2 text-xs bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="flex justify-between">
                <span className="text-slate-500">Matched PO:</span>
                <span className="font-bold text-slate-900">
                  {testMatchResult.matchedPoNumber || "None"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Detected Doc Tag:</span>
                <span className="font-bold text-blue-700">
                  {getDocTypeLabel(testMatchResult.detectedDocType as never)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Confidence / Model:</span>
                <span className="font-semibold text-slate-700">
                  {Math.round(testMatchResult.confidence * 100)}% ({testMatchResult.model})
                </span>
              </div>
              <p className="text-slate-600 pt-1 border-t border-slate-200">
                {testMatchResult.reason}
              </p>
            </div>
          ) : (
            <p className="text-xs text-slate-500">
              Click &ldquo;Test AI Match Only&rdquo; to preview how OpenRouter matches casual
              WhatsApp messages to your open Hayleys POs.
            </p>
          )}
        </div>

        <div className="bg-slate-900 text-slate-100 rounded-2xl p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              {bridgeStatus?.provider === "evolution" ? (
                <Smartphone className="w-4 h-4 text-emerald-400" />
              ) : (
                <QrCode className="w-4 h-4 text-emerald-400" />
              )}
              WhatsApp Connection {bridgeStatus?.provider === "evolution" ? "(Evolution API)" : "(Baileys)"}
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetQr}
                disabled={resettingQr}
                className="px-2.5 py-1 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold cursor-pointer"
              >
                {resettingQr ? "Generating..." : "Scan QR"}
              </button>
              <button
                type="button"
                onClick={refreshBridgeStatus}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className="w-3 h-3" />
                Refresh
              </button>
            </div>
          </div>

          {bridgeStatus?.status === "connected" ? (
            <div className="p-3.5 rounded-xl bg-emerald-950/60 border border-emerald-700 text-emerald-200 font-semibold space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>
                  Connected to WhatsApp ({bridgeStatus.profileName ? `${bridgeStatus.profileName} • ` : ""}
                  {bridgeStatus.phoneNumber || bridgeStatus.instanceName || "Active"})
                </span>
              </div>
              <p className="text-[11px] text-emerald-300 font-normal">
                Dad&apos;s &amp; drivers&apos; PDFs and queries auto-match and attach to open POs!
              </p>
            </div>
          ) : bridgeStatus?.qrDataUrl ? (
            <div className="bg-white p-3 rounded-xl w-fit mx-auto text-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={bridgeStatus.qrDataUrl}
                alt="WhatsApp Link QR Code"
                className="w-52 h-52 mx-auto"
              />
              <p className="text-[11px] font-semibold text-slate-700 mt-1">
                Scan in WhatsApp &rarr; Linked Devices
              </p>
              {bridgeStatus.pairingCode && (
                <p className="text-xs font-mono font-bold text-emerald-700 mt-1">
                  Pairing Code: {bridgeStatus.pairingCode}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-1.5 bg-slate-800/80 p-3 rounded-xl">
              <p className="text-slate-300 leading-relaxed">
                Status: <strong className="text-white">{bridgeStatus?.status || "loading"}</strong>{" "}
                — {bridgeStatus?.message || "Click 'Scan QR' to connect your WhatsApp."}
              </p>
              {bridgeStatus?.error && (
                <p className="text-rose-300 text-[11px]">{bridgeStatus.error}</p>
              )}
            </div>
          )}

          <div className="bg-slate-800 rounded-xl p-3 font-mono text-[11px] space-y-1.5">
            <div>
              <span className="text-emerald-400">Evolution Webhook:</span>{" "}
              https://chithilatransport.lk/api/whatsapp/webhook
            </div>
            <div>
              <span className="text-sky-400">Bridge Ingest:</span>{" "}
              POST https://chithilatransport.lk/api/whatsapp/ingest
            </div>
            <div className="text-slate-400 flex items-center justify-between">
              <span>Settings &gt; Evolution API to update keys</span>
              <Link href="/settings" className="text-emerald-400 hover:underline">
                Open Settings &rarr;
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
