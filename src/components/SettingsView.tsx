"use client";

import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  Database,
  Download,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Globe,
  Key,
  Link2,
  Mail,
  Copy,
  MessageSquare,
  Navigation,
  Phone,
  QrCode,
  Radio,
  RefreshCw,
  Save,
  Send,
  Server,
  Smartphone,
  Sparkles,
  Truck,
  Unlink,
  Bell,
  Trash2,
  Plus,
  AlertTriangle,
  MapPin,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { CompanySettings, SubmissionLogRecord } from "@/lib/types";

const OPENROUTER_MODELS = [
  { id: "google/gemini-2.5-flash-lite", label: "Gemini 2.5 Flash Lite (Recommended - Ultra Fast & Low Cost)" },
  { id: "google/gemini-3.5-flash", label: "Gemini 3.5 Flash (Advanced Reasoning)" },
  { id: "google/gemini-2.0-flash-lite-001", label: "Gemini 2.0 Flash Lite (Budget)" },
  { id: "openai/gpt-4o-mini", label: "OpenAI GPT-4o Mini (Reliable JSON)" },
  { id: "meta-llama/llama-3.1-8b-instruct", label: "Llama 3.1 8B Instruct (Budget)" },
];

export function SettingsView({
  gmailQueryStatus,
}: {
  gmailQueryStatus?: { connected?: string; error?: string };
}) {
  const [settings, setSettings] = useState<CompanySettings | null>(null);
  const [integrations, setIntegrations] = useState<Record<string, unknown>>({});
  const [submissionLogs, setSubmissionLogs] = useState<SubmissionLogRecord[]>([]);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [newUserUsername, setNewUserUsername] = useState("");
  const [newUserPin, setNewUserPin] = useState("");
  const [newUserRole, setNewUserRole] = useState("GPS_VIEWER");
  
  useEffect(() => {
    fetch("/api/users").then(r => r.json()).then(d => { if (d.ok) setUsersList(d.users || []) });
  }, []);
  const [testEmailTo, setTestEmailTo] = useState("");
  const [testingEmail, setTestingEmail] = useState(false);
  const [testEmailResult, setTestEmailResult] = useState<{
    ok: boolean;
    text: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [syncingBook, setSyncingBook] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  // Evolution API state
  const [showApiKey, setShowApiKey] = useState(false);
  const [evoSaveMsg, setEvoSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [bottomSaveMsg, setBottomSaveMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [evoStatus, setEvoStatus] = useState<{
    configured: boolean;
    enabled: boolean;
    state: string;
    connected: boolean;
    instanceName?: string;
    ownerPhone?: string | null;
    profileName?: string | null;
    apiUrl?: string;
    error?: string | null;
  } | null>(null);
  const [evoLoading, setEvoLoading] = useState(false);
  const [evoQr, setEvoQr] = useState<string | null>(null);
  const [evoPairingCode, setEvoPairingCode] = useState<string | null>(null);
  const [evoPairingPhone, setEvoPairingPhone] = useState("");
  const [evoPairingMode, setEvoPairingMode] = useState<"qr" | "code">("qr");
  const [evoTestPhone, setEvoTestPhone] = useState("0775220563");
  const [evoTestingMsg, setEvoTestingMsg] = useState(false);
  const [evoTestResult, setEvoTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [copiedGpsWebhook, setCopiedGpsWebhook] = useState(false);
  const [evoWebhookResult, setEvoWebhookResult] = useState<string | null>(null);
  const [testingDiscord, setTestingDiscord] = useState(false);
  const [discordTestResult, setDiscordTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [newTrackerPlate, setNewTrackerPlate] = useState("");
  const [newTrackerId, setNewTrackerId] = useState("");
  const [newTrackerDriver, setNewTrackerDriver] = useState("");
  const [newTrackerSim, setNewTrackerSim] = useState("");

  async function handleTestDiscord() {
    setTestingDiscord(true);
    setDiscordTestResult(null);
    try {
      const res = await fetch("/api/gps/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "test_discord" }),
      });
      const data = await res.json();
      if (res.ok) {
        setDiscordTestResult({ ok: true, message: data.message || "Test alert delivered to Discord!" });
      } else {
        setDiscordTestResult({ ok: false, message: data.error || "Failed to reach Discord." });
      }
    } catch {
      setDiscordTestResult({ ok: false, message: "Network error sending Discord alert." });
    } finally {
      setTestingDiscord(false);
    }
  }

  async function persistSettings(customSettings?: CompanySettings) {
    const toSave = customSettings || settings;
    if (!toSave) return { ok: false, error: "No settings to save" };
    // Prevent browser password manager from persisting "admin" into backup email
    const cleaned = {
      ...toSave,
      weekly_backup_email: toSave.weekly_backup_email === "admin" ? "" : (toSave.weekly_backup_email || ""),
    };
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cleaned),
      });
      const data = await res.json();
      if (res.ok) {
        if (data.settings?.weekly_backup_email === "admin") {
          data.settings.weekly_backup_email = "";
        }
        setSettings(data.settings);
        return { ok: true, settings: data.settings };
      }
      return { ok: false, error: data.error || "Failed to save settings" };
    } catch {
      return { ok: false, error: "Network error saving settings" };
    }
  }

  async function handleSaveEvolutionSettings() {
    if (!settings) return;
    setSaving(true);
    setEvoSaveMsg(null);
    const res = await persistSettings();
    setSaving(false);
    if (res.ok) {
      setEvoSaveMsg({ ok: true, text: "Evolution API settings saved!" });
      fetchEvoStatus();
      setTimeout(() => setEvoSaveMsg(null), 5000);
    } else {
      setEvoSaveMsg({ ok: false, text: res.error || "Failed to save Evolution settings" });
    }
  }

  async function fetchEvoStatus() {
    try {
      const queryParams = new URLSearchParams();
      if (settings?.evolution_api_url) queryParams.set("apiUrl", settings.evolution_api_url);
      if (settings?.evolution_api_key) queryParams.set("apiKey", settings.evolution_api_key);
      if (settings?.evolution_instance_name) queryParams.set("instance", settings.evolution_instance_name);

      const res = await fetch(`/api/whatsapp/evolution?${queryParams.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setEvoStatus(data);
      }
    } catch {
      // ignore
    }
  }

  async function handleConnectEvo(phone?: string) {
    setEvoLoading(true);
    setEvoTestResult(null);
    try {
      // 1. Ensure latest settings are saved before connecting
      await persistSettings();

      const res = await fetch("/api/whatsapp/evolution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: phone ? "pairing-code" : "connect",
          phoneNumber: phone,
          apiUrl: settings?.evolution_api_url,
          apiKey: settings?.evolution_api_key,
          instanceName: settings?.evolution_instance_name,
          evolutionEnabled: settings?.evolution_enabled,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        if (data.connected) {
          setEvoQr(null);
          setEvoPairingCode(null);
          await fetchEvoStatus();
        } else {
          setEvoQr(data.base64 || null);
          setEvoPairingCode(data.pairingCode || null);
        }
      } else {
        alert(data.error || "Failed to initiate WhatsApp connection");
      }
    } catch {
      alert("Network error connecting to Evolution API");
    } finally {
      setEvoLoading(false);
    }
  }

  async function handleDisconnectEvo() {
    if (!confirm("Are you sure you want to disconnect WhatsApp from Evolution API?")) return;
    setEvoLoading(true);
    try {
      await fetch("/api/whatsapp/evolution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "disconnect",
          apiUrl: settings?.evolution_api_url,
          apiKey: settings?.evolution_api_key,
          instanceName: settings?.evolution_instance_name,
        }),
      });
      setEvoQr(null);
      setEvoPairingCode(null);
      await fetchEvoStatus();
    } finally {
      setEvoLoading(false);
    }
  }

  async function handleSetupWebhook() {
    setEvoLoading(true);
    setEvoWebhookResult(null);
    try {
      // Ensure settings saved first
      await persistSettings();

      const res = await fetch("/api/whatsapp/evolution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "setup-webhook",
          apiUrl: settings?.evolution_api_url,
          apiKey: settings?.evolution_api_key,
          instanceName: settings?.evolution_instance_name,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setEvoWebhookResult(`Webhook linked successfully: ${data.webhookUrl}`);
      } else {
        setEvoWebhookResult(`Failed: ${data.error}`);
      }
    } catch {
      setEvoWebhookResult("Failed to set up webhook");
    } finally {
      setEvoLoading(false);
    }
  }

  async function handleSendEvoTest() {
    if (!evoTestPhone.trim()) return;
    setEvoTestingMsg(true);
    setEvoTestResult(null);
    try {
      const res = await fetch("/api/whatsapp/evolution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "test-message",
          phoneNumber: evoTestPhone.trim(),
          apiUrl: settings?.evolution_api_url,
          apiKey: settings?.evolution_api_key,
          instanceName: settings?.evolution_instance_name,
        }),
      });
      const data = await res.json();
      if (data.ok) {
        setEvoTestResult({
          ok: true,
          text: `WhatsApp message delivered successfully! (Message ID: ${data.messageId || "sent"})`,
        });
      } else {
        setEvoTestResult({
          ok: false,
          text: data.error || "Failed to deliver WhatsApp test message",
        });
      }
    } catch {
      setEvoTestResult({
        ok: false,
        text: "Network error sending test message",
      });
    } finally {
      setEvoTestingMsg(false);
    }
  }

  useEffect(() => {
    fetchEvoStatus();
    fetch("/api/settings")
      .then((r) => r.json())
      .then((data) => {
        if (data.settings?.weekly_backup_email === "admin") {
          data.settings.weekly_backup_email = "";
        }
        setSettings(data.settings);
        setIntegrations(data.integrations || {});
        setSubmissionLogs(data.submissionLogs || []);
        const defaultTo =
          (data.integrations?.gmailConnectedEmail as string | null) ||
          (data.integrations?.titanEmail as string | null) ||
          data.settings?.company_email ||
          "";
        if (defaultTo) setTestEmailTo(defaultTo);
      })
      .catch(() => setMessage("Failed to load portal settings."));
  }, []);

  // Poll Evolution API status every 4s while QR is active or connecting
  useEffect(() => {
    if (!evoQr && evoStatus?.state !== "connecting") return;
    const timer = setInterval(() => {
      fetchEvoStatus();
    }, 4000);
    return () => clearInterval(timer);
  }, [evoQr, evoStatus?.state]);

  async function handleSendTestEmail(provider?: "gmail" | "titan") {
    setTestingEmail(true);
    setTestEmailResult(null);
    try {
      const res = await fetch("/api/settings/test-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          toEmail: testEmailTo.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setTestEmailResult({
          ok: false,
          text: data.error || "Test email failed.",
        });
        return;
      }
      setTestEmailResult({
        ok: true,
        text: `Test email sent via ${String(data.provider).toUpperCase()} to ${(data.to || []).join(", ")} (ID: ${data.messageId}).`,
      });
    } catch {
      setTestEmailResult({
        ok: false,
        text: "Network error while sending test email.",
      });
    } finally {
      setTestingEmail(false);
    }
  }

  async function handleSyncBookEntries() {
    setSyncingBook(true);
    setMessage(null);
    try {
      const res = await fetch("/api/book-seed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessage(data.error || "Failed syncing book entries.");
        return;
      }
      setMessage(
        `Synced book #001–#018 — Created POs: ${data.posCreated}, Updated POs: ${data.posUpdated}, Ref Trips synced: ${data.hiresUpserted}. Next Auto Ref: H.F.Z - 019.`
      );
    } catch {
      setMessage("Network error while syncing physical book entries.");
    } finally {
      setSyncingBook(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    setSaving(true);
    setMessage(null);
    setBottomSaveMsg(null);
    const res = await persistSettings();
    setSaving(false);
    if (res.ok) {
      setMessage("Settings and Email Signature saved successfully!");
      setBottomSaveMsg({ ok: true, text: "Settings and Email Signature saved successfully!" });
      setTimeout(() => setBottomSaveMsg(null), 5000);
    } else {
      setMessage(res.error || "Failed to save settings");
      setBottomSaveMsg({ ok: false, text: res.error || "Failed to save settings" });
    }
  }

  if (!settings) {
    return (
      <div className="min-h-screen bg-slate-50 p-8 text-center text-slate-500">
        Loading portal settings...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 pb-16 overflow-x-hidden">
      <header className="bg-slate-900 text-white border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>
            <div className="w-10 h-10 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/images/chithila-logo.png"
                alt="Chithila Transport"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <h1 className="text-lg font-bold">
                Settings, Email Signature &amp; Connections
              </h1>
              <p className="text-xs text-slate-400">
                Gmail OAuth, Titan Mail (chithilatransport.lk), OpenRouter AI, and Dokploy
              </p>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {gmailQueryStatus?.connected && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold">
            Connected Gmail account: {gmailQueryStatus.connected}
          </div>
        )}
        {gmailQueryStatus?.error && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold">
            Gmail OAuth error: {gmailQueryStatus.error}
          </div>
        )}
        {message && (
          <div className="p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-sm font-semibold">
            {message}
          </div>
        )}

        {/* Integration Status Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Gmail OAuth Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Mail className="w-4 h-4 text-rose-600" />
                  Gmail OAuth 2.0
                </h2>
                <span
                  className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                    integrations.gmailConnectedEmail
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {integrations.gmailConnectedEmail ? "Connected" : "Not Connected"}
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-2">
                {integrations.gmailConnectedEmail
                  ? `Authorized: ${String(integrations.gmailConnectedEmail)}`
                  : "Connect chithilatransport01@gmail.com to read @advantis.world PO tables and send Reply-Alls."}
              </p>
            </div>
            <a
              href="/api/auth/gmail"
              className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold text-center"
            >
              {integrations.gmailConnectedEmail ? "Reconnect Gmail Account" : "Connect Gmail Account"}
            </a>
          </div>

          {/* Titan Mail Card */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Globe className="w-4 h-4 text-blue-600" />
                Titan Mail (@chithilatransport.lk)
              </h2>
              <span
                className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                  integrations.titanConfigured
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {integrations.titanConfigured ? "Enabled" : "Env Not Set"}
              </span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Configured via Dokploy environment variables:{" "}
              <code>TITAN_ENABLED=true</code>, <code>TITAN_EMAIL</code>,{" "}
              <code>TITAN_PASSWORD</code> (<code>imap.titan.email:993</code> &amp;{" "}
              <code>smtp.titan.email:465</code>).
            </p>
            {Boolean(integrations.titanEmail) && (
              <div className="text-xs font-semibold text-slate-800">
                Mailbox: {String(integrations.titanEmail)}
              </div>
            )}
          </div>

          {/* Dokploy + Supabase + AI Status */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Server className="w-4 h-4 text-emerald-600" />
              Infrastructure &amp; AI
            </h2>
            <div className="text-xs space-y-1.5 text-slate-600">
              <div className="flex justify-between">
                <span>Database / Storage:</span>
                <strong className="text-slate-900">
                  {integrations.mongoConnected
                    ? "Dokploy MongoDB (Connected)"
                    : integrations.mongoConfigured
                      ? "MongoDB Error (Using Fallback)"
                      : integrations.postgresConfigured
                        ? "Dokploy PostgreSQL"
                        : integrations.supabaseConfigured
                          ? "Supabase Cloud"
                          : "Local Volume"}
                </strong>
              </div>
              {Boolean(integrations.mongoError) && (
                <div className="text-[11px] text-rose-600 font-medium">
                  MongoDB error: {String(integrations.mongoError)}
                </div>
              )}
              <div className="flex justify-between">
                <span>OpenRouter AI Key:</span>
                <strong className="text-slate-900">
                  {integrations.openRouterConfigured ? "Configured" : "Fallback Regex"}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Discord Alerts:</span>
                <strong className="text-slate-900">
                  {integrations.discordConfigured ? "Active" : "Not Set"}
                </strong>
              </div>
              <div className="flex justify-between">
                <span>Demo Mode:</span>
                <strong className="text-slate-900">
                  {integrations.demoMode ? "ON (Safe Test)" : "OFF (Live Send)"}
                </strong>
              </div>
            </div>
          </div>
        </div>

        {/* Form: Email Signature + OpenRouter AI Model */}
        <form onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600" />
              Professional Email Signature
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Company Name
                </label>
                <input
                  type="text"
                  value={settings.company_name}
                  onChange={(e) => setSettings({ ...settings, company_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Accent Color
                </label>
                <input
                  type="color"
                  value={settings.accent_color}
                  onChange={(e) => setSettings({ ...settings, accent_color: e.target.value })}
                  className="w-full h-10 p-1 rounded-xl border border-slate-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Signatory Name
                </label>
                <input
                  type="text"
                  value={settings.signatory_name}
                  onChange={(e) => setSettings({ ...settings, signatory_name: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Title / Role
                </label>
                <input
                  type="text"
                  value={settings.signatory_title}
                  onChange={(e) => setSettings({ ...settings, signatory_title: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Primary Phone / Hotline
                </label>
                <input
                  type="text"
                  value={settings.phone_primary}
                  onChange={(e) => setSettings({ ...settings, phone_primary: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Secondary Phone (Optional)
                </label>
                <input
                  type="text"
                  value={settings.phone_secondary}
                  onChange={(e) => setSettings({ ...settings, phone_secondary: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Reply Email Display
                </label>
                <input
                  type="email"
                  value={settings.company_email}
                  onChange={(e) => setSettings({ ...settings, company_email: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Website URL
                </label>
                <input
                  type="text"
                  value={settings.website_url}
                  onChange={(e) => setSettings({ ...settings, website_url: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Office Address
              </label>
              <input
                type="text"
                value={settings.office_address}
                onChange={(e) => setSettings({ ...settings, office_address: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Company Logo Image URL (Optional, HTTPS)
              </label>
              <input
                type="url"
                placeholder="https://chithilatransport.lk/logo.png"
                value={settings.logo_url}
                onChange={(e) => setSettings({ ...settings, logo_url: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
              <input
                type="checkbox"
                checked={settings.include_doc_list_in_email}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    include_doc_list_in_email: e.target.checked,
                  })
                }
              />
              Auto-list document tags (Gate Pass, BOI Pass, Cusdec) in email body
            </label>

            {/* OpenRouter AI Model Selector */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Bot className="w-4 h-4 text-emerald-600" />
                OpenRouter Low-Cost AI Model
              </h3>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.ai_enabled}
                  onChange={(e) => setSettings({ ...settings, ai_enabled: e.target.checked })}
                />
                Enable OpenRouter AI for WhatsApp PO matching &amp; doc classification
              </label>
              <select
                value={
                  OPENROUTER_MODELS.some((m) => m.id === settings.openrouter_model)
                    ? settings.openrouter_model
                    : "custom"
                }
                onChange={(e) => {
                  if (e.target.value !== "custom") {
                    setSettings({ ...settings, openrouter_model: e.target.value });
                  }
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
              >
                {OPENROUTER_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
                <option value="custom">Custom OpenRouter Model ID</option>
              </select>
              <input
                type="text"
                value={settings.openrouter_model}
                onChange={(e) => setSettings({ ...settings, openrouter_model: e.target.value })}
                placeholder="google/gemini-2.5-flash-lite"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
            </div>

            {/* Evolution API & WhatsApp Device Linking */}
            <div className="pt-4 border-t border-slate-200 space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Smartphone className="w-4 h-4 text-emerald-600" />
                  Evolution API — WhatsApp Device Connection
                </h3>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${
                    evoStatus?.connected
                      ? "bg-emerald-100 text-emerald-800"
                      : evoStatus?.state === "connecting"
                      ? "bg-amber-100 text-amber-800"
                      : "bg-slate-100 text-slate-600"
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      evoStatus?.connected
                        ? "bg-emerald-500 animate-pulse"
                        : evoStatus?.state === "connecting"
                        ? "bg-amber-500 animate-ping"
                        : "bg-slate-400"
                    }`}
                  />
                  {evoStatus?.connected
                    ? `Connected: ${evoStatus.profileName || ""} (${evoStatus.ownerPhone || "Active"})`
                    : evoStatus?.state === "connecting"
                    ? "Connecting to WhatsApp..."
                    : "Disconnected"}
                </span>
              </div>

              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <input
                  type="checkbox"
                  checked={settings.evolution_enabled ?? true}
                  onChange={(e) =>
                    setSettings({ ...settings, evolution_enabled: e.target.checked })
                  }
                />
                Enable Evolution API for WhatsApp alerts, PO matching &amp; auto-replies
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1">
                    <Globe className="w-3.5 h-3.5 text-slate-400" />
                    Evolution API URL
                  </label>
                  <input
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    value={settings.evolution_api_url ?? ""}
                    onChange={(e) =>
                      setSettings({ ...settings, evolution_api_url: e.target.value })
                    }
                    placeholder="https://evo.chithilatransport.lk or http://localhost:8080"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center gap-1">
                    <Server className="w-3.5 h-3.5 text-slate-400" />
                    Instance Name
                  </label>
                  <input
                    type="text"
                    autoComplete="off"
                    spellCheck={false}
                    value={settings.evolution_instance_name ?? "chithila-portal"}
                    onChange={(e) =>
                      setSettings({ ...settings, evolution_instance_name: e.target.value })
                    }
                    placeholder="chithila-portal"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1 flex items-center justify-between">
                  <span className="flex items-center gap-1">
                    <Key className="w-3.5 h-3.5 text-slate-400" />
                    Evolution Global API Key (AUTHENTICATION_API_KEY)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    className="text-[11px] text-blue-600 hover:text-blue-800 flex items-center gap-1 cursor-pointer font-medium"
                  >
                    {showApiKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                    {showApiKey ? "Hide Key" : "Show Key"}
                  </button>
                </label>
                <input
                  type={showApiKey ? "text" : "password"}
                  autoComplete="new-password"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  spellCheck={false}
                  value={settings.evolution_api_key ?? ""}
                  onChange={(e) =>
                    setSettings({ ...settings, evolution_api_key: e.target.value })
                  }
                  placeholder="Paste your Evolution API Key here"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
                />
              </div>

              {/* Direct Save Evolution Settings action bar */}
              <div className="flex items-center justify-between flex-wrap gap-2 pt-1 pb-1">
                <button
                  type="button"
                  onClick={handleSaveEvolutionSettings}
                  disabled={saving}
                  className="px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5 text-emerald-400" />
                  {saving ? "Saving..." : "Save Evolution Settings"}
                </button>
                {evoSaveMsg && (
                  <span
                    className={`text-xs font-semibold px-2.5 py-1 rounded-md ${
                      evoSaveMsg.ok
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-rose-50 text-rose-700 border border-rose-200"
                    }`}
                  >
                    {evoSaveMsg.ok ? "✓ " : "✕ "}
                    {evoSaveMsg.text}
                  </span>
                )}
              </div>

              {/* Interactive WhatsApp Connection / QR Code Box */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <span className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                    <QrCode className="w-4 h-4 text-emerald-600" />
                    Device Connection: {settings.evolution_instance_name || "chithila-portal"}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fetchEvoStatus()}
                      disabled={evoLoading}
                      className="px-2.5 py-1 bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg flex items-center gap-1 shadow-sm cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${evoLoading ? "animate-spin" : ""}`} />
                      Refresh
                    </button>
                    {evoStatus?.connected ? (
                      <button
                        type="button"
                        onClick={handleDisconnectEvo}
                        disabled={evoLoading}
                        className="px-2.5 py-1 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold rounded-lg flex items-center gap-1 shadow-sm cursor-pointer"
                      >
                        <Unlink className="w-3 h-3" />
                        Disconnect
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleConnectEvo()}
                        disabled={evoLoading}
                        className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 shadow-sm cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        {evoLoading ? "Loading..." : "Connect / Scan QR"}
                      </button>
                    )}
                  </div>
                </div>

                {evoStatus?.connected ? (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-center gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    <div className="text-xs text-emerald-900">
                      <p className="font-bold">
                        WhatsApp Active ({evoStatus.profileName || "Connected"} - {evoStatus.ownerPhone || "Linked"})
                      </p>
                      <p className="text-emerald-700 mt-0.5">
                        Your WhatsApp is live. Instant PO alerts and incoming Dad/Driver queries will be processed automatically!
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
                      <button
                        type="button"
                        onClick={() => setEvoPairingMode("qr")}
                        className={`text-xs font-bold px-3 py-1 rounded-lg cursor-pointer ${
                          evoPairingMode === "qr"
                            ? "bg-slate-900 text-white"
                            : "text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        Scan QR Code
                      </button>
                      <button
                        type="button"
                        onClick={() => setEvoPairingMode("code")}
                        className={`text-xs font-bold px-3 py-1 rounded-lg cursor-pointer ${
                          evoPairingMode === "code"
                            ? "bg-slate-900 text-white"
                            : "text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        Pair with Phone Number (8-Digit Code)
                      </button>
                    </div>

                    {evoPairingMode === "qr" && (
                      <div className="text-center space-y-2">
                        {evoQr ? (
                          <div className="bg-white p-3 rounded-xl border border-slate-200 w-fit mx-auto shadow-sm">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={evoQr}
                              alt="Evolution WhatsApp QR Code"
                              className="w-52 h-52 mx-auto"
                            />
                            <p className="text-[11px] font-bold text-slate-700 mt-2">
                              Scan with WhatsApp on your phone
                            </p>
                            <p className="text-[10px] text-slate-500">
                              Settings &gt; Linked Devices &gt; Link a Device
                            </p>
                          </div>
                        ) : (
                          <div className="p-4 bg-white rounded-xl border border-slate-200 text-slate-600 text-xs">
                            <p>Click &ldquo;Connect / Scan QR&rdquo; to generate a live QR code for Evolution API.</p>
                          </div>
                        )}
                      </div>
                    )}

                    {evoPairingMode === "code" && (
                      <div className="space-y-2 bg-white p-3 rounded-xl border border-slate-200">
                        <label className="block text-xs font-semibold text-slate-700">
                          Enter Phone Number to Pair Without Camera
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={evoPairingPhone}
                            onChange={(e) => setEvoPairingPhone(e.target.value)}
                            placeholder="0775220563 or 94775220563"
                            className="flex-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-mono"
                          />
                          <button
                            type="button"
                            onClick={() => handleConnectEvo(evoPairingPhone.trim())}
                            disabled={evoLoading || !evoPairingPhone.trim()}
                            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg cursor-pointer"
                          >
                            Get Code
                          </button>
                        </div>
                        {evoPairingCode && (
                          <div className="p-3 bg-slate-900 text-white rounded-xl text-center mt-2 space-y-1">
                            <p className="text-xs text-slate-400">Enter this code on your phone:</p>
                            <p className="text-xl font-mono font-extrabold tracking-widest text-emerald-400">
                              {evoPairingCode}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              Open WhatsApp &gt; Linked Devices &gt; Link with phone number instead
                            </p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Auto Webhook Setup & Test WhatsApp Message */}
                <div className="pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <button
                      type="button"
                      onClick={handleSetupWebhook}
                      disabled={evoLoading}
                      className="w-full py-2 px-3 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl font-bold text-slate-700 flex items-center justify-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <Globe className="w-3.5 h-3.5 text-blue-600" />
                      Auto-Configure Webhook URL
                    </button>
                    {evoWebhookResult && (
                      <p className="text-[10px] mt-1 text-slate-600 truncate font-mono">
                        {evoWebhookResult}
                      </p>
                    )}
                  </div>
                  <div>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={evoTestPhone}
                        onChange={(e) => setEvoTestPhone(e.target.value)}
                        placeholder="0775220563"
                        className="flex-1 px-2.5 py-1.5 bg-white rounded-xl border border-slate-300 text-xs font-mono"
                      />
                      <button
                        type="button"
                        onClick={handleSendEvoTest}
                        disabled={evoTestingMsg || !evoTestPhone.trim()}
                        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-bold rounded-xl text-xs flex items-center gap-1 cursor-pointer"
                      >
                        <Send className="w-3 h-3" />
                        {evoTestingMsg ? "Sending..." : "Test Msg"}
                      </button>
                    </div>
                    {evoTestResult && (
                      <p
                        className={`text-[10px] mt-1 font-semibold ${
                          evoTestResult.ok ? "text-emerald-700" : "text-rose-600"
                        }`}
                      >
                        {evoTestResult.text}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* WhatsApp PO Alert Numbers */}
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700">
                  WhatsApp PO Alert Numbers (Notified Instantly on New POs)
                </label>
                <input
                  type="text"
                  value={settings.whatsapp_notify_numbers || "0775220563"}
                  onChange={(e) =>
                    setSettings({ ...settings, whatsapp_notify_numbers: e.target.value })
                  }
                  placeholder="0775220563, 94711770186"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
                />
                <p className="text-[11px] text-slate-500">
                  Comma-separated numbers that receive instant WhatsApp messages (with PO number,
                  requested date/time, and dashboard link) whenever a new PO email arrives.
                </p>
              </div>

              {/* AKS GPS Fleet Tracking & Multi-Device Linking Card */}
              <div className="pt-4 border-t border-slate-200 space-y-4 bg-slate-50/70 p-4 rounded-xl border border-slate-200">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 bg-blue-100 text-blue-700 rounded-lg">
                      <Radio className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        🛰️ Hardware GPS &amp; Multi-Vehicle Fleet Watchdog
                        <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                          Dokploy Port 8185 Ready
                        </span>
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Multi-tracker support, GT23/ST-901 binary decoding, Discord failure alerts, and Google Maps API
                      </p>
                    </div>
                  </div>
                  <label className="flex items-center gap-1.5 text-xs font-bold text-blue-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.aks_gps_enabled ?? true}
                      onChange={(e) =>
                        setSettings({ ...settings, aks_gps_enabled: e.target.checked })
                      }
                      className="rounded text-blue-600 focus:ring-blue-500"
                    />
                    Enable Live GPS
                  </label>
                </div>

                {/* Gateway Endpoints & Google Maps API */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Inbound GPS Telemetry Webhook URL
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        readOnly
                        value="https://transport.seranex.lk/api/gps/webhook"
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-[11px] font-mono bg-white text-slate-800"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText("https://transport.seranex.lk/api/gps/webhook");
                          setCopiedGpsWebhook(true);
                          setTimeout(() => setCopiedGpsWebhook(false), 3000);
                        }}
                        className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-white rounded-lg font-bold text-[11px] flex items-center gap-1 whitespace-nowrap cursor-pointer"
                      >
                        {copiedGpsWebhook ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedGpsWebhook ? "Copied" : "Copy"}
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-500 mt-1">
                      Target forwarder endpoint for your AKS GPS portal or GT06/Aika HTTP tracker push.
                    </p>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1 flex items-center justify-between">
                      <span>Google Maps JavaScript &amp; Tiles API Key</span>
                      <span className="text-[10px] text-emerald-700 font-bold flex items-center gap-0.5">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600" /> Active
                      </span>
                    </label>
                    <input
                      type="text"
                      value={settings.google_maps_api_key || "AIzaSyBkdTDIPoj0FFmir_Aw3Vm16ZMbzZ5vwXw"}
                      onChange={(e) =>
                        setSettings({ ...settings, google_maps_api_key: e.target.value })
                      }
                      placeholder="AIzaSyBkdTDIPoj0FFmir_Aw3Vm16ZMbzZ5vwXw"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-mono bg-white"
                    />
                    <p className="text-[10px] text-slate-500 mt-1">
                      Enables crisp Google Satellite, Roadmap, Hybrid layers, and Sri Lanka street geocoding.
                    </p>
                  </div>
                </div>

                {/* Discord Notification System Card */}
                <div className="bg-slate-900 text-white p-3.5 rounded-xl space-y-2.5 border border-slate-800">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <div className="p-1.5 bg-indigo-500/20 text-indigo-400 rounded-lg">
                        <Bell className="w-4 h-4" />
                      </div>
                      <div>
                        <h5 className="text-xs font-bold text-white flex items-center gap-1.5">
                          Discord Fleet Watchdog &amp; Offline Failure Alerts
                        </h5>
                        <p className="text-[10px] text-slate-400">
                          Sends rich alert embeds to your Discord channel whenever any device loses connection, cuts power, or fails
                        </p>
                      </div>
                    </div>
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-indigo-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.discord_notifications_enabled ?? true}
                        onChange={(e) =>
                          setSettings({ ...settings, discord_notifications_enabled: e.target.checked })
                        }
                        className="rounded text-indigo-500 focus:ring-indigo-400"
                      />
                      Active Alerts
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={
                        settings.discord_webhook_url ||
                        "https://discordapp.com/api/webhooks/1469311537788489770/Yi3tCS-4ba2ETJBgbvZ0TKi6Da3MVwTNBrmdvH93HsAI2pLI1TwSv5oWzBuTIusYSM7v"
                      }
                      onChange={(e) =>
                        setSettings({ ...settings, discord_webhook_url: e.target.value })
                      }
                      placeholder="https://discord.com/api/webhooks/..."
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-700 bg-slate-800 text-xs font-mono text-slate-100 placeholder-slate-500"
                    />
                    <button
                      type="button"
                      disabled={testingDiscord}
                      onClick={handleTestDiscord}
                      className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {testingDiscord ? (
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Send className="w-3.5 h-3.5" />
                      )}
                      {testingDiscord ? "Testing..." : "Test Discord"}
                    </button>
                  </div>

                  {discordTestResult && (
                    <div
                      className={`text-[11px] p-2 rounded-lg flex items-center gap-1.5 font-medium ${
                        discordTestResult.ok
                          ? "bg-emerald-900/60 text-emerald-200 border border-emerald-700"
                          : "bg-rose-900/60 text-rose-200 border border-rose-700"
                      }`}
                    >
                      {discordTestResult.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                      )}
                      <span>{discordTestResult.message}</span>
                    </div>
                  )}
                </div>

                {/* Multi-Device Hardware Directory */}
                <div className="bg-white p-3 rounded-xl border border-slate-200 space-y-2.5">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <h5 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                        <Truck className="w-4 h-4 text-blue-600" />
                        Multi-Device Hardware &amp; Vehicle Mappings
                      </h5>
                      <p className="text-[11px] text-slate-500">
                        Map each physical GPS tracker ID (from SMS/web portal) to its specific truck plate &amp; driver
                      </p>
                    </div>
                  </div>

                  {/* Device List Table */}
                  <div className="border border-slate-200 rounded-lg overflow-hidden text-xs">
                    <div className="grid grid-cols-12 bg-slate-100 px-3 py-1.5 font-bold text-slate-700 text-[11px]">
                      <div className="col-span-3">Vehicle Plate</div>
                      <div className="col-span-3">Device ID / IMEI</div>
                      <div className="col-span-3">Assigned Driver</div>
                      <div className="col-span-2">SIM Number</div>
                      <div className="col-span-1 text-right">Action</div>
                    </div>

                    {(() => {
                      let list: Array<{ vehicle_no: string; device_id: string; driver_name?: string; sim_number?: string }> = [];
                      try {
                        const parsed = JSON.parse(settings.aks_gps_device_mappings || "[]");
                        if (Array.isArray(parsed) && parsed.length > 0) list = parsed;
                      } catch {}
                      if (list.length === 0) {
                        list = [
                          { vehicle_no: "AK-89078", device_id: "9210089849", driver_name: "Chithila Fleet", sim_number: "076 038 8931" },
                          { vehicle_no: "AK-89078", device_id: "9210089078", driver_name: "Chithila Fleet", sim_number: "078 187 4171" },
                          { vehicle_no: "DAC-1694", device_id: "AKS-868000000001234", driver_name: "Kasun", sim_number: "077 123 4567" },
                          { vehicle_no: "41-4239", device_id: "AKS-868000000002468", driver_name: "Nimal", sim_number: "071 987 6543" },
                        ];
                      }

                      return (
                        <div className="divide-y divide-slate-100">
                          {list.map((item, idx) => (
                            <div key={idx} className="grid grid-cols-12 px-3 py-2 items-center hover:bg-slate-50">
                              <div className="col-span-3 font-bold text-slate-800 flex items-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                                {item.vehicle_no}
                              </div>
                              <div className="col-span-3 font-mono text-[11px] text-blue-700 font-semibold">
                                {item.device_id}
                              </div>
                              <div className="col-span-3 text-slate-600">
                                {item.driver_name || "Unassigned"}
                              </div>
                              <div className="col-span-2 font-mono text-[11px] text-slate-500">
                                {item.sim_number || "—"}
                              </div>
                              <div className="col-span-1 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const next = list.filter((_, i) => i !== idx);
                                    setSettings({
                                      ...settings,
                                      aks_gps_device_mappings: JSON.stringify(next),
                                    });
                                  }}
                                  className="text-slate-400 hover:text-rose-600 p-1 rounded cursor-pointer"
                                  title="Remove Tracker"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Add New Device Inline Row */}
                  <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200/80 space-y-2">
                    <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1">
                      <Plus className="w-3.5 h-3.5 text-blue-600" />
                      Add Another GPS Tracker / Truck
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        placeholder="Vehicle Plate (e.g. DAF-5521)"
                        value={newTrackerPlate}
                        onChange={(e) => setNewTrackerPlate(e.target.value)}
                        className="px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white uppercase font-bold"
                      />
                      <input
                        type="text"
                        placeholder="Device ID / IMEI (e.g. 9210089999)"
                        value={newTrackerId}
                        onChange={(e) => setNewTrackerId(e.target.value)}
                        className="px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white font-mono"
                      />
                      <input
                        type="text"
                        placeholder="Driver Name (e.g. Sunil)"
                        value={newTrackerDriver}
                        onChange={(e) => setNewTrackerDriver(e.target.value)}
                        className="px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          placeholder="SIM (07X...)"
                          value={newTrackerSim}
                          onChange={(e) => setNewTrackerSim(e.target.value)}
                          className="flex-1 px-2.5 py-1.5 rounded border border-slate-300 text-xs bg-white font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!newTrackerPlate.trim() || !newTrackerId.trim()) return;
                            let currentList: any[] = [];
                            try {
                              const parsed = JSON.parse(settings.aks_gps_device_mappings || "[]");
                              if (Array.isArray(parsed) && parsed.length > 0) currentList = parsed;
                            } catch {}
                            if (currentList.length === 0) {
                              currentList = [
                                { vehicle_no: "AK-89078", device_id: "9210089849", driver_name: "Chithila Fleet", sim_number: "076 038 8931" },
                                { vehicle_no: "AK-89078", device_id: "9210089078", driver_name: "Chithila Fleet", sim_number: "078 187 4171" },
                              ];
                            }
                            const updated = [
                              ...currentList,
                              {
                                vehicle_no: newTrackerPlate.trim().toUpperCase(),
                                device_id: newTrackerId.trim(),
                                driver_name: newTrackerDriver.trim() || "Fleet Driver",
                                sim_number: newTrackerSim.trim() || "",
                              },
                            ];
                            setSettings({
                              ...settings,
                              aks_gps_device_mappings: JSON.stringify(updated),
                            });
                            setNewTrackerPlate("");
                            setNewTrackerId("");
                            setNewTrackerDriver("");
                            setNewTrackerSim("");
                          }}
                          className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold text-xs cursor-pointer whitespace-nowrap"
                        >
                          + Add
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-200/80 flex items-center justify-between flex-wrap gap-2 text-xs">
                  <label className="flex items-center gap-1.5 text-slate-700 cursor-pointer text-[11px]">
                    <input
                      type="checkbox"
                      checked={settings.gps_simulation_enabled ?? false}
                      onChange={(e) =>
                        setSettings({ ...settings, gps_simulation_enabled: e.target.checked })
                      }
                      className="rounded text-blue-600 focus:ring-blue-500"
                    />
                    Transit Route Simulation (shows animated movement between FTZ, Port &amp; Seeduwa when idle)
                  </label>
                  <span className="text-[10px] text-emerald-700 font-semibold flex items-center gap-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                    Muthuwadiya Seeduwa HQ Zone Mapped
                  </span>
                </div>
              </div>

              {/* Automatic Weekly Email Backup Settings */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={settings.weekly_backup_enabled ?? true}
                    onChange={(e) =>
                      setSettings({ ...settings, weekly_backup_enabled: e.target.checked })
                    }
                  />
                  Automatic Weekly Email Backup (Excel Ref Book CSV + Full Database JSON)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Backup Delivery Email Address
                    </label>
                    <input
                      type="text"
                      autoComplete="off"
                      data-lpignore="true"
                      data-1p-ignore="true"
                      spellCheck={false}
                      value={settings.weekly_backup_email === "admin" ? "" : (settings.weekly_backup_email ?? "")}
                      onChange={(e) =>
                        setSettings({ ...settings, weekly_backup_email: e.target.value })
                      }
                      placeholder="chithilatransport@gmail.com"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
                    />
                  </div>
                  <div className="flex items-center text-[11px] text-slate-500 pt-3 sm:pt-0">
                    Emails your Ref Book CSV and complete system snapshot every Sunday night at 23:00 so your data is always safe.
                  </div>
                </div>
              </div>
            </div>

            {/* Invoice Generator Settings */}
            <div className="pt-4 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Invoice Cheque Payee Name
                </label>
                <input
                  type="text"
                  value={settings.invoice_cheque_payee || "V.H.L. Gunasekara"}
                  onChange={(e) =>
                    setSettings({ ...settings, invoice_cheque_payee: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Next Transport Ref. NO Sequence
                </label>
                <input
                  type="number"
                  min={1}
                  value={settings.next_transport_ref_seq ?? 19}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      next_transport_ref_seq: Number(e.target.value) || 1,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
                <p className="text-[10px] text-slate-500 mt-1">
                  Next auto ref: H.F.Z -{" "}
                  {String(settings.next_transport_ref_seq ?? 19).padStart(3, "0")}
                </p>
              </div>
            </div>

            {bottomSaveMsg && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold ${
                  bottomSaveMsg.ok
                    ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    : "bg-rose-50 text-rose-800 border border-rose-200"
                }`}
              >
                {bottomSaveMsg.ok ? "✓ " : "✕ "}
                {bottomSaveMsg.text}
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full py-3 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? "Saving..." : "Save Settings & Signature"}
            </button>
          </div>

          {/* Live Signature Preview */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4 h-fit">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Live Signature Preview (Hayleys Inbox)
              </h2>
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            </div>

            <div className="p-5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 space-y-3">
              <p>Dear Team,</p>
              <p>
                Please find attached the supporting documents for{" "}
                <strong>PO 6530010932</strong> (Vehicle No: <strong>41-4239</strong>, Ref
                No: <strong>FZ-CUL-26/12-0000418</strong>).
              </p>
              {settings.include_doc_list_in_email && (
                <p className="text-xs text-slate-600">
                  <strong>Included Documents:</strong> Gate Pass • BOI Pass • Cusdec
                </p>
              )}
              <p>Best Regards,</p>

              <div className="rounded-xl border border-slate-300 bg-white overflow-hidden shadow-sm">
                <div className="grid grid-cols-1 sm:grid-cols-[200px_1fr]">
                  {/* Left Brand Panel */}
                  <div
                    className="p-4 flex flex-col items-center justify-center text-center bg-slate-50"
                    style={{ borderRight: `4px solid ${settings.accent_color}` }}
                  >
                    {settings.logo_url && (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={settings.logo_url}
                        alt={settings.company_name}
                        className="w-36 h-auto object-contain mb-2"
                      />
                    )}
                    <div className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Transport Services
                    </div>
                  </div>

                  {/* Right Contact Details Panel */}
                  <div className="p-4 space-y-2">
                    <div>
                      <div className="text-lg font-extrabold text-slate-900 leading-tight">
                        {settings.signatory_name.split(" ")[0]}{" "}
                        <span style={{ color: settings.accent_color }}>
                          {settings.signatory_name.split(" ").slice(1).join(" ")}
                        </span>
                      </div>
                      <div className="text-xs font-semibold text-slate-600">
                        {settings.signatory_title} &bull; {settings.company_name}
                      </div>
                    </div>
                    <div className="h-0.5 bg-slate-200" />
                    <div className="text-[11px] text-slate-700 space-y-1">
                      {settings.phone_primary && (
                        <div>
                          <strong style={{ color: settings.accent_color }}>TEL:</strong>{" "}
                          {settings.phone_primary}
                        </div>
                      )}
                      {settings.phone_secondary && (
                        <div>
                          <strong style={{ color: settings.accent_color }}>ALT:</strong>{" "}
                          {settings.phone_secondary}
                        </div>
                      )}
                      {settings.website_url && (
                        <div>
                          <strong style={{ color: settings.accent_color }}>WEB:</strong>{" "}
                          <span className="font-semibold text-slate-900">
                            {settings.website_url.replace(/^https?:\/\//, "")}
                          </span>
                        </div>
                      )}
                      {settings.company_email && (
                        <div>
                          <strong style={{ color: settings.accent_color }}>MAIL:</strong>{" "}
                          {settings.company_email}
                        </div>
                      )}
                      {settings.office_address && (
                        <div>
                          <strong style={{ color: settings.accent_color }}>ADDR:</strong>{" "}
                          {settings.office_address}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-2 p-2.5 rounded-lg bg-white border border-slate-200 text-[11px] text-slate-500">
                Dispatched automatically by <strong>{settings.company_name}</strong> PO &amp;
                Document Portal ({settings.website_url || "https://chithilatransport.lk"}).
              </div>
            </div>
          </div>
        </form>

        {/* Data Safety & One-Click Backup */}
        <div className="bg-white rounded-2xl border border-emerald-200 p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Database className="w-4 h-4 text-emerald-600" />
              Ref Book Ledger &amp; Offline Backup
            </h2>
            <p className="text-xs text-slate-600 max-w-2xl">
              Download your complete <strong>Ref Book</strong> in Excel (all Ref numbers, dates, lorry numbers,
              PO numbers, LKR amounts, and Paid / Unpaid status) or save a full JSON backup copy anytime.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <a
              href="/api/backup?format=csv"
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Download Ref Book (Excel CSV)
            </a>
            <a
              href="/api/backup?format=json"
              className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"
            >
              <Download className="w-4 h-4" />
              Download Full Backup (JSON)
            </a>
            <button
              type="button"
              disabled={syncingBook}
              onClick={handleSyncBookEntries}
              className="px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-bold cursor-pointer"
            >
              {syncingBook ? "Syncing Book..." : "Sync Book #001–#018"}
            </button>
          </div>
        </div>

        {/* Live Email Test & Recent Dispatch Logs */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Send className="w-4 h-4 text-blue-600" />
              Test Live Email Sending
            </h2>
            <p className="text-xs text-slate-500">
              Send a live test email (including your Chithila Transport signature &amp; logo) to
              verify that Gmail OAuth or Titan SMTP works from this server.
            </p>
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-600">
                Send Test To Email Address
              </label>
              <input
                type="email"
                value={testEmailTo}
                onChange={(e) => setTestEmailTo(e.target.value)}
                placeholder="chithilatransport01@gmail.com"
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={testingEmail || !integrations.gmailConnectedEmail}
                onClick={() => handleSendTestEmail("gmail")}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Mail className="w-3.5 h-3.5" />
                {testingEmail ? "Sending..." : "Test via Gmail"}
              </button>
              <button
                type="button"
                disabled={testingEmail || !integrations.titanConfigured}
                onClick={() => handleSendTestEmail("titan")}
                className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                {testingEmail ? "Sending..." : "Test via Titan"}
              </button>
            </div>
            {testEmailResult && (
              <div
                className={`p-3 rounded-xl text-xs font-medium border ${
                  testEmailResult.ok
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-rose-50 border-rose-200 text-rose-800"
                }`}
              >
                {testEmailResult.text}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              Recent Hayleys Email Send Logs ({submissionLogs.length})
            </h2>
            {submissionLogs.length === 0 ? (
              <p className="text-xs text-slate-500">
                No Reply-All or manual ZIP dispatches recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto max-h-72 overflow-y-auto divide-y divide-slate-100 text-xs">
                {submissionLogs.map((log) => (
                  <div key={log.id} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="font-bold text-slate-900">
                        PO {log.po_number} •{" "}
                        <span className="uppercase text-slate-500">{log.mail_provider}</span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          log.status === "FAILED"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        {log.status}
                      </span>
                    </div>
                    <div className="text-slate-600 break-all">
                      <strong>To:</strong> {(log.to_recipients || []).join(", ") || "—"}
                      {(log.cc_recipients || []).length > 0 && (
                        <> • <strong>Cc:</strong> {log.cc_recipients.join(", ")}</>
                      )}
                    </div>
                    <div className="text-slate-500">
                      {log.zip_filename} ({log.file_count} files) •{" "}
                      {new Date(log.created_at).toLocaleString()}
                    </div>
                    {log.error_message && (
                      <div className="text-rose-700 font-semibold">{log.error_message}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
