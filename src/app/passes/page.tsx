import { redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Shield } from "lucide-react";
import { getSessionUser } from "@/lib/auth";
import { AirForcePassPanel } from "@/components/AirForcePassPanel";

export const dynamic = "force-dynamic";

export default async function PassesPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }
  if (user.role === "DRIVER") {
    redirect("/driver");
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Bar */}
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white px-2.5 py-1.5 rounded-lg hover:bg-slate-800 transition"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Dashboard
            </Link>
            <div className="h-5 w-px bg-slate-800" />
            <div className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-sky-400" />
              <h1 className="text-base font-bold text-white tracking-tight">
                Air Force BIA Pass Management
              </h1>
            </div>
          </div>
          <div className="text-xs text-slate-400">
            Logged in as <span className="font-semibold text-white">{user.username}</span> ({user.role})
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6">
        <AirForcePassPanel />
      </main>
    </div>
  );
}
