import { AlertTriangle, CheckCircle2, Clock, FileCheck2 } from "lucide-react";
import type { POStatus } from "@/lib/types";

export function StatusBadge({
  status,
  reminderCount = 0,
}: {
  status: POStatus;
  reminderCount?: number;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
      {reminderCount > 0 && status !== "SUBMITTED" && (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap bg-rose-100 text-rose-800 border border-rose-200">
          <AlertTriangle className="w-3.5 h-3.5" />
          {reminderCount > 1 ? `${reminderCount}x Reminder!` : "Reminder!"}
        </span>
      )}

      {status === "PENDING" && (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap bg-amber-100 text-amber-800 border border-amber-200">
          <Clock className="w-3.5 h-3.5" />
          Pending Docs
        </span>
      )}

      {status === "DOCS_STAGED" && (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap bg-blue-100 text-blue-800 border border-blue-200">
          <FileCheck2 className="w-3.5 h-3.5" />
          Docs Ready
        </span>
      )}

      {status === "SUBMITTED" && (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap bg-emerald-100 text-emerald-800 border border-emerald-200">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Submitted
        </span>
      )}

      {status === "ERROR" && (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap bg-rose-100 text-rose-800 border border-rose-200">
          <AlertTriangle className="w-3.5 h-3.5" />
          Error
        </span>
      )}
    </div>
  );
}
