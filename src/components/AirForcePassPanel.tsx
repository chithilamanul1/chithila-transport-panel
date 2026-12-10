"use client";

import React, { useState, useEffect, useCallback } from "react";
import { FileText, Send, Download, CheckCircle2, Clock, AlertTriangle, RefreshCw, Eye, ShieldCheck, UserCheck } from "lucide-react";
import type { AirforcePassRecord } from "@/lib/types";

interface DriverOption {
  id: string;
  username: string;
  full_name: string;
  phone?: string | null;
  assigned_vehicle?: string | null;
}

export function AirForcePassPanel() {
  const [passes, setPasses] = useState<AirforcePassRecord[]>([]);
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [emailingId, setEmailingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: "success" | "error" | "info"; message: string } | null>(null);

  // Form State (Default visit date to tomorrow)
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().slice(0, 10);

  const [driverName, setDriverName] = useState("");
  const [driverIdCard, setDriverIdCard] = useState("");
  const [vehicleNumber, setVehicleNumber] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [visitDate, setVisitDate] = useState(tomorrowStr);
  const [notes, setNotes] = useState("");
  const [pasteData, setPasteData] = useState("");

  // Preview State
  const [activePreviewPass, setActivePreviewPass] = useState<AirforcePassRecord | null>(null);

  const fetchPasses = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/passes");
      const data = await res.json();
      if (res.ok && data.passes) {
        setPasses(data.passes);
        if (!activePreviewPass && data.passes.length > 0) {
          setActivePreviewPass(data.passes[0]);
        }
      }
    } catch {
      setBanner({ type: "error", message: "Failed to load past Air Force passes." });
    } finally {
      setLoading(false);
    }
  }, [activePreviewPass]);

  const fetchDrivers = useCallback(async () => {
    try {
      const res = await fetch("/api/drivers");
      const data = await res.json();
      if (res.ok && data.drivers) {
        setDrivers(data.drivers);
      }
    } catch {
      // Drivers list optional
    }
  }, []);

  useEffect(() => {
    void fetchPasses();
    void fetchDrivers();
  }, [fetchPasses, fetchDrivers]);

  // Quick Paste Data Parser (matches original site)
  // Example: "Pp 8993, 870920326v, bmdk bandara, 0776562266"
  function handleParsePaste() {
    if (!pasteData.trim()) return;
    const parts = pasteData.split(/[,|\n]+/).map((s) => s.trim()).filter(Boolean);
    if (!parts.length) return;

    let foundVehicle = "";
    let foundId = "";
    let foundName = "";
    let foundPhone = "";

    for (const p of parts) {
      const cleaned = p.replace(/^pp\s+/i, "").trim();

      // Check NIC: 9 digits + V/X or 12 digits
      if (/^\d{9}[vVxX]$|^\d{12}$/.test(cleaned.replace(/\s+/g, ""))) {
        foundId = cleaned.toUpperCase();
      }
      // Check phone: starts with 0 or +94 or 94 and is 9-12 digits
      else if (/^(\+?94|0)?7\d{8}$/.test(cleaned.replace(/[\s-]/g, ""))) {
        foundPhone = cleaned;
      }
      // Check vehicle: e.g. "8993", "WP LB-8993", "DAC-1694", "41-4239"
      else if (/^[A-Z]{2,3}[-\s]?[A-Z]{2,3}[-\s]?\d{4}$|^\d{2,3}[-\s]?\d{4}$|^\d{4}$/i.test(cleaned)) {
        foundVehicle = cleaned.toUpperCase();
      }
      // Default name
      else if (cleaned.length > 2 && !foundName) {
        foundName = cleaned;
      }
    }

    if (foundName) setDriverName(foundName);
    if (foundId) setDriverIdCard(foundId);
    if (foundVehicle) setVehicleNumber(foundVehicle);
    if (foundPhone) setDriverPhone(foundPhone);

    setBanner({
      type: "info",
      message: `Parsed data: ${[foundVehicle, foundId, foundName, foundPhone].filter(Boolean).join(" · ")}`,
    });
  }

  function handleSelectDriver(driverId: string) {
    const d = drivers.find((x) => x.id === driverId);
    if (!d) return;
    setDriverName(d.full_name || d.username);
    if (d.phone) setDriverPhone(d.phone);
    if (d.assigned_vehicle) setVehicleNumber(d.assigned_vehicle);
  }

  async function handleCreatePass(e: React.FormEvent) {
    e.preventDefault();
    if (!driverName || !driverIdCard || !vehicleNumber || !visitDate) {
      setBanner({ type: "error", message: "Please fill in Driver Name, ID Card, Vehicle Number, and Visit Date." });
      return;
    }

    setSubmitting(true);
    setBanner(null);

    try {
      const res = await fetch("/api/passes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          driverName,
          driverIdCard,
          vehicleNumber,
          driverPhone,
          visitDate,
          notes,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", message: data.error || "Failed to create pass" });
        return;
      }

      setBanner({
        type: "success",
        message: `Air Force Pass created! Reference: ${data.pass.pass_ref}. Ready to preview or email.`,
      });

      setActivePreviewPass(data.pass);
      await fetchPasses();
    } catch {
      setBanner({ type: "error", message: "Network error while generating pass PDF." });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleEmailAirforce(pass: AirforcePassRecord) {
    const confirmed = window.confirm(
      `Send official Air Force Day Pass for vehicle ${pass.vehicle_number} (Driver: ${pass.driver_name}) to passofficebia@gmail.com?\n\nThis will send an official email with letterhead and signature.`
    );
    if (!confirmed) return;

    setEmailingId(pass.id);
    setBanner(null);

    try {
      const res = await fetch(`/api/passes/${pass.id}/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (!res.ok) {
        setBanner({ type: "error", message: data.error || "Failed to dispatch email." });
        return;
      }

      setBanner({
        type: "success",
        message: `Official permission letter emailed to ${pass.email_to || "passofficebia@gmail.com"} successfully!`,
      });
      await fetchPasses();
    } catch {
      setBanner({ type: "error", message: "Network error while emailing pass." });
    } finally {
      setEmailingId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white rounded-2xl p-6 shadow-md border border-blue-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-400 text-amber-950 uppercase tracking-wider">
                Restricted Operations
              </span>
              <span className="flex items-center gap-1 text-xs text-blue-200">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                Server-Side Signature Security
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black mt-2 tracking-tight">
              Sri Lanka Air Force One-Day Permission Passes
            </h2>
            <p className="text-sm text-blue-200 mt-1 max-w-2xl">
              Official permission letters for Bandaranaike International Airport Cargo Village access. Letters are signed server-side and dispatched directly to{" "}
              <strong className="text-white underline">passofficebia@gmail.com</strong> with audit tracking.
            </p>
          </div>
          <button
            type="button"
            onClick={fetchPasses}
            disabled={loading}
            className="self-start md:self-auto px-4 py-2 rounded-xl bg-blue-800/80 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 border border-blue-700 transition"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Refresh Passes
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`p-4 rounded-xl border text-sm font-semibold flex items-center justify-between gap-3 ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-300 text-emerald-900"
              : banner.type === "error"
              ? "bg-rose-50 border-rose-300 text-rose-900"
              : "bg-blue-50 border-blue-300 text-blue-900"
          }`}
        >
          <span>{banner.message}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-bold hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Grid: Generator Form & Live PDF Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Form: 5 Cols */}
        <div className="lg:col-span-5 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-blue-600" />
              Issue New Pass
            </h3>
            {drivers.length > 0 && (
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                <select
                  aria-label="Autofill Driver from Fleet"
                  onChange={(e) => handleSelectDriver(e.target.value)}
                  defaultValue=""
                  className="bg-slate-50 border border-slate-200 rounded-lg text-xs py-1 px-2 font-medium"
                >
                  <option value="" disabled>Autofill Driver...</option>
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.full_name} ({d.assigned_vehicle || "No lorry"})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Quick Paste Box */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
              <span>Quick Paste (From WhatsApp / SMS / Signal)</span>
              <span className="text-[11px] text-slate-400 font-normal">e.g. Pp 8993, 870920326v, bmdk bandara, 0776562266</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={pasteData}
                onChange={(e) => setPasteData(e.target.value)}
                placeholder="Pp 8993, 870920326v, bmdk bandara, 0776562266"
                className="flex-1 text-xs px-3 py-2 border border-slate-300 rounded-lg bg-white"
              />
              <button
                type="button"
                onClick={handleParsePaste}
                className="px-3 py-2 bg-slate-800 text-white text-xs font-bold rounded-lg hover:bg-slate-900 shrink-0"
              >
                Parse
              </button>
            </div>
          </div>

          <form onSubmit={handleCreatePass} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Driver Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={driverName}
                  onChange={(e) => setDriverName(e.target.value)}
                  placeholder="e.g. K.M. Bandara"
                  className="w-full text-xs px-3 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-semibold text-slate-900"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Driver NIC / ID Card *
                </label>
                <input
                  type="text"
                  required
                  value={driverIdCard}
                  onChange={(e) => setDriverIdCard(e.target.value.toUpperCase())}
                  placeholder="e.g. 198709203260 / 870920326V"
                  className="w-full text-xs px-3 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-mono font-bold text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Vehicle Number *
                </label>
                <input
                  type="text"
                  required
                  value={vehicleNumber}
                  onChange={(e) => setVehicleNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. WP LB-8993 / 8993"
                  className="w-full text-xs px-3 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-mono font-bold text-blue-900"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Driver Phone (Optional)
                </label>
                <input
                  type="tel"
                  value={driverPhone}
                  onChange={(e) => setDriverPhone(e.target.value)}
                  placeholder="077 656 2266"
                  className="w-full text-xs px-3 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-medium"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Shipment / Visit Date *
                </label>
                <input
                  type="date"
                  required
                  value={visitDate}
                  onChange={(e) => setVisitDate(e.target.value)}
                  className="w-full text-xs px-3 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 font-semibold"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-slate-700 block mb-1">
                  Notes / Internal Ref
                </label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g. Katunayake Cargo Gate 2"
                  className="w-full text-xs px-3 py-2.5 border border-slate-300 rounded-xl focus:ring-2 focus:ring-blue-500 text-xs"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-extrabold text-xs shadow-sm flex items-center justify-center gap-2 transition disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  Generating Server-Signed PDF...
                </>
              ) : (
                <>
                  <FileText className="w-4 h-4" />
                  Generate Official Pass PDF
                </>
              )}
            </button>
          </form>
        </div>

        {/* Right Preview: 7 Cols */}
        <div className="lg:col-span-7 bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex flex-col">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
            <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
              <Eye className="w-4 h-4 text-indigo-600" />
              Pass Document Preview
            </h3>
            {activePreviewPass && (
              <div className="flex items-center gap-2">
                <a
                  href={`/api/passes/${activePreviewPass.id}/download`}
                  target="_blank"
                  rel="noreferrer"
                  download={activePreviewPass.pdf_filename || "airforce_pass.pdf"}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => handleEmailAirforce(activePreviewPass)}
                  disabled={emailingId === activePreviewPass.id}
                  className="px-3.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  {emailingId === activePreviewPass.id ? "Sending..." : "Email Air Force"}
                </button>
              </div>
            )}
          </div>

          {activePreviewPass ? (
            <div className="flex-1 min-h-[500px] border border-slate-200 rounded-xl overflow-hidden bg-slate-50 flex flex-col">
              <div className="bg-slate-100 px-4 py-2 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
                <span>
                  Ref: <strong>{activePreviewPass.pass_ref}</strong> · Lorry:{" "}
                  <strong>{activePreviewPass.vehicle_number}</strong> · Date:{" "}
                  <strong>{activePreviewPass.visit_date}</strong>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                    activePreviewPass.status === "EMAILED"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-blue-100 text-blue-800"
                  }`}
                >
                  {activePreviewPass.status}
                </span>
              </div>
              <iframe
                title="Air Force Pass Preview"
                src={`/api/passes/${activePreviewPass.id}/download`}
                className="w-full flex-1 border-0"
              />
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-slate-400 border-2 border-dashed border-slate-200 rounded-xl">
              <FileText className="w-12 h-12 text-slate-300 mb-3" />
              <div className="text-sm font-semibold text-slate-600">No Pass Selected for Preview</div>
              <div className="text-xs text-slate-400 mt-1">
                Fill the form on the left or select a pass from history below to preview the letterhead and signature.
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Pass History Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">Pass History &amp; Dispatches</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Permanent record of all generated passes and official Air Force email timestamps.
            </p>
          </div>
          <span className="text-xs font-bold text-slate-500 bg-slate-100 px-3 py-1 rounded-full">
            {passes.length} Passes Issued
          </span>
        </div>

        {passes.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No passes issued yet. Generate your first Air Force permission pass above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
                <tr>
                  <th className="px-6 py-3">Pass Ref</th>
                  <th className="px-6 py-3">Shipment Date</th>
                  <th className="px-6 py-3">Vehicle</th>
                  <th className="px-6 py-3">Driver Name &amp; NIC</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3">Created / Sent At</th>
                  <th className="px-6 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium text-slate-800">
                {passes.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition">
                    <td className="px-6 py-3.5 font-mono font-bold text-slate-900">
                      {p.pass_ref}
                    </td>
                    <td className="px-6 py-3.5 font-bold text-slate-900">
                      {p.visit_date}
                    </td>
                    <td className="px-6 py-3.5 font-mono font-extrabold text-blue-700">
                      {p.vehicle_number}
                    </td>
                    <td className="px-6 py-3.5">
                      <div className="font-bold text-slate-900">{p.driver_name}</div>
                      <div className="text-[11px] font-mono text-slate-500">{p.driver_id_card}</div>
                    </td>
                    <td className="px-6 py-3.5">
                      {p.status === "EMAILED" ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          Emailed
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-blue-100 text-blue-800">
                          <Clock className="w-3 h-3 text-blue-600" />
                          PDF Ready
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-3.5 text-slate-500 text-[11px]">
                      {p.emailed_at ? (
                        <div>
                          <div className="text-emerald-700 font-semibold">
                            Sent: {new Date(p.emailed_at).toLocaleString()}
                          </div>
                          <div className="text-slate-400">By {p.approved_by || p.created_by}</div>
                        </div>
                      ) : (
                        <div>Created {new Date(p.created_at).toLocaleDateString()}</div>
                      )}
                    </td>
                    <td className="px-6 py-3.5 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => setActivePreviewPass(p)}
                        className="px-2.5 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px]"
                      >
                        Preview
                      </button>
                      <a
                        href={`/api/passes/${p.id}/download`}
                        download={p.pdf_filename || "pass.pdf"}
                        className="px-2.5 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 font-bold text-[11px] inline-block"
                      >
                        PDF
                      </a>
                      {p.status !== "EMAILED" && (
                        <button
                          type="button"
                          onClick={() => handleEmailAirforce(p)}
                          disabled={emailingId === p.id}
                          className="px-2.5 py-1 rounded bg-amber-500 hover:bg-amber-600 text-white font-bold text-[11px] disabled:opacity-50"
                        >
                          {emailingId === p.id ? "Sending..." : "Send Email"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
