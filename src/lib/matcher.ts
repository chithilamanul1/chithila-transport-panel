import { analyzeMessageWithAI } from "./ai";
import {
  addPODocument,
  getCompanySettings,
  getPORequestById,
  listDriverDailyUploads,
  listPORequests,
  markDriverDailyUploadMatched,
} from "./db";
import type { DriverDailyUploadRecord, PORequestRecord } from "./types";

function normalizePlate(plate: string): string {
  return plate.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function parsePoDate(po: PORequestRecord): Date {
  if (po.cusdec_close_on) {
    const parsed = new Date(po.cusdec_close_on);
    if (!Number.isNaN(parsed.getTime())) return parsed;
  }
  return new Date(po.email_received_at);
}

function dayDiff(dateStr: string, targetDate: Date): number {
  const d1 = new Date(`${dateStr}T12:00:00Z`);
  const d2 = new Date(
    Date.UTC(targetDate.getUTCFullYear(), targetDate.getUTCMonth(), targetDate.getUTCDate(), 12)
  );
  return Math.abs(d1.getTime() - d2.getTime()) / (1000 * 60 * 60 * 24);
}

export async function linkDailyUploadToPO(
  upload: DriverDailyUploadRecord,
  po: PORequestRecord,
  reason: string
): Promise<void> {
  await addPODocument({
    po_request_id: po.id,
    doc_type: upload.doc_type,
    custom_label: upload.custom_label,
    file_name: upload.file_name,
    mime_type: upload.mime_type,
    file_size: upload.file_size,
    storage_path: upload.storage_path,
    file_url: upload.file_url,
    source: "DRIVER_PORTAL",
    uploaded_by_id: upload.driver_id,
    uploaded_by_name: `${upload.driver_name} (${upload.trip_date})`,
    notes: upload.notes || undefined,
  });

  await markDriverDailyUploadMatched(upload.id, {
    matched_po_id: po.id,
    matched_po_number: po.po_number,
    match_reason: reason,
    status: po.status === "SUBMITTED" ? "SUBMITTED" : "MATCHED",
  });
}

/**
 * Automatically matches unmatched day-to-day driver uploads (stored by Date + Driver + Lorry)
 * against open Hayleys POs using Lorry No, Date proximity, and OpenRouter AI hints.
 */
export async function runAutoMatch(month?: string): Promise<{
  checked: number;
  matched: number;
  stillUnmatched: number;
}> {
  const [unmatched, openPOs, settings] = await Promise.all([
    listDriverDailyUploads({ month, status: "UNMATCHED" }),
    listPORequests({ status: "OPEN" }),
    getCompanySettings(),
  ]);

  let matched = 0;

  for (const upload of unmatched) {
    const uploadPlate = normalizePlate(upload.vehicle_no);

    // 1. Check if driver's note or filename explicitly mentions a PO number (e.g. from Invoice)
    let targetPo: PORequestRecord | null = null;
    let reason = "";

    const searchBlob = `${upload.notes || ""} ${upload.file_name || ""}`;
    if (searchBlob.trim()) {
      for (const po of openPOs) {
        if (searchBlob.includes(po.po_number)) {
          targetPo = po;
          reason = `Matched PO ${po.po_number} from ${
            upload.doc_type === "INVOICE" ? "invoice" : "driver note/filename"
          }.`;
          break;
        }
      }
    }

    // 2. Filter open POs by matching lorry plate
    if (!targetPo && uploadPlate) {
      const sameLorry = openPOs.filter(
        (po) => normalizePlate(po.vehicle_no) === uploadPlate
      );

      if (sameLorry.length > 0) {
        // Rank by date proximity between trip_date and cusdec_close_on / email_received_at
        const scored = sameLorry
          .map((po) => ({
            po,
            daysApart: dayDiff(upload.trip_date, parsePoDate(po)),
          }))
          .sort((a, b) => a.daysApart - b.daysApart);

        const withinWindow = scored.filter((s) => s.daysApart <= 3);
        const candidates = withinWindow.length > 0 ? withinWindow : scored;

        if (candidates.length === 1) {
          targetPo = candidates[0].po;
          reason = `Auto-matched Lorry ${upload.vehicle_no} on ${upload.trip_date} (${Math.round(
            candidates[0].daysApart
          )}d delta).`;
        } else if (candidates.length > 1) {
          // Multiple POs on same lorry/date (like DAC-1694 with 2 POs): ask OpenRouter AI if notes/filename give a clue, else pick closest date
          const ai = await analyzeMessageWithAI({
            text: `Driver ${upload.driver_name} on ${upload.trip_date} lorry ${upload.vehicle_no}: ${
              upload.notes || ""
            }`,
            fileNames: [upload.file_name],
            openPOs: candidates.map((c) => c.po),
            model: settings.openrouter_model,
            aiEnabled: settings.ai_enabled,
          });

          if (ai.matchedPoNumber) {
            targetPo =
              candidates.find((c) => c.po.po_number === ai.matchedPoNumber)?.po ||
              candidates[0].po;
            reason = `AI + Lorry/Date match (${ai.reason})`;
          } else {
            targetPo = candidates[0].po;
            reason = `Matched Lorry ${upload.vehicle_no} closest trip date (${upload.trip_date}).`;
          }
        }
      }
    }

    if (targetPo) {
      const freshPo = await getPORequestById(targetPo.id);
      if (freshPo) {
        await linkDailyUploadToPO(upload, freshPo, reason);
        matched += 1;
      }
    }
  }

  return {
    checked: unmatched.length,
    matched,
    stillUnmatched: unmatched.length - matched,
  };
}
