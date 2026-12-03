"use client";

import { KeyRound, ShieldCheck, Truck, User } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { InstallAppButton } from "./InstallAppButton";

export function LoginForm({ demoMode }: { demoMode: boolean }) {
  const router = useRouter();
  const [mode, setMode] = useState<"DRIVER" | "ADMIN">("DRIVER");
  const [username, setUsername] = useState("");
  const [pin, setPin] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, pin }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Login failed");
        return;
      }

      if (data.user?.role === "DRIVER") {
        router.push("/driver");
      } else {
        router.push("/dashboard");
      }
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center px-4 py-10">
      <div className="max-w-md w-full mx-auto">
        {/* Brand */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-white p-2 shadow-lg shadow-slate-950/40 mb-3 overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/chithila-logo.png"
              alt="Chithila Transport Logo"
              className="w-full h-full object-contain"
            />
          </div>
          <h1 className="text-2xl font-bold text-white tracking-tight">
            Chithila Transport PO Portal
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Hayleys Free Zone (Advantis) Dispatch &amp; Driver Docs
          </p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
          <div className="grid grid-cols-2 bg-slate-100 p-1.5 m-4 rounded-xl">
            <button
              type="button"
              onClick={() => {
                setMode("DRIVER");
                setUsername("");
                setPin("");
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition ${
                mode === "DRIVER"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Truck className="w-4 h-4" />
              Driver Scan
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("ADMIN");
                setUsername("admin");
                setPin("");
                setError(null);
              }}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-semibold transition ${
                mode === "ADMIN"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              Office / Admin
            </button>
          </div>

          <form onSubmit={handleSubmit} className="px-6 pb-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                {mode === "DRIVER" ? "Driver Username" : "Admin Username"}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  autoCapitalize="none"
                  autoComplete="username"
                  placeholder={mode === "DRIVER" ? "Enter driver username" : "admin"}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 text-slate-900 font-medium focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 mb-1.5">
                PIN / Passcode
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  inputMode="numeric"
                  required
                  autoComplete="current-password"
                  placeholder="Enter your PIN"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-slate-300 text-slate-900 font-medium tracking-widest focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                />
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-semibold text-base transition cursor-pointer"
            >
              {loading
                ? "Signing in..."
                : mode === "DRIVER"
                  ? "Open Driver Scanner"
                  : "Open Admin Dashboard"}
            </button>

            {demoMode && (
              <div className="pt-2 border-t border-slate-100 text-xs text-slate-500 text-center leading-relaxed">
                {mode === "ADMIN" ? (
                  <span>
                    Demo admin: <code className="bg-slate-100 px-1.5 py-0.5 rounded font-semibold">admin</code> / PIN{" "}
                    <code className="bg-slate-100 px-1.5 py-0.5 rounded font-semibold">2580</code>
                  </span>
                ) : (
                  <span>
                    Driver accounts are created by Admin.
                  </span>
                )}
              </div>
            )}
          </form>
        </div>

        <div className="mt-5 flex flex-col items-center gap-3">
          <InstallAppButton />
          <p className="text-center text-xs text-slate-500">
            chithilatransport.lk &bull; Secure Logistics Operations
          </p>
        </div>
      </div>
    </div>
  );
}
