import type { CompanySettings, InvoicePayload, PORequestRecord, TripHireRecord } from "./types";

export function formatInvoiceDateDdMmYy(isoOrDate?: string | null): string {
  const d = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, "0");
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const yy = String(now.getFullYear()).slice(-2);
    return `${dd}/${mm}/${yy}`;
  }
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yy = String(d.getFullYear()).slice(-2);
  return `${dd}/${mm}/${yy}`;
}

export function calculateInvoiceTotalBalance(data: Partial<InvoicePayload>): number {
  const add =
    Number(data.transport_charge || 0) +
    Number(data.stuffing_charges || 0) +
    Number(data.express_way_charges || 0) +
    Number(data.boi_charges || 0) +
    Number(data.cargo_charges || 0) +
    Number(data.other_charge_amount || 0);
  const sub = Number(data.deduction || 0);
  return Math.max(0, Math.round((add - sub) * 100) / 100);
}

export function buildDefaultInvoicePayload(params: {
  po?: PORequestRecord | null;
  hire?: TripHireRecord | null;
  settings?: CompanySettings | null;
  suggestedRefNo?: string;
}): InvoicePayload {
  const { po, hire, settings, suggestedRefNo } = params;
  const saved = po?.invoice_data;

  const baseDate = formatInvoiceDateDdMmYy(
    hire?.trip_date || po?.email_received_at || new Date().toISOString()
  );

  return {
    bill_to: saved?.bill_to || "ADVANTIS FREE ZONE\nIPZ\nKATUNAYAKE",
    invoice_date: saved?.invoice_date || baseDate,
    invoice_no: saved?.invoice_no || po?.invoice_number || "",
    transport_ref_no:
      saved?.transport_ref_no ||
      hire?.transport_ref_no ||
      po?.transport_ref_no ||
      suggestedRefNo ||
      "",
    po_numbers: saved?.po_numbers || po?.po_number || "",
    shipper: saved?.shipper || hire?.shipper || "H.F.Z.",
    transport_from: saved?.transport_from || hire?.transport_from || "",
    transport_to: saved?.transport_to || hire?.transport_to || "",
    vehicle_no: saved?.vehicle_no || hire?.vehicle_no || po?.vehicle_no || "",
    container_no: saved?.container_no || hire?.container_no || po?.container_no || "",
    cusdec_no: saved?.cusdec_no || hire?.cusdec_no || po?.cusdec_no || "",
    start_date: saved?.start_date || hire?.start_date || baseDate,
    start_time: saved?.start_time || hire?.start_time || "",
    end_date: saved?.end_date || hire?.end_date || baseDate,
    end_time: saved?.end_time || hire?.end_time || "",
    total_km: saved?.total_km || hire?.total_km || "",
    transport_charge:
      saved?.transport_charge ?? hire?.transport_charge ?? po?.invoice_amount ?? null,
    stuffing_charges: saved?.stuffing_charges ?? hire?.stuffing_charges ?? null,
    express_way_charges: saved?.express_way_charges ?? hire?.express_way_charges ?? null,
    boi_charges: saved?.boi_charges ?? hire?.boi_charges ?? null,
    cargo_charges: saved?.cargo_charges ?? hire?.cargo_charges ?? null,
    other_charge_label: saved?.other_charge_label ?? hire?.other_charge_label ?? "",
    other_charge_amount: saved?.other_charge_amount ?? hire?.other_charge_amount ?? null,
    deduction: saved?.deduction ?? hire?.deduction ?? null,
    sub_total: saved?.sub_total ?? null,
    cheque_payee: saved?.cheque_payee || settings?.invoice_cheque_payee || "V.H.L. Gunasekara",
    include_stamp: saved?.include_stamp !== undefined ? saved.include_stamp : true,
  };
}
