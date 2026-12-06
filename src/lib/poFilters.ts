import { getPoDocChecklist, type PORequestRecord, type PaymentStatus } from "./types";

export interface POFilterParams {
  vehicle?: string;
  source?: "ALL" | "EMAIL" | "MANUAL";
  docs?: "ALL" | "INCOMPLETE" | "MISSING_INVOICE" | "MISSING_TIME_SHEET";
  payment?: "ALL" | PaymentStatus;
  dateFrom?: string;
  dateTo?: string;
  month?: string; // YYYY-MM
}

export function filterPORequests(
  pos: PORequestRecord[],
  filters: POFilterParams
): PORequestRecord[] {
  return pos.filter((p) => {
    if (
      filters.vehicle &&
      filters.vehicle !== "ALL" &&
      p.vehicle_no.trim().toUpperCase() !== filters.vehicle.trim().toUpperCase()
    ) {
      return false;
    }

    if (filters.source === "MANUAL" && p.mail_provider !== "manual") return false;
    if (filters.source === "EMAIL" && p.mail_provider === "manual") return false;

    if (filters.docs && filters.docs !== "ALL") {
      const checklist = getPoDocChecklist(p);
      if (filters.docs === "INCOMPLETE" && checklist.isComplete) return false;
      if (
        filters.docs === "MISSING_INVOICE" &&
        (p.documents || []).some((d) => d.doc_type === "INVOICE")
      ) {
        return false;
      }
      if (
        filters.docs === "MISSING_TIME_SHEET" &&
        (p.documents || []).some((d) => d.doc_type === "TIME_SHEET")
      ) {
        return false;
      }
    }

    if (filters.payment && filters.payment !== "ALL") {
      const payStatus = p.payment_status || "UNBILLED";
      if (payStatus !== filters.payment) return false;
    }

    const poDate = (p.email_received_at || p.created_at).slice(0, 10);
    if (filters.month && filters.month !== "ALL" && !poDate.startsWith(filters.month)) {
      return false;
    }
    if (filters.dateFrom && poDate < filters.dateFrom) return false;
    if (filters.dateTo && poDate > filters.dateTo) return false;

    return true;
  });
}
