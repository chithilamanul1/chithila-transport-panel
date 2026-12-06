import {
  MIN_TRANSPORT_REF_SEQ,
  createManualPORequest,
  getCompanySettings,
  getPORequestByNumber,
  updateCompanySettings,
  updatePORequestDetails,
  updatePOStatus,
  upsertTripHireFromInvoice,
} from "./db";
import type { InvoicePayload, PORequestRecord, PaymentStatus } from "./types";

export interface BookLedgerEntry {
  transportRefNo: string;
  dateDdMmYy: string;
  vehicleNo: string;
  destination: string;
  transportCharge: number | null;
  cargoCharges?: number | null;
  totalAmount: number | null;
  poNumbers: string[];
  paymentStatus: PaymentStatus;
  markSubmitted?: boolean;
  note?: string;
}

export const HISTORICAL_BOOK_ENTRIES: BookLedgerEntry[] = [
  {
    transportRefNo: "H.F.Z - 001",
    dateDdMmYy: "30/09/26",
    vehicleNo: "48-2141",
    destination: "Biyagama",
    transportCharge: 16310,
    totalAmount: 16310,
    poNumbers: ["6530009325"],
    paymentStatus: "PAID",
    markSubmitted: true,
    note: "Physical book #001 (Paid)",
  },
  {
    transportRefNo: "H.F.Z - 002",
    dateDdMmYy: "05/10/26",
    vehicleNo: "48-2141",
    destination: "Elsteel",
    transportCharge: 6930,
    totalAmount: 6930,
    poNumbers: ["6530009324"],
    paymentStatus: "PAID",
    markSubmitted: true,
    note: "Physical book #002 (Paid)",
  },
  {
    transportRefNo: "H.F.Z - 003",
    dateDdMmYy: "14/10/26",
    vehicleNo: "48-2141",
    destination: "Cristal Malwatta",
    transportCharge: 12760,
    totalAmount: 12760,
    poNumbers: ["6530009353"],
    paymentStatus: "PAID",
    markSubmitted: true,
    note: "Physical book #003 (Paid)",
  },
  {
    transportRefNo: "H.F.Z - 004",
    dateDdMmYy: "22/10/26",
    vehicleNo: "48-2141",
    destination: "Ace Yard",
    transportCharge: 14580,
    totalAmount: 14580,
    poNumbers: ["6530009526"],
    paymentStatus: "INVOICED",
    note: "Physical book #004",
  },
  {
    transportRefNo: "H.F.Z - 005",
    dateDdMmYy: "02/11/26",
    vehicleNo: "48-2141",
    destination: "Ace Yard",
    transportCharge: 12000,
    totalAmount: 12000,
    poNumbers: ["6530009874"],
    paymentStatus: "INVOICED",
    note: "Physical book #005",
  },
  {
    transportRefNo: "H.F.Z - 006",
    dateDdMmYy: "04/11/26",
    vehicleNo: "48-2141",
    destination: "Midas Avissawella",
    transportCharge: 19360,
    totalAmount: 19360,
    poNumbers: ["6530010615"],
    paymentStatus: "INVOICED",
    note: "Physical book #006 (verify PO digits if needed)",
  },
  {
    transportRefNo: "H.F.Z - 007",
    dateDdMmYy: "06/11/26",
    vehicleNo: "DAC-1694",
    destination: "Advantis Kotugoda",
    transportCharge: 7960,
    totalAmount: 7960,
    poNumbers: ["6530010932"],
    paymentStatus: "INVOICED",
    note: "Physical book #007",
  },
  {
    transportRefNo: "H.F.Z - 008",
    dateDdMmYy: "06/11/26",
    vehicleNo: "DAC-1694",
    destination: "Air Cargo",
    transportCharge: 5200,
    totalAmount: 5200,
    poNumbers: ["6530010102"],
    paymentStatus: "INVOICED",
    note: "Physical book #008",
  },
  {
    transportRefNo: "H.F.Z - 009",
    dateDdMmYy: "09/11/26",
    vehicleNo: "DAC-1694",
    destination: "Ace Yard",
    transportCharge: 8800,
    cargoCharges: 3397,
    totalAmount: 12197,
    poNumbers: ["6530010155"],
    paymentStatus: "INVOICED",
    note: "Physical book #009 (8800 / RS 12197)",
  },
  {
    transportRefNo: "H.F.Z - 010",
    dateDdMmYy: "10/11/26",
    vehicleNo: "DAC-1694",
    destination: "Ace Yard",
    transportCharge: 8800,
    totalAmount: 8800,
    poNumbers: ["6530010605"],
    paymentStatus: "INVOICED",
    note: "Physical book #010",
  },
  {
    transportRefNo: "H.F.Z - 011",
    dateDdMmYy: "11/11/26",
    vehicleNo: "DAC-1694",
    destination: "Kotugoda",
    transportCharge: 11694,
    totalAmount: 11694,
    poNumbers: ["6530011013"],
    paymentStatus: "INVOICED",
    note: "Physical book #011",
  },
  {
    transportRefNo: "H.F.Z - 012",
    dateDdMmYy: "18/11/26",
    vehicleNo: "DAC-1694",
    destination: "Scanwell Colombo",
    transportCharge: 12100,
    totalAmount: 12100,
    poNumbers: ["6530011021"],
    paymentStatus: "INVOICED",
    note: "Physical book #012",
  },
  {
    transportRefNo: "H.F.Z - 013",
    dateDdMmYy: "19/11/26",
    vehicleNo: "48-2141",
    destination: "Sri Lankan Cargo",
    transportCharge: 6980,
    totalAmount: 6980,
    poNumbers: ["6530010449"],
    paymentStatus: "INVOICED",
    note: "Physical book #013",
  },
  {
    transportRefNo: "H.F.Z - 014",
    dateDdMmYy: "19/11/26",
    vehicleNo: "DAC-1694",
    destination: "DIP Biyagama",
    transportCharge: 12520,
    totalAmount: 12520,
    poNumbers: ["6530010456"],
    paymentStatus: "INVOICED",
    note: "Physical book #014 (verify approx RS 12520)",
  },
  {
    transportRefNo: "H.F.Z - 015",
    dateDdMmYy: "19/11/26",
    vehicleNo: "DAC-1694",
    destination: "Air Cargo Katunayake",
    transportCharge: 4950,
    cargoCharges: 250,
    totalAmount: 5200,
    poNumbers: ["6530010674", "6530010672"],
    paymentStatus: "INVOICED",
    note: "Physical book #015 (Transport 4950 + Cargo 250)",
  },
  {
    transportRefNo: "H.F.Z - 016",
    dateDdMmYy: "21/11/26",
    vehicleNo: "41-4239",
    destination: "Ace Yard",
    transportCharge: 14100,
    totalAmount: 14100,
    poNumbers: ["6530010525"],
    paymentStatus: "INVOICED",
    note: "Physical book #016",
  },
  {
    transportRefNo: "H.F.Z - 017",
    dateDdMmYy: "27/11/26",
    vehicleNo: "DAC-1694",
    destination: "Ace Yard",
    transportCharge: null,
    totalAmount: null,
    poNumbers: ["6530010764"],
    paymentStatus: "UNBILLED",
    note: "Physical book #017 (amount not yet written)",
  },
  {
    transportRefNo: "H.F.Z - 018",
    dateDdMmYy: "01/12/26",
    vehicleNo: "41-4239",
    destination: "Biyagama Ansell",
    transportCharge: 16060,
    totalAmount: 16060,
    poNumbers: ["6530011011"],
    paymentStatus: "INVOICED",
    note: "Physical book #018",
  },
  {
    transportRefNo: "BOOK-30-11",
    dateDdMmYy: "30/11/26",
    vehicleNo: "48-0775",
    destination: "Green Space",
    transportCharge: 34850,
    totalAmount: 34850,
    poNumbers: [],
    paymentStatus: "INVOICED",
    note: "Physical book bottom entry (30/11 Green Space)",
  },
];

let activeSeedPromise: Promise<{
  skipped: boolean;
  posCreated: number;
  posUpdated: number;
  hiresUpserted: number;
}> | null = null;

export async function syncHistoricalBookEntries(options?: {
  force?: boolean;
}): Promise<{
  skipped: boolean;
  posCreated: number;
  posUpdated: number;
  hiresUpserted: number;
}> {
  const settings = await getCompanySettings();
  if (!options?.force && settings.book_001_018_imported) {
    return { skipped: true, posCreated: 0, posUpdated: 0, hiresUpserted: 0 };
  }

  let posCreated = 0;
  let posUpdated = 0;
  let hiresUpserted = 0;

  for (const entry of HISTORICAL_BOOK_ENTRIES) {
    let primaryPo: PORequestRecord | null = null;

    for (const poNum of entry.poNumbers) {
      const existing = await getPORequestByNumber(poNum);
      if (existing) {
        const shouldMarkPaid =
          entry.paymentStatus === "PAID" && existing.payment_status !== "PAID";
        const shouldSetInvoiced =
          entry.paymentStatus === "INVOICED" &&
          (!existing.payment_status || existing.payment_status === "UNBILLED");

        const updated = await updatePORequestDetails(existing.id, {
          transport_ref_no: existing.transport_ref_no || entry.transportRefNo,
          vehicle_no: existing.vehicle_no || entry.vehicleNo,
          invoice_amount:
            existing.invoice_amount === null || existing.invoice_amount === undefined
              ? entry.totalAmount
              : existing.invoice_amount,
          payment_status: shouldMarkPaid
            ? "PAID"
            : shouldSetInvoiced
              ? "INVOICED"
              : existing.payment_status,
          notes: existing.notes || entry.note,
        });
        if (entry.markSubmitted && existing.status !== "SUBMITTED") {
          await updatePOStatus(existing.id, {
            status: "SUBMITTED",
            submitted_at: existing.submitted_at || new Date().toISOString(),
            submitted_by: existing.submitted_by || "Book Sync (Paid)",
          }).catch(() => undefined);
        }
        primaryPo = primaryPo || updated || existing;
        posUpdated += 1;
      } else {
        let created = await createManualPORequest({
          po_number: poNum,
          vehicle_no: entry.vehicleNo,
          transport_ref_no: entry.transportRefNo,
          invoice_amount: entry.totalAmount,
          payment_status: entry.paymentStatus,
          email_subject: `Book Entry (${entry.transportRefNo}) - ${entry.destination}`,
          notes: entry.note,
        });
        if (entry.markSubmitted) {
          created =
            (await updatePOStatus(created.id, {
              status: "SUBMITTED",
              submitted_at: new Date().toISOString(),
              submitted_by: "Book Sync (Paid)",
            })) || created;
        }
        primaryPo = primaryPo || created;
        posCreated += 1;
      }
    }

    const invoicePayload: InvoicePayload = {
      bill_to: "ADVANTIS FREE ZONE\nIPZ\nKATUNAYAKE",
      invoice_date: entry.dateDdMmYy,
      invoice_no: "",
      transport_ref_no: entry.transportRefNo,
      po_numbers: entry.poNumbers.join("\n"),
      shipper: "H.F.Z.",
      transport_from: "Katunayake",
      transport_to: entry.destination,
      vehicle_no: entry.vehicleNo,
      container_no: "",
      cusdec_no: primaryPo?.cusdec_no || "",
      start_date: entry.dateDdMmYy,
      start_time: "",
      end_date: entry.dateDdMmYy,
      end_time: "",
      total_km: "",
      transport_charge: entry.transportCharge,
      stuffing_charges: null,
      express_way_charges: null,
      boi_charges: null,
      cargo_charges: entry.cargoCharges ?? null,
      other_charge_label: "",
      other_charge_amount: null,
      deduction: null,
      sub_total: null,
      cheque_payee: settings.invoice_cheque_payee || "V.H.L. Gunasekara",
      include_stamp: true,
    };

    const hire = await upsertTripHireFromInvoice({
      invoice: invoicePayload,
      matchedPo: primaryPo,
      createdBy: "Book Sync",
    });
    if (hire) hiresUpserted += 1;
  }

  await updateCompanySettings({
    book_001_018_imported: true,
    next_transport_ref_seq: Math.max(
      MIN_TRANSPORT_REF_SEQ,
      Number(settings.next_transport_ref_seq || MIN_TRANSPORT_REF_SEQ)
    ),
  }).catch(() => undefined);

  return { skipped: false, posCreated, posUpdated, hiresUpserted };
}

export async function ensureBookEntriesSeededOnce() {
  if (!activeSeedPromise) {
    activeSeedPromise = syncHistoricalBookEntries({ force: false }).finally(() => {
      activeSeedPromise = null;
    });
  }
  return activeSeedPromise;
}
