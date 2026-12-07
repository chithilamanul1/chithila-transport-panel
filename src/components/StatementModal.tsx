"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Download, ExternalLink, FileArchive, FileText, Mail, RefreshCw, X } from "lucide-react";

interface StatementModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function StatementModal({ isOpen, onClose }: StatementModalProps) {
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [activeTab, setActiveTab] = useState<"STATEMENT" | "EMAIL" | "ACCOUNTANT_PACK">("STATEMENT");
  const [loadingEmail, setLoadingEmail] = useState(false);
  const [copied, setCopied] = useState(false);
  const [emailData, setEmailData] = useState<{
    to: string;
    subject: string;
    body: string;
    overdueCount: number;
    totalOverdueAmount: number;
  } | null>(null);

  useEffect(() => {
    if (isOpen && activeTab === "EMAIL" && !emailData) {
      fetchFollowUpEmail();
    }
  }, [isOpen, activeTab, emailData]);

  if (!isOpen) return null;

  async function fetchFollowUpEmail() {
    setLoadingEmail(true);
    try {
      const res = await fetch("/api/statement/followup-email");
      if (res.ok) {
        const data = await res.json();
        setEmailData(data.email);
      }
    } catch (err) {
      console.error("Failed to load follow-up email:", err);
    } finally {
      setLoadingEmail(false);
    }
  }

  function handleCopyEmail() {
    if (!emailData) return;
    navigator.clipboard.writeText(`Subject: ${emailData.subject}\n\n${emailData.body}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="p-4 px-6 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
              📑
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Billing Statements & Accountant Tools
              </h2>
              <p className="text-xs text-slate-500">
                One-click Unpaid Statement PDF, 30+ Day Follow-up Email, and Monthly Accountant Pack.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl hover:bg-slate-200 text-slate-500 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="px-6 py-2.5 bg-white border-b border-slate-100 flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("STATEMENT")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === "STATEMENT"
                ? "bg-blue-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Statement PDF</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("EMAIL");
              if (!emailData) fetchFollowUpEmail();
            }}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === "EMAIL"
                ? "bg-blue-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            <span>Follow-Up Email</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("ACCOUNTANT_PACK")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              activeTab === "ACCOUNTANT_PACK"
                ? "bg-blue-600 text-white"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            <FileArchive className="w-3.5 h-3.5" />
            <span>Accountant Pack (ZIP)</span>
          </button>
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {activeTab === "STATEMENT" && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-slate-700 text-xs leading-relaxed">
                <span className="font-bold text-blue-900 block mb-1">
                  📄 Official Statement of Account PDF
                </span>
                Generates a clean, professional Statement PDF listing all unpaid and outstanding
                trips/POs, including Age (Days Overdue), Billed Amount, Received Amount, and Outstanding Balance Due with your bank remittance details.
              </div>

              <div className="flex items-center gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Filter Month</label>
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                  />
                </div>

                <div className="pt-5 flex items-center gap-2">
                  <a
                    href={`/api/statement?month=${selectedMonth}`}
                    download
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-2 shadow-sm transition"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download {selectedMonth} Statement</span>
                  </a>

                  <a
                    href="/api/statement"
                    download
                    className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-2 shadow-sm transition"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download All Unpaid</span>
                  </a>
                </div>
              </div>
            </div>
          )}

          {activeTab === "EMAIL" && (
            <div className="space-y-4">
              {loadingEmail ? (
                <div className="py-12 flex flex-col items-center justify-center text-slate-400 gap-2">
                  <RefreshCw className="w-6 h-6 animate-spin text-blue-500" />
                  <span className="text-xs">Scanning for 30+ day overdue invoices...</span>
                </div>
              ) : emailData ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-bold text-slate-800">
                        {emailData.overdueCount} Overdue Item{emailData.overdueCount === 1 ? "" : "s"} &gt; 30 Days
                      </span>
                      <span className="text-xs text-rose-600 font-bold ml-2">
                        (Total: RS {emailData.totalOverdueAmount.toLocaleString("en-US")})
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCopyEmail}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition"
                      >
                        {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copied ? "Copied!" : "Copy Email"}</span>
                      </button>

                      <a
                        href={`mailto:${emailData.to}?subject=${encodeURIComponent(emailData.subject)}&body=${encodeURIComponent(emailData.body)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open in Email App</span>
                      </a>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase">To:</label>
                      <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono font-medium">
                        {emailData.to}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase">Subject:</label>
                      <div className="p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs font-medium">
                        {emailData.subject}
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-500 uppercase">Body:</label>
                      <pre className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-800 whitespace-pre-wrap font-sans max-h-60 overflow-y-auto leading-relaxed">
                        {emailData.body}
                      </pre>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="p-8 text-center text-slate-400 italic">
                  No items overdue past 30 days!
                </div>
              )}
            </div>
          )}

          {activeTab === "ACCOUNTANT_PACK" && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-slate-700 text-xs leading-relaxed">
                <span className="font-bold text-amber-900 block mb-1">
                  📦 Monthly Accountant Pack (All-in-One ZIP)
                </span>
                Bundles everything your accountant or tax auditor needs for any given month:
                <ul className="list-disc list-inside mt-1.5 space-y-0.5 text-slate-600">
                  <li>Ref Book Ledger Excel CSV</li>
                  <li>PO Billing Report Excel CSV</li>
                  <li>Statement of Account PDF</li>
                  <li>All generated Invoice PDFs for that month</li>
                </ul>
              </div>

              <div className="flex items-end gap-3 pt-2">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">Select Month</label>
                  <input
                    type="month"
                    value={selectedMonth}
                    onChange={(e) => setSelectedMonth(e.target.value)}
                    className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold"
                  />
                </div>

                <a
                  href={`/api/accountant-pack?month=${selectedMonth}`}
                  download
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold flex items-center gap-2 shadow-sm transition"
                >
                  <Download className="w-4 h-4" />
                  <span>Download {selectedMonth} Accountant Pack (ZIP)</span>
                </a>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-3 px-6 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-semibold transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
