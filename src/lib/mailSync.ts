import { getCompanySettings } from "./db";
import { syncGmailInbox } from "./gmail";
import { matchHiresToPOs } from "./hireMatcher";
import { runAutoMatch } from "./matcher";
import { notifyNewPORequest } from "./notify";
import { syncTitanInbox } from "./titan";
import type { PORequestRecord } from "./types";

export interface MailSyncCycleResult {
  ok: true;
  gmail: {
    connectedEmail: string | null;
    scannedMessages: number;
    insertedCount: number;
    updatedReminders: number;
    markedSubmittedCount: number;
    skippedCount: number;
    error?: string;
  };
  titan: {
    enabled: boolean;
    email: string | null;
    scannedMessages: number;
    insertedCount: number;
    updatedReminders: number;
    skippedCount: number;
    error?: string;
  };
  autoMatch: {
    checked: number;
    matched: number;
    stillUnmatched: number;
  };
  newPos: Array<{ po_number: string; vehicle_no: string; email_received_at: string; is_reminder: boolean }>;
  syncedAt: string;
}

let activeSyncPromise: Promise<MailSyncCycleResult> | null = null;
const notifiedEventKeys = new Set<string>();
let backgroundCycleCount = 0;

function isRecentPoEmail(po: PORequestRecord): boolean {
  const ts = new Date(po.email_received_at || po.created_at).getTime();
  if (Number.isNaN(ts)) return true;
  return Date.now() - ts <= 48 * 60 * 60 * 1000;
}

async function executeMailSyncCycle(options?: {
  force?: boolean;
  background?: boolean;
}): Promise<MailSyncCycleResult> {
  const force = Boolean(options?.force);
  const background = Boolean(options?.background);
  backgroundCycleCount += 1;

  // Check Titan IMAP on manual/cron syncs or every 4th background poll (~1 minute)
  const shouldCheckTitan = !background || backgroundCycleCount % 4 === 1;

  const [gmailRes, titanRes] = await Promise.all([
    syncGmailInbox({ force }).catch((err) => ({
      error: err instanceof Error ? err.message : "Gmail sync error",
      connectedEmail: null,
      scannedMessages: 0,
      insertedCount: 0,
      updatedReminders: 0,
      markedSubmittedCount: 0,
      skippedCount: 0,
      insertedPOs: [] as PORequestRecord[],
      reminderPOs: [] as PORequestRecord[],
    })),
    shouldCheckTitan
      ? syncTitanInbox().catch((err) => ({
          error: err instanceof Error ? err.message : "Titan sync error",
          enabled: true,
          email: null,
          scannedMessages: 0,
          insertedCount: 0,
          updatedReminders: 0,
          skippedCount: 0,
          insertedPOs: [] as PORequestRecord[],
          reminderPOs: [] as PORequestRecord[],
        }))
      : Promise.resolve({
          enabled: false,
          email: null,
          scannedMessages: 0,
          insertedCount: 0,
          updatedReminders: 0,
          skippedCount: 0,
          insertedPOs: [] as PORequestRecord[],
          reminderPOs: [] as PORequestRecord[],
        }),
  ]);

  const insertedPOs = [...(gmailRes.insertedPOs || []), ...(titanRes.insertedPOs || [])];
  const reminderPOs = [...(gmailRes.reminderPOs || []), ...(titanRes.reminderPOs || [])];

  const [autoMatch, hireMatch] =
    !background || insertedPOs.length > 0
      ? await Promise.all([
          runAutoMatch().catch(() => ({
            checked: 0,
            matched: 0,
            stillUnmatched: 0,
          })),
          matchHiresToPOs().catch(() => ({
            checked: 0,
            matched: 0,
            matchedDetails: [],
          })),
        ])
      : [
          { checked: 0, matched: 0, stillUnmatched: 0 },
          { checked: 0, matched: 0, matchedDetails: [] },
        ];
  void hireMatch;

  if (insertedPOs.length > 0 || reminderPOs.length > 0) {
    const settings = await getCompanySettings().catch(() => null);
    const events: Array<{ po: PORequestRecord; isReminder: boolean }> = [
      ...insertedPOs.map((po) => ({ po, isReminder: false })),
      ...reminderPOs.map((po) => ({ po, isReminder: true })),
    ];

    for (const ev of events) {
      if (!isRecentPoEmail(ev.po)) continue;
      const key = `${ev.po.id}:${ev.isReminder ? `rem-${ev.po.reminder_count}` : "new"}`;
      if (notifiedEventKeys.has(key)) continue;
      if (notifiedEventKeys.size > 500) notifiedEventKeys.clear();
      notifiedEventKeys.add(key);

      await notifyNewPORequest({
        po: ev.po,
        isReminder: ev.isReminder,
        settings,
      }).catch((err) => console.warn("PO notification dispatch warning:", err));
    }
  }

  return {
    ok: true,
    gmail: {
      connectedEmail: gmailRes.connectedEmail,
      scannedMessages: gmailRes.scannedMessages,
      insertedCount: gmailRes.insertedCount,
      updatedReminders: gmailRes.updatedReminders,
      markedSubmittedCount: gmailRes.markedSubmittedCount || 0,
      skippedCount: gmailRes.skippedCount,
      ...(gmailRes.error ? { error: gmailRes.error } : {}),
    },
    titan: {
      enabled: titanRes.enabled,
      email: titanRes.email,
      scannedMessages: titanRes.scannedMessages,
      insertedCount: titanRes.insertedCount,
      updatedReminders: titanRes.updatedReminders,
      skippedCount: titanRes.skippedCount,
      ...("error" in titanRes && titanRes.error ? { error: titanRes.error } : {}),
    },
    autoMatch,
    newPos: [
      ...insertedPOs.map((p) => ({
        po_number: p.po_number,
        vehicle_no: p.vehicle_no,
        email_received_at: p.email_received_at,
        is_reminder: false,
      })),
      ...reminderPOs.map((p) => ({
        po_number: p.po_number,
        vehicle_no: p.vehicle_no,
        email_received_at: p.email_received_at,
        is_reminder: true,
      })),
    ],
    syncedAt: new Date().toISOString(),
  };
}

export async function runMailSyncCycle(options?: {
  force?: boolean;
  background?: boolean;
}): Promise<MailSyncCycleResult> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }
  activeSyncPromise = executeMailSyncCycle(options).finally(() => {
    activeSyncPromise = null;
  });
  return activeSyncPromise;
}
