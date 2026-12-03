"use client";

import { KeyRound, Plus, Power, Trash2, Truck, UserPlus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import type { PublicPortalUser } from "@/lib/types";

export function DriversPanel() {
  const [drivers, setDrivers] = useState<PublicPortalUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // New driver form
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [assignedVehicle, setAssignedVehicle] = useState("");
  const [pin, setPin] = useState("");
  const [creating, setCreating] = useState(false);

  // Reset PIN modal state
  const [resetTarget, setResetTarget] = useState<PublicPortalUser | null>(null);
  const [newPin, setNewPin] = useState("");

  const fetchDrivers = useCallback(async () => {
    try {
      const res = await fetch("/api/drivers");
      const data = await res.json();
      setDrivers(data.drivers || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/drivers")
      .then((res) => res.json())
      .then((data) => {
        if (active) setDrivers(data.drivers || []);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function handleCreateDriver(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setCreating(true);

    try {
      const res = await fetch("/api/drivers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username,
          full_name: fullName,
          phone,
          assigned_vehicle: assignedVehicle,
          pin,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not create driver account");
        return;
      }

      setSuccess(`Created driver account "${data.driver.username}" (PIN: ${pin}).`);
      setUsername("");
      setFullName("");
      setPhone("");
      setAssignedVehicle("");
      setPin("");
      await fetchDrivers();
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleActive(driver: PublicPortalUser) {
    await fetch(`/api/drivers/${driver.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_active: !driver.is_active }),
    });
    await fetchDrivers();
  }

  async function handleResetPin(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTarget || newPin.length < 4) return;
    await fetch(`/api/drivers/${resetTarget.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin: newPin }),
    });
    setSuccess(`PIN updated for ${resetTarget.full_name}.`);
    setResetTarget(null);
    setNewPin("");
  }

  async function handleDelete(driver: PublicPortalUser) {
    if (!confirm(`Delete driver account "${driver.full_name}" (${driver.username})?`)) return;
    await fetch(`/api/drivers/${driver.id}`, { method: "DELETE" });
    await fetchDrivers();
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Create Driver Account Form */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm h-fit">
        <div className="flex items-center gap-2.5 mb-4">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
            <UserPlus className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Create Driver Account</h2>
            <p className="text-xs text-slate-500">
              Drivers log in at <code className="text-slate-700">/login</code> with Username + PIN
            </p>
          </div>
        </div>

        <form onSubmit={handleCreateDriver} className="space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name</label>
            <input
              type="text"
              required
              placeholder="e.g. Kamal Perera"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Username</label>
              <input
                type="text"
                required
                placeholder="e.g. kamal"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">PIN (4+ digits)</label>
              <input
                type="text"
                inputMode="numeric"
                required
                minLength={4}
                placeholder="e.g. 4455"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Phone / WhatsApp
              </label>
              <input
                type="text"
                placeholder="0771234567"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Assigned Lorry No
              </label>
              <input
                type="text"
                placeholder="e.g. DAC-1694"
                value={assignedVehicle}
                onChange={(e) => setAssignedVehicle(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm uppercase focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
          {success && (
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-700">
              {success}
            </div>
          )}

          <button
            type="submit"
            disabled={creating}
            className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            {creating ? "Creating..." : "Create Driver Account"}
          </button>
        </form>
      </div>

      {/* Driver Accounts List */}
      <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Registered Drivers ({drivers.length})
            </h2>
            <p className="text-xs text-slate-500">
              Each driver has separate credentials and sees their assigned lorry first
            </p>
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-sm text-slate-500">Loading driver accounts...</div>
        ) : drivers.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl">
            No driver accounts yet. Create one on the left or click &ldquo;Load Demo Data&rdquo;.
          </div>
        ) : (
          <div className="space-y-3">
            {drivers.map((drv) => (
              <div
                key={drv.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border border-slate-200 bg-slate-50/70"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-slate-900">{drv.full_name}</span>
                    <code className="text-xs bg-white px-2 py-0.5 rounded border border-slate-200 text-slate-700">
                      @{drv.username}
                    </code>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        drv.is_active
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-slate-200 text-slate-600"
                      }`}
                    >
                      {drv.is_active ? "Active" : "Disabled"}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 flex items-center gap-3 flex-wrap">
                    {drv.assigned_vehicle && (
                      <span className="inline-flex items-center gap-1 font-semibold text-blue-700">
                        <Truck className="w-3.5 h-3.5" />
                        {drv.assigned_vehicle}
                      </span>
                    )}
                    {drv.phone && <span>Phone: {drv.phone}</span>}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setResetTarget(drv);
                      setNewPin("");
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" />
                    Reset PIN
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleActive(drv)}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
                  >
                    <Power className="w-3.5 h-3.5" />
                    {drv.is_active ? "Disable" : "Enable"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(drv)}
                    className="p-1.5 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-rose-600 cursor-pointer"
                    title="Delete driver"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Reset PIN Dialog */}
      {resetTarget && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4">
          <form
            onSubmit={handleResetPin}
            className="bg-white rounded-2xl max-w-sm w-full p-5 shadow-2xl space-y-4"
          >
            <h3 className="text-base font-bold text-slate-900">
              Reset PIN for {resetTarget.full_name}
            </h3>
            <input
              type="text"
              inputMode="numeric"
              minLength={4}
              required
              placeholder="Enter new 4-6 digit PIN"
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold"
              >
                Save New PIN
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
