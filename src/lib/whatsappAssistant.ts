import {
  createAirforcePass,
  createManualPORequest,
  createMemory,
  createPendingAction,
  findAirforceDriverProfile,
  findUserByPhone,
  getActivePendingAction,
  getAirforcePassById,
  getCompanySettings,
  getPORequestById,
  getPORequestByNumber,
  isWaMessageDuplicate,
  listAirforcePasses,
  listPORequests,
  listTripHires,
  updateTripHire,
  listUsers,
  logAudit,
  recordWaMessage,
  updateAirforcePassStatus,
  updatePendingActionStatus,
  updatePORequestDetails,
  upsertAirforceDriverProfile,
  createFamilyExpense,
  deleteFamilyExpense,
  deleteLatestFamilyExpense,
  clearAllFamilyExpenses,
  deleteUserTaskByTitle,
  cancelReminderByTitle,
  getFamilyExpenseMonthlySummary,
  getFamilyExpenseDailySummary,
  listFamilyExpenses,
  findLatestMemoryWithMedia,
  getNextTransportRefSuggestion,
  advanceTransportRefIfUsed,
  formatTransportRef,
  doesTransportRefMatch,
  getAmmiDefaultTimetable,
  getChithilaDefaultTimetable,
  formatTimetableForWhatsApp,
  listUserTimetables,
  saveUserTimetable,
} from "./db";
import { generateAirForcePassPdf } from "./airforcePassPdf";
import { sendAirforcePassEmail } from "./airforceEmail";
import { readStoredFile, saveStoredFile } from "./storage";
import { sendEvolutionMedia, sendEvolutionWhatsApp, sendEvolutionWhatsAppVoice } from "./evolution";
import { canonicalSriLankaNumber } from "./notify";
import { buildRefLookupBundles } from "./refMatcher";
import {
  buildDefaultInvoicePayload,
  buildInvoicePayloadFromRefBundle,
  calculateInvoiceTotalBalance,
} from "./invoiceDefaults";
import { generateChithilaInvoicePdf } from "./invoicePdf";
import {
  generateSeranexProposalPdf,
  generateSeranexInvoicePdf,
  generateSeranexReceiptPdf,
  generateChithilaInvoicePdf as generateChithilaTransportInvoicePdf,
  type BuildModule,
  type ProjectStep,
  type PriceItem,
} from "../services/pdf";
import { openRouterService } from "../services/openrouter";
import { syncChithilaInvoiceToPortal } from "../services/portal-sync";
import { dispatchPoDocuments } from "./poDispatch";
import {
  parseSecondBrainIntent,
  executeSecondBrainCommand,
  processBrainDump,
  executeTeamRemindersCommand,
  parseReminderTimeAndDate,
} from "./secondBrain";
import { parseAssistantBrainIntentWithAI } from "./ai";
import { generateSinhalaTTS } from "./tts";
import type { AirforcePassRecord, InvoicePayload, PortalUser, FamilyMember, FamilyExpenseRecord } from "./types";

export interface InboundWhatsAppMessage {
  messageId: string;
  remoteJid: string;
  senderPhone: string;
  fromMe: boolean;
  body: string;
  mediaUrl?: string;
  rawPayload?: any;
  isVoiceNote?: boolean;
  voiceTranscript?: string;
}

export interface AssistantProcessResult {
  handled: boolean;
  replyText?: string;
  sentMedia?: boolean;
  ignored?: string;
}

/**
 * Checks whether the incoming phone number is authorized to use the assistant.
 */
export async function isAllowlistedSender(phone: string): Promise<{ authorized: boolean; user?: PortalUser | null; isDad?: boolean; isMom?: boolean }> {
  const clean = canonicalSriLankaNumber(phone) || phone.replace(/\D/g, "");
  if (!clean) return { authorized: false };

  // 1. Environment overrides checked FIRST (fast, reliable, zero db dependency)
  const envAdminsRaw = `${process.env.WHATSAPP_ADMIN_NUMBERS || ""} ${process.env.ADMIN_WHATSAPP_NUMBER || ""} ${process.env.ADMIN_WA_JIDS || ""} 94711770186 25388256366613 0711770186 94775220563 94728382638 0774139621 94774139621`;
  const envAdmins = envAdminsRaw.split(/[,; ]+/);
  for (const envNum of envAdmins) {
    const cleanNumOnly = envNum.replace(/@.*$/, "").replace(/\D/g, "");
    const cleanEnv = canonicalSriLankaNumber(cleanNumOnly) || cleanNumOnly;
    if (cleanEnv && (cleanEnv === clean || clean.endsWith(cleanEnv.slice(-9)))) {
      // Specifically check if Mom (0774139621 / 94774139621)
      if (clean.endsWith("774139621")) {
        const momUser: PortalUser = {
          id: "user_mom_admin",
          username: "mom",
          full_name: "Mom",
          role: "ADMIN",
          phone: "94774139621",
          assigned_vehicle: null,
          pin_hash: "admin",
          is_active: true,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
        return { authorized: true, user: momUser, isDad: false, isMom: true };
      }
      return { authorized: true, isDad: false }; // User's personal admin number
    }
  }

  // 2. Check user by phone in portal users (with error boundary)
  try {
    const user = await findUserByPhone(clean);
    if (user && user.is_active) {
      const isDad = clean.endsWith("775220563");
      const isMom = clean.endsWith("774139621") || user.username === "mom" || user.full_name?.toLowerCase().includes("mom");
      return { authorized: true, user, isDad, isMom };
    }
  } catch (err) {
    console.warn("[Allowlist] findUserByPhone note:", err instanceof Error ? err.message : err);
  }

  // 3. Check company settings phone numbers (Dad's numbers)
  try {
    const settings = await getCompanySettings().catch(() => null);
    const primaryPhones = `${settings?.phone_primary || ""} ${settings?.phone_secondary || ""}`;
    const phoneDigits = primaryPhones.replace(/\D/g, "");
    if (phoneDigits.includes(clean.slice(-9))) {
      return { authorized: true, isDad: true };
    }
  } catch (err) {
    console.warn("[Allowlist] getCompanySettings note:", err instanceof Error ? err.message : err);
  }

  // If in demo or open mode
  if (process.env.WHATSAPP_OPEN_ALLOWLIST === "true") {
    return { authorized: true };
  }

  return { authorized: false };
}

/**
 * Parses relative date strings ("tomorrow", "today", "friday") into YYYY-MM-DD (Sri Lanka Asia/Colombo local time)
 */
export function parseRelativeDate(input: string): string {
  const text = input.trim().toLowerCase();
  const now = new Date();
  const sriLankaDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" });

  if (text.includes("tomorrow") || text.includes("heta") || text.includes("heto")) {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    return sriLankaDate.format(tomorrow);
  }

  if (text.includes("today") || text.includes("ada")) {
    return sriLankaDate.format(now);
  }

  // Day names (e.g. "friday", "on monday")
  const dayMap: Record<string, number> = {
    sunday: 0,
    monday: 1,
    tuesday: 2,
    wednesday: 3,
    thursday: 4,
    friday: 5,
    saturday: 6,
  };

  for (const [dayName, dayIndex] of Object.entries(dayMap)) {
    if (text.includes(dayName)) {
      const target = new Date(now);
      const currentDay = target.getDay();
      let diff = dayIndex - currentDay;
      if (diff <= 0) diff += 7; // Next occurrence
      target.setDate(target.getDate() + diff);
      return sriLankaDate.format(target);
    }
  }

  // Check explicit YYYY-MM-DD
  const isoMatch = text.match(/\b(20\d\d[-/]\d{1,2}[-/]\d{1,2})\b/);
  if (isoMatch) {
    return isoMatch[1].replace(/\//g, "-");
  }

  // Check DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = text.match(/\b(\d{1,2})[-/](\d{1,2})[-/](20\d\d)\b/);
  if (dmyMatch) {
    const [, d, m, y] = dmyMatch;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }

  // Default to today in Sri Lanka time if unspecified
  return sriLankaDate.format(now);
}

async function handleImmediatePassGeneration(params: {
  senderNumber: string;
  user?: PortalUser | null;
  isDad?: boolean;
  driverName: string;
  driverIdCard: string;
  vehicleNumber: string;
  driverPhone: string;
  visitDate: string;
  rawText: string;
}): Promise<AssistantProcessResult> {
  const { senderNumber, user, isDad, driverName, driverIdCard, vehicleNumber, driverPhone, visitDate, rawText } = params;

  const shortDigits = vehicleNumber.replace(/[^a-zA-Z0-9]/g, "").slice(-4) || "0000";
  const dateCompact = visitDate.replace(/-/g, "");
  const passRef = `AF-${dateCompact}-${shortDigits}`;

  // 1. Generate PDF Buffer
  const { buffer: pdfBuffer, fileName } = await generateAirForcePassPdf({
    passRef,
    driverName,
    driverIdCard,
    vehicleNumber,
    driverPhone,
    visitDate,
  });

  // 2. Save PDF file
  const { storagePath } = await saveStoredFile({
    folder: "passes",
    poNumber: vehicleNumber,
    fileName,
    contentType: "application/pdf",
    buffer: pdfBuffer,
  });

  // 3. Create Air Force Pass record
  const pass = await createAirforcePass({
    pass_ref: passRef,
    driver_name: driverName,
    driver_id_card: driverIdCard,
    driver_phone: driverPhone,
    vehicle_number: vehicleNumber,
    visit_date: visitDate,
    pdf_path: storagePath,
    pdf_filename: fileName,
    email_to: "passofficebia@gmail.com",
    email_subject: "Day pass Approvel",
    created_by: user?.full_name || (isDad ? "Dad (WhatsApp)" : "WhatsApp Assistant"),
    status: "PDF_READY",
  });

  // 4. Audit Log
  await logAudit({
    actor_id: user?.id || senderNumber,
    actor_name: user?.full_name || (isDad ? "Dad (WhatsApp)" : "WhatsApp"),
    action: "CREATE_PASS",
    target_type: "AIRFORCE_PASS",
    target_id: pass.id,
    metadata: { passRef: pass.pass_ref, vehicle: vehicleNumber, driver: driverName, date: visitDate },
    channel: "WHATSAPP",
  });

  // Auto-save or update driver profile memory so future passes can be recalled by driver nickname/name
  await upsertAirforceDriverProfile({
    driver_name: driverName,
    nickname: driverName.split(/\s+/)[0] || driverName,
    driver_id_card: driverIdCard,
    driver_phone: driverPhone,
    default_vehicle: vehicleNumber,
    notes: `Auto-saved from pass ${passRef}`,
  }).catch((err) => console.warn("[Driver Memory Upsert Note]", err));

  // 5. Send PDF Document directly to WhatsApp
  const mediaRes = await sendEvolutionMedia({
    to: senderNumber,
    mediaBuffer: pdfBuffer,
    fileName,
    caption: `🪖 Official Air Force BIA Pass Letter — Ref: ${pass.pass_ref}`,
    mimeType: "application/pdf",
  });

  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://chithilatransport.lk").replace(/\/$/, "");
  const directPdfUrl = `${appUrl}/api/passes/${pass.id}/download?ref=${encodeURIComponent(pass.pass_ref)}`;

  // 6. Set pending action for emailing the pass if user replies 1
  await createPendingAction({
    phone: senderNumber,
    userId: user?.id,
    actionType: "EMAIL_PASS",
    payload: {
      passId: pass.id,
      passRef: pass.pass_ref,
      vehicleNumber,
      driverName,
      recipient: "passofficebia@gmail.com",
    },
    step: "CONFIRM_EMAIL",
    expiresInMinutes: 30,
  });

  const isSinhala = rawText.toLowerCase().includes("ekak") || rawText.toLowerCase().includes("hadanna") || /[\u0D80-\u0DFF]/.test(rawText);

  const followUpMsg = isSinhala
    ? `✅ *Air Force BIA Pass එක සූදානම්!*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `📄 *Ref:* ${pass.pass_ref}\n` +
      `👤 *රියදුරු:* ${driverName} (${driverIdCard})\n` +
      `🚛 *ලොරිය:* ${vehicleNumber}\n` +
      `📅 *දිනය:* ${visitDate}\n` +
      `🔗 *PDF Link:* ${directPdfUrl}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `මේ pass එක කෙලින්ම Air Force BIA (*passofficebia@gmail.com*) එකට email කරන්නද?\n\n` +
      `*1* — ඔව්, Email කරන්න\n` +
      `*3* — එපා, Skip කරන්න`
    : `✅ *Air Force BIA Pass is ready!*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `📄 *Ref:* ${pass.pass_ref}\n` +
      `👤 *Driver:* ${driverName} (${driverIdCard})\n` +
      `🚛 *Vehicle:* ${vehicleNumber}\n` +
      `📅 *Visit Date:* ${visitDate}\n` +
      `🔗 *PDF Link:* ${directPdfUrl}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Would you like me to email this pass directly to Air Force BIA (*passofficebia@gmail.com*)?\n\n` +
      `*1* — Yes, Email to Air Force BIA\n` +
      `*3* — No, Skip email`;

  await sendEvolutionWhatsApp({ to: senderNumber, message: followUpMsg });
  return { handled: true, replyText: followUpMsg, sentMedia: mediaRes.ok };
}

/**
 * Resolves and formats a Chithila Transport vehicle number from natural text.
 * Correctly identifies fleet lorries (4239, 1694, 4560, 8993) and plate numbers,
 * preventing accidental lock onto default 8993.
 */
export function resolveChithilaVehicleNumber(text: string, fallback?: string): string | null {
  if (!text) return fallback || null;
  const t = text.trim();

  // 1. Explicit fleet plate matches
  if (/\b(?:41\s*[-/]?\s*4239|dae\s*[-/]?\s*4239|wp\s*pp\s*[-/]?\s*4239|pp\s*[-/]?\s*4239)\b/i.test(t)) {
    return "WP PP - 4239";
  }
  if (/\b(?:wp\s*dac\s*[-/]?\s*1694|dac\s*[-/]?\s*1694)\b/i.test(t)) {
    return "WP DAC - 1694";
  }
  if (/\b(?:wp\s*ly\s*[-/]?\s*4560|ly\s*[-/]?\s*4560)\b/i.test(t)) {
    return "WP LY - 4560";
  }
  if (/\b(?:wp\s*pp\s*[-/]?\s*8993|pp\s*[-/]?\s*8993)\b/i.test(t)) {
    return "WP PP - 8993";
  }

  // 2. Direct mention of specific known fleet 4-digit numbers
  if (/\b4239\b/.test(t)) return "WP PP - 4239";
  if (/\b1694\b/.test(t)) return "WP DAC - 1694";
  if (/\b4560\b/.test(t)) return "WP LY - 4560";
  if (/\b8993\b/.test(t)) return "WP PP - 8993";

  // 3. Structured vehicle registration pattern: e.g. WP PP - 1234, WP DAC - 5678, WP LY - 9012, 41-1234, DAE-1234
  const fullPlateMatch =
    t.match(/\b([a-zA-Z]{1,3}\s*[-/]?\s*[a-zA-Z]{1,3}\s*[-/]?\s*\d{4})\b/i) ||
    t.match(/\b(\d{2,3}\s*[-/]?\s*\d{4})\b/i);
  if (fullPlateMatch) {
    return fullPlateMatch[1].toUpperCase().replace(/\s*[-/]\s*/g, " - ").trim();
  }

  // 4. Keyword context e.g. "lorry: 5542", "wahane 1234", "vehicle no 4239", "lorry eka 4239"
  const keywordMatch = t.match(
    /(?:lorry|vehicle|wahane|truck|van|plate)\s*(?:no|number|eka)?\s*[:=\-]?\s*([A-Za-z0-9\s\-]+?)(?:,|\.|\n|\bto\b|\bamount\b|\brs\b|\blkr\b|$)/i
  );
  if (keywordMatch) {
    const vStr = keywordMatch[1].trim();
    const fourDigits = vStr.match(/\b(\d{4})\b/);
    if (fourDigits) {
      if (fourDigits[1] === "4239") return "WP PP - 4239";
      if (fourDigits[1] === "1694") return "WP DAC - 1694";
      if (fourDigits[1] === "4560") return "WP LY - 4560";
      if (fourDigits[1] === "8993") return "WP PP - 8993";
      return `WP PP - ${fourDigits[1]}`;
    }
    if (vStr.length >= 4 && vStr.length <= 15) return vStr.toUpperCase();
  }

  // 5. Any standalone 4-digit number that is not a calendar year or monetary amount
  const anyFour = t.match(/\b([0-9]{4})\b/g);
  if (anyFour) {
    for (const num of anyFour) {
      if (num === "2024" || num === "2025" || num === "2026" || num === "2027") continue;
      if (num === "4239") return "WP PP - 4239";
      if (num === "1694") return "WP DAC - 1694";
      if (num === "4560") return "WP LY - 4560";
      if (num === "8993") return "WP PP - 8993";
      return `WP PP - ${num}`;
    }
  }

  return fallback || null;
}

/**
 * Resolves or normalizes a Transport Ref number according to the system (e.g. H.F.Z - 019).
 */
export function resolveTransportRefNumber(text: string): string | null {
  if (!text) return null;
  const m = text.match(/\b(?:h\.?f\.?z\.?\s*[-]?\s*|ref(?:erence)?\s*(?:no|num|number)?\s*[:=\-]?\s*)(\d{1,4})\b/i);
  if (m) {
    const seq = parseInt(m[1], 10);
    return formatTransportRef(seq);
  }
  return null;
}

/**
 * Main entry point for processing inbound WhatsApp messages
 */
export async function handleInboundWhatsAppMessage(msg: InboundWhatsAppMessage): Promise<AssistantProcessResult> {
  // 1. Ignore outgoing messages from ourselves
  if (msg.fromMe) {
    return { handled: true, ignored: "from_me" };
  }

  // 2. Ignore group chats
  if (msg.remoteJid.endsWith("@g.us") || msg.remoteJid.includes("-")) {
    return { handled: true, ignored: "group_chat" };
  }

  // 3. Deduplication check via wa_messages table
  if (msg.messageId) {
    const isDup = await isWaMessageDuplicate(msg.messageId);
    if (isDup) {
      return { handled: true, ignored: "duplicate" };
    }
    // Record message
    await recordWaMessage({
      messageId: msg.messageId,
      remoteJid: msg.remoteJid,
      senderPhone: msg.senderPhone,
      fromMe: false,
      body: msg.body,
      mediaUrl: msg.mediaUrl,
      rawPayload: msg.rawPayload,
    });
  }

  // Canonicalize to clean telephone number (e.g. 94775220563) so both text and media are always routable by Evolution API
  const senderPhoneCanonical = canonicalSriLankaNumber(msg.senderPhone) || msg.senderPhone.replace(/\D/g, "");
  const senderNumber = senderPhoneCanonical || (msg.remoteJid ? msg.remoteJid.replace(/@.*$/, "").replace(/\D/g, "") : "");
  const text = (msg.body || "").trim();
  if (!text) {
    return { handled: true, ignored: "empty_text" };
  }

  // 4. Verify sender allowlist (silently ignore non-authorized senders as requested)
  const { authorized, user, isDad, isMom } = await isAllowlistedSender(senderNumber);
  if (!authorized) {
    console.log(`[IGNORED NON-ADMIN WA MESSAGE] Sender: ${senderNumber}, message: "${text}"`);
    return { handled: true, ignored: "unauthorized_sender" };
  }
  const isMomSender = Boolean(
    isMom ||
      senderNumber.endsWith("774139621") ||
      user?.username === "mom" ||
      user?.full_name?.toLowerCase().includes("mom")
  );

  // 5. Check if user has an active pending confirmation (1 Confirm / 2 Edit / 3 Cancel)
  const pending = await getActivePendingAction(senderNumber);
  if (pending) {
    const choice = text.toLowerCase().trim();

    // Choice 1: CONFIRM
    if (choice === "1" || choice === "confirm" || choice === "yes" || choice === "ow" || choice === "hari") {
      if (pending.action_type === "CREATE_PASS") {
        await updatePendingActionStatus(pending.id, "CONFIRMED");

        const p = pending.payload;
        const shortDigits = p.vehicleNumber.replace(/[^a-zA-Z0-9]/g, "").slice(-4) || "0000";
        const dateCompact = p.visitDate.replace(/-/g, "");
        const passRef = `AF-${dateCompact}-${shortDigits}`;

        // 1. Generate PDF Buffer
        const { buffer: pdfBuffer, fileName } = await generateAirForcePassPdf({
          passRef,
          driverName: p.driverName,
          driverIdCard: p.driverIdCard,
          vehicleNumber: p.vehicleNumber,
          driverPhone: p.driverPhone,
          visitDate: p.visitDate,
        });

        // 2. Save PDF file
        const { storagePath } = await saveStoredFile({
          folder: "passes",
          poNumber: p.vehicleNumber,
          fileName,
          buffer: pdfBuffer,
          contentType: "application/pdf",
        });

        // 3. Create Air Force Pass record
        const pass = await createAirforcePass({
          pass_ref: passRef,
          driver_name: p.driverName,
          driver_id_card: p.driverIdCard,
          vehicle_number: p.vehicleNumber,
          driver_phone: p.driverPhone || null,
          visit_date: p.visitDate,
          pdf_path: storagePath,
          pdf_filename: fileName,
          email_to: "passofficebia@gmail.com",
          email_subject: "Day pass Approvel",
          created_by: user?.full_name || (isDad ? "Dad (WhatsApp)" : "WhatsApp Assistant"),
          status: "PDF_READY",
          notes: "Generated via WhatsApp Assistant",
        });

        // 4. Audit Log
        await logAudit({
          actor_id: user?.id || senderNumber,
          actor_name: user?.full_name || (isDad ? "Dad (WhatsApp)" : "WhatsApp"),
          action: "CREATE_PASS",
          target_type: "AIRFORCE_PASS",
          target_id: pass.id,
          metadata: { passRef: pass.pass_ref, vehicle: p.vehicleNumber, driver: p.driverName, date: p.visitDate },
          channel: "WHATSAPP",
        });

        // 5. Send PDF Document directly to WhatsApp chat
        await sendEvolutionMedia({
          to: senderNumber,
          mediaBuffer: pdfBuffer,
          fileName,
          caption: `🪖 Official Air Force BIA Pass Letter — Ref: ${pass.pass_ref}`,
          mimeType: "application/pdf",
        });

        // 6. Create follow-up pending action to send email to Air Force
        await createPendingAction({
          phone: senderNumber,
          userId: user?.id,
          actionType: "EMAIL_PASS",
          payload: {
            passId: pass.id,
            passRef: pass.pass_ref,
            vehicleNumber: p.vehicleNumber,
            driverName: p.driverName,
            recipient: "passofficebia@gmail.com",
          },
          step: "CONFIRM_EMAIL",
          expiresInMinutes: 20,
        });

        const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://chithilatransport.lk").replace(/\/$/, "");
        const directPdfUrl = `${appUrl}/api/passes/${pass.id}/download?ref=${encodeURIComponent(pass.pass_ref)}`;

        const followUp =
          `✅ *Pass Created Successfully!*\n` +
          `Ref: *${pass.pass_ref}* | Lorry: *${p.vehicleNumber}*\n` +
          `🔗 *PDF Link:* ${directPdfUrl}\n\n` +
          `Would you like me to email this pass directly to Air Force BIA (*passofficebia@gmail.com*)?\n\n` +
          `Reply with a number:\n` +
          `*1* — Yes, Email to Air Force BIA\n` +
          `*3* — No, Skip email`;

        await sendEvolutionWhatsApp({ to: senderNumber, message: followUp });
        return { handled: true, replyText: followUp, sentMedia: true };
      }

      if (pending.action_type === "EMAIL_PASS") {
        await updatePendingActionStatus(pending.id, "CONFIRMED");

        const pass = await getAirforcePassById(pending.payload.passId);
        if (!pass || !pass.pdf_path) {
          const errMsg = `❌ Error: Pass record not found or PDF missing.`;
          await sendEvolutionWhatsApp({ to: senderNumber, message: errMsg });
          return { handled: true, replyText: errMsg };
        }

        const pdfBuffer = await readStoredFile(pass.pdf_path);
        const emailResult = await sendAirforcePassEmail({
          pass,
          pdfBuffer,
          recipientOverride: pending.payload.recipient || "passofficebia@gmail.com",
        });

        const appUrl = (process.env.NEXT_PUBLIC_APP_URL || "https://chithilatransport.lk").replace(/\/$/, "");
        const directPdfUrl = `${appUrl}/api/passes/${pass.id}/download?ref=${encodeURIComponent(pass.pass_ref)}`;

        if (!emailResult.success || emailResult.provider === "simulated" || (emailResult as any).provider === "failed") {
          await updateAirforcePassStatus(pass.id, "PDF_READY");
          const failMsg =
            `⚠️ *Email යැවීමට නොහැකි විය!*\n\n` +
            `Server එකේ SMTP credentials (SMTP_USER / SMTP_PASS හෝ TITAN) configure කර නැත.\n\n` +
            `📄 Pass PDF එක WhatsApp වෙතින් හෝ පහත link එකෙන් download කර කෙලින්ම *${emailResult.recipient}* වෙත forward කරන්න:\n` +
            `🔗 ${directPdfUrl}`;
          await sendEvolutionWhatsApp({ to: senderNumber, message: failMsg });
          return { handled: true, replyText: failMsg };
        }

        await updateAirforcePassStatus(pass.id, "EMAILED", {
          email_to: emailResult.recipient,
          emailed_at: new Date().toISOString(),
        });

        await logAudit({
          actor_id: user?.id || senderNumber,
          actor_name: user?.full_name || (isDad ? "Dad (WhatsApp)" : "WhatsApp"),
          action: "EMAIL_PASS",
          target_type: "AIRFORCE_PASS",
          target_id: pass.id,
          metadata: { recipient: emailResult.recipient, messageId: emailResult.messageId, provider: emailResult.provider },
          channel: "WHATSAPP",
        });

        const successMsg =
          `✉️ *Pass Emailed to Air Force BIA!* ✅\n\n` +
          `• 📬 *To:* ${emailResult.recipient}\n` +
          `• 📄 *Subject:* Day pass Approvel\n` +
          `• 🔖 *Pass Ref:* ${pass.pass_ref}\n` +
          `• 🚛 *Vehicle:* ${pass.vehicle_number}\n` +
          `• 👤 *Driver:* ${pass.driver_name}\n\n` +
          `Letterhead PDF has been officially delivered to BIA Air Force Pass Office.`;

        await sendEvolutionWhatsApp({ to: senderNumber, message: successMsg });
        return { handled: true, replyText: successMsg };
      }

      if (pending.action_type === "ADD_PO") {
        await updatePendingActionStatus(pending.id, "CONFIRMED");
        const p = pending.payload;
        const created = await createManualPORequest({
          po_number: p.poNumber,
          vendor: p.vendor || "HAYLEYS FREE ZONE",
          vehicle_no: p.vehicleNo || "",
          ref_no: p.refNo || "",
          cusdec_no: "",
          cusdec_close_on: "",
          container_no: "",
          vehicle_size: "",
          seal_no: "",
          notes: "Created via WhatsApp Assistant",
          from_email: "",
          invoice_number: null,
          invoice_amount: null,
          payment_status: "UNBILLED",
          transport_ref_no: p.transportRefNo || null,
        });

        await logAudit({
          actor_id: user?.id || senderNumber,
          actor_name: user?.full_name || (isDad ? "Dad (WhatsApp)" : "WhatsApp"),
          action: "ADD_PO",
          target_type: "PO_REQUEST",
          target_id: created.id,
          metadata: { poNumber: p.poNumber, vendor: p.vendor },
          channel: "WHATSAPP",
        });

        const successMsg =
          `✅ *Purchase Order Saved!*\n\n` +
          `• 📦 *PO Number:* ${created.po_number}\n` +
          `• 🏢 *Vendor:* ${created.vendor}\n` +
          `• 🚛 *Vehicle:* ${created.vehicle_no || "Unassigned"}\n\n` +
          `You can now ask drivers to scan documents or send _Invoice PO ${created.po_number}_ when ready.`;

        await sendEvolutionWhatsApp({ to: senderNumber, message: successMsg });
        return { handled: true, replyText: successMsg };
      }

      if (pending.action_type === "CREATE_INVOICE") {
        await updatePendingActionStatus(pending.id, "CONFIRMED");
        const p = pending.payload;
        const invoicePayload: InvoicePayload = p.invoiceData;

        // 1. Generate PDF
        const { buffer: pdfBuffer, fileName, totalBalance } = await generateChithilaInvoicePdf(invoicePayload);

        // 2. Save file
        await saveStoredFile({
          folder: "invoices",
          poNumber: p.poNumber || "INVOICES",
          fileName,
          buffer: pdfBuffer,
          contentType: "application/pdf",
        });

        // 3. Update PO record with invoice info
        if (p.poId) {
          await updatePORequestDetails(p.poId, {
            invoice_number: invoicePayload.invoice_no,
            invoice_amount: totalBalance,
            payment_status: "INVOICED",
            invoice_data: invoicePayload,
          });
        }

        // Advance transport ref sequence and sync to portal if ref is present
        if (invoicePayload.transport_ref_no) {
          await advanceTransportRefIfUsed(invoicePayload.transport_ref_no).catch(() => undefined);
        }
        await syncChithilaInvoiceToPortal({
          invoiceNo: invoicePayload.invoice_no,
          refNo: invoicePayload.transport_ref_no,
          customerName: (invoicePayload.bill_to || invoicePayload.shipper || "").split("\n")[0] || "Client",
          vehicleType: "Container 40 ft",
          vehicleNo: invoicePayload.vehicle_no,
          startingPoint: invoicePayload.transport_from || "BIA",
          destination: invoicePayload.transport_to || "Biyagama",
          totalLkr: totalBalance,
          fileName,
        }).catch((err) => console.error("[Sync Direct Invoice Confirmed]", err));

        // 4. Log audit
        await logAudit({
          actor_id: user?.id || senderNumber,
          actor_name: user?.full_name || (isDad ? "Dad (WhatsApp)" : "WhatsApp"),
          action: "CREATE_INVOICE",
          target_type: "INVOICE",
          target_id: invoicePayload.invoice_no || p.poNumber,
          metadata: { poNumber: p.poNumber, invoiceNo: invoicePayload.invoice_no, amount: totalBalance },
          channel: "WHATSAPP",
        });

        // 5. Send PDF Document directly to WhatsApp chat
        await sendEvolutionMedia({
          to: senderNumber,
          mediaBuffer: pdfBuffer,
          fileName,
          caption: `🧾 Official Chithila Transport Invoice — ${invoicePayload.invoice_no} (LKR ${totalBalance.toLocaleString("en-US")})`,
          mimeType: "application/pdf",
        });

        const successMsg =
          `✅ *Invoice Generated & Saved!*\n\n` +
          `• 🧾 *Invoice No:* ${invoicePayload.invoice_no}\n` +
          `• 📦 *PO Number:* ${p.poNumber}\n` +
          `• 💰 *Total Amount:* LKR ${totalBalance.toLocaleString("en-US")}\n` +
          `• 🏢 *Bill To:* ${(invoicePayload.bill_to || "").split("\n")[0]}\n\n` +
          `Official letterhead PDF has been delivered above.`;

        await sendEvolutionWhatsApp({ to: senderNumber, message: successMsg });
        return { handled: true, replyText: successMsg, sentMedia: true };
      }

      if (pending.action_type === "CLEAR_ALL_EXPENSES") {
        await updatePendingActionStatus(pending.id, "CONFIRMED");
        const memberFilter = (pending.payload?.member || "ALL") as FamilyMember | "ALL";
        const cleared = await clearAllFamilyExpenses({
          member: memberFilter,
        });

        const clearMsg =
          `🧹 *Expenses Cleared — Ready for Production!*\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `• *Removed:* ${cleared.deletedCount} expense record(s)\n` +
          `• *Total Cleared:* RS ${cleared.deletedTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
          `• *Current Balance:* RS 0.00\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `ඔක්කොම වියදම් සාර්ථකව clear කළා. දැන් RS 0.00 ඉඳන් අලුතින් පටන් ගන්න පුළුවන්! ✅`;

        await sendEvolutionWhatsApp({ to: senderNumber, message: clearMsg });
        return { handled: true, replyText: clearMsg };
      }

      if (pending.action_type === "SEND_DOCUMENTS") {
        await updatePendingActionStatus(pending.id, "CONFIRMED");
        const p = pending.payload;

        const dispatchResult = await dispatchPoDocuments({
          poId: p.poId,
          actorName: user?.full_name || (isDad ? "Dad (WhatsApp)" : "WhatsApp Assistant"),
        });

        await logAudit({
          actor_id: user?.id || senderNumber,
          actor_name: user?.full_name || (isDad ? "Dad (WhatsApp)" : "WhatsApp"),
          action: "SEND_DOCUMENTS",
          target_type: "PO_REQUEST",
          target_id: p.poId,
          metadata: { poNumber: p.poNumber, recipients: dispatchResult.recipients, fileCount: dispatchResult.fileCount },
          channel: "WHATSAPP",
        });

        const successMsg =
          `✉️ *Document Bundle Dispatched via Reply-All!* ✅\n\n` +
          `• 📦 *PO Number:* ${p.poNumber}\n` +
          `• 📁 *Bundle:* ${dispatchResult.zipFilename} (${dispatchResult.fileCount} files)\n` +
          `• 📬 *To:* ${dispatchResult.recipients.to.join(", ") || "Client"}\n` +
          `• 📊 *Status:* PO updated to SUBMITTED`;

        await sendEvolutionWhatsApp({ to: senderNumber, message: successMsg });
        return { handled: true, replyText: successMsg };
      }
    }

    // Choice 2: EDIT
    if (choice === "2" || choice === "edit" || choice === "change" || choice === "wenas") {
      await updatePendingActionStatus(pending.id, "CANCELLED");
      const editMsg =
        `✏️ *Draft Cancelled for Edit.*\n\n` +
        `Please send the complete updated request, for example:\n` +
        `_Pass for Bandara, lorry 8993 tomorrow_`;
      await sendEvolutionWhatsApp({ to: senderNumber, message: editMsg });
      return { handled: true, replyText: editMsg };
    }

    // Choice 3: CANCEL
    if (choice === "3" || choice === "cancel" || choice === "epa" || choice === "no") {
      await updatePendingActionStatus(pending.id, "CANCELLED");
      const cancelMsg = `❌ *Action Cancelled.*`;
      await sendEvolutionWhatsApp({ to: senderNumber, message: cancelMsg });
      return { handled: true, replyText: cancelMsg };
    }
  }

  const lower = text.toLowerCase();
  const isReminderOrNote =
    lower.includes("mathak") ||
    lower.includes("remind") ||
    lower.includes("remember") ||
    lower.includes("kade giya") ||
    lower.includes("call karanna");

  // Helper to send WhatsApp text and optional Sinhala TTS voice note (if user sent voice or requested audio, and didn't forbid voice)
  const sendAssistantReply = async (messageText: string) => {
    await sendEvolutionWhatsApp({ to: senderNumber, message: messageText });
    const isExplicitlyNoVoice =
      /\b(?:voice|audio|katha)\s*(?:message\s*)?(?:epa|danna\s*epa|ona\s*na|ewanna\s*epa|baha|naha|nathuwa)\b/i.test(text) ||
      /\b(?:type\s*karala|text\s*message|type\s*karapu)\b/i.test(text) ||
      /voice\s*message\s*epa/i.test(text) ||
      /වොයිස්.*එපා/i.test(text) ||
      /ටයිප්.*එවන්න/i.test(text) ||
      /peen[nd]a|පේන්න/i.test(text) ||
      messageText.includes("කාලසටහන") ||
      messageText.includes("Timetable") ||
      messageText.includes("දින චර්යාව");

    if (!isExplicitlyNoVoice && (msg.isVoiceNote || /\b(?:voice|audio|katha|sound)\b/i.test(text))) {
      generateSinhalaTTS(messageText, undefined, { isMom: isMomSender })
        .then(async (audioBuf) => {
          if (audioBuf) {
            await sendEvolutionWhatsAppVoice({
              to: senderNumber,
              audioBuffer: audioBuf,
            });
          }
        })
        .catch((err) => console.warn("[Voice Reply Dispatch Error]", err?.message || err));
    }
  };

  // -------------------------------------------------------------
  // FAST-PATH 1: Explicit Menu & Help
  // -------------------------------------------------------------
  if (lower === "help" || lower === "menu" || lower === "commands" || lower === "?") {
    const helpMsg = generateFriendlyAssistantResponse(text, isMomSender ? "Mom" : (user?.full_name || (isDad ? "Dad" : "User")));
    await sendAssistantReply(helpMsg);
    return { handled: true, replyText: helpMsg };
  }

  // -------------------------------------------------------------
  // FAST-PATH 2: Strict Status Queries ("passes", "unpaid")
  // -------------------------------------------------------------
  if (lower === "passes" || lower === "all passes" || lower === "pass history") {
    const passesReply = await processGeneralTransportQuery("passes");
    if (passesReply) {
      await sendAssistantReply(passesReply);
      return { handled: true, replyText: passesReply };
    }
  }

  if (lower === "unpaid" || lower === "pending bills" || lower === "unbilled") {
    const unpaidReply = await processGeneralTransportQuery("unpaid");
    if (unpaidReply) {
      await sendAssistantReply(unpaidReply);
      return { handled: true, replyText: unpaidReply };
    }
  }

  // -------------------------------------------------------------
  // FAST-PATH 3: Strict Single-Token PO or Ref Query ("ref 19", "po 6530010449")
  // Guards against Sri Lankan phone numbers being falsely treated as POs!
  // -------------------------------------------------------------
  const singleRefMatch = text.trim().match(/^(?:ref\s*#?\s*)(\d{1,4})$/i);
  const singlePoMatch = text.trim().match(/^(?:po\s*#?\s*)([A-Za-z0-9_-]{4,20})$/i);
  if (singleRefMatch || singlePoMatch) {
    const poCandidate = singlePoMatch ? singlePoMatch[1] : null;
    const isPhone =
      poCandidate &&
      (poCandidate.startsWith("07") ||
        poCandidate.startsWith("011") ||
        poCandidate.startsWith("94") ||
        (poCandidate.length === 10 && poCandidate.startsWith("0")));
    if (!isPhone) {
      const qReply = await processGeneralTransportQuery(text.trim());
      if (qReply) {
        await sendAssistantReply(qReply);
        return { handled: true, replyText: qReply };
      }
    }
  }

  // -------------------------------------------------------------
  // FAST-PATH 3B: Change/Update Vehicle Number on Chithila Invoice / Trip Hire
  // e.g. "lorry eka 4239 karanna", "vehicle eka 4239 karanna", "change vehicle number to 4239",
  // "lorry eka 4239 karala invoice eka aye ewanna", "vehicle number 4239 karala invoice hadanna"
  // -------------------------------------------------------------
  const isVehicleChangeRequest =
    (lower.includes("vehicle") || lower.includes("lorry") || lower.includes("wahane") || lower.includes("plate")) &&
    (lower.includes("change") || lower.includes("karanna") || lower.includes("wenas") || lower.includes("update") || lower.includes("maru") || lower.includes("danna")) &&
    Boolean(resolveChithilaVehicleNumber(text));

  if (isVehicleChangeRequest) {
    const newVehicle = resolveChithilaVehicleNumber(text);
    if (newVehicle) {
      const specifiedRef = resolveTransportRefNumber(text);
      const hires = await listTripHires("ALL").catch(() => []);
      let targetHire = null;
      if (specifiedRef) {
        targetHire = hires.find((h) => doesTransportRefMatch(h.transport_ref_no, specifiedRef));
      }
      if (!targetHire && hires.length > 0) {
        targetHire = hires[0]; // Most recent trip hire
      }

      if (targetHire) {
        await updateTripHire(targetHire.id, { vehicle_no: newVehicle }).catch((err) => console.warn("[Update Hire Vehicle]", err));

        const targetRef = targetHire.transport_ref_no || (await getNextTransportRefSuggestion()).refNo;
        const cust = targetHire.shipper || "MAS Holdings";
        const startP = targetHire.transport_from || "BIA";
        const dest = targetHire.transport_to || "Biyagama";
        const amt = targetHire.transport_charge || 45000;

        const chithilaInvResult = await generateChithilaTransportInvoicePdf({
          customerName: cust,
          refNo: targetRef,
          vehicleNo: newVehicle,
          vehicleType: "Container 40 ft",
          startingPoint: startP,
          destination: dest,
          totalLkr: amt,
        });

        await syncChithilaInvoiceToPortal({
          invoiceNo: chithilaInvResult.invoiceNo,
          refNo: targetRef,
          customerName: cust,
          vehicleType: "Container 40 ft",
          vehicleNo: newVehicle,
          startingPoint: startP,
          destination: dest,
          totalLkr: amt,
          fileName: chithilaInvResult.fileName,
        }).catch((err) => console.error("[Vehicle Change Sync Error]", err));

        await sendEvolutionMedia({
          to: senderNumber,
          mediaBuffer: chithilaInvResult.pdfBuffer,
          fileName: chithilaInvResult.fileName,
          caption: `🚚 *Updated Chithila Transport Invoice* — Vehicle changed to *${newVehicle}* | Ref: ${targetRef}`,
          mimeType: "application/pdf",
        });

        const reply =
          `🚚 *Vehicle Number Updated & Invoice Re-issued!*\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `• *Ref No:* ${targetRef}\n` +
          `• *Invoice No:* ${chithilaInvResult.invoiceNo}\n` +
          `• *Customer:* ${cust}\n` +
          `• *New Vehicle:* ${newVehicle}\n` +
          `• *Route:* ${startP} ➔ ${dest}\n` +
          `• *Amount:* LKR ${amt.toLocaleString("en-US")}\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `Updated Invoice PDF with lorry *${newVehicle}* sent directly above!`;

        await sendAssistantReply(reply);
        return { handled: true, replyText: reply, sentMedia: true };
      }
    }
  }

  // -------------------------------------------------------------
  // FAST-PATH 3C: Timetable / Daily Routine Inquiries & Triggers
  // e.g. "ko timetable eka", "mata peenna timetable eka ewannako", "timetable ekak hadala denna",
  // "mage wada", "මගේ වැඩ", "කාලසටහන", "Mama me gedara amma. Mata timetable ekak hadaganna ona...",
  // "sanduda indan sikurada wenakan hadala denna"
  // -------------------------------------------------------------
  const isAmmaContext =
    isMomSender ||
    /amma|අම්මා|gedara\s*amma|මම\s*මේ\s*ගෙදර\s*අම්මා|interval|redi\s*hodanna|washing\s*machine|mahanna|uyaganna/i.test(text);

  const isTimetableQuery =
    /(?:ko\s*(?:ithin\s*)?(?:mata\s*)?(?:peen[nd]a\s*)?.*(?:time\s*table|timetable)|(?:time\s*table|timetable)\s*(?:ekak\s*)?(?:widihata|widiyata)|peen[nd]a\s*(?:time\s*table|timetable)|school\s*timetable)/i.test(lower) ||
    ((/timetable|time\s*table|schedule|routine|කාලසටහන/i.test(lower)) && (/hadanna|hadala|ona|ewanna|evanna|peenna|pennanna|ko|denna|balanna|බලන්න|හදන්න|දෙන්න|එවන්න|view|show|send/i.test(lower))) ||
    lower === "mage wada" ||
    lower === "මගේ වැඩ" ||
    /මම\s*මේ\s*ගෙදර\s*අම්මා/i.test(text) ||
    /mama\s*me\s*gedara\s*amma/i.test(lower);

  if (isTimetableQuery) {
    if (isAmmaContext) {
      const ammiTimetable = getAmmiDefaultTimetable("admin");
      await saveUserTimetable(ammiTimetable).catch(() => {});
      const reply = formatTimetableForWhatsApp(ammiTimetable);
      await sendAssistantReply(reply);
      return { handled: true, replyText: reply };
    } else {
      const chithilaTimetable = getChithilaDefaultTimetable("admin");
      await saveUserTimetable(chithilaTimetable).catch(() => {});
      const reply = formatTimetableForWhatsApp(chithilaTimetable);
      await sendAssistantReply(reply);
      return { handled: true, replyText: reply };
    }
  }

  // =============================================================
  // PRIMARY INTENT ROUTER: AI MODEL AHEAD (Gemini / OpenRouter)
  // Handles Sinhala, Singlish, English, voice notes, casual chats,
  // passes, driver memory, Seranex suite, family finances & Memorae features.
  // =============================================================
  const settings = await getCompanySettings().catch(() => null);
  let aiResult = null;
  try {
    aiResult = await parseAssistantBrainIntentWithAI({
      text,
      senderName: isMomSender ? "Mom" : (user?.full_name || (isDad ? "Dad" : "User")),
      isDad,
      isMom: isMomSender,
      model: settings?.openrouter_model,
    });
    console.log(`[WA AI Brain Result] Action: ${aiResult?.action}, items: ${aiResult?.items?.length}, reason: ${aiResult?.reason}`);
  } catch (err) {
    console.warn("[WA AI Brain Execution Exception]", err);
  }

  // -------------------------------------------------------------
  // MEDIA / DOCUMENT / RECEIPT DISPATCH INTERCEPTOR
  // Handles user asking for stored receipts, documents, or photos:
  // "give it as a document", "receipt eka ewanna", "document eka ewanna",
  // "image eka ewanna", "send me the receipt as a document", etc.
  // -------------------------------------------------------------
  const isAsDocRequested =
    /(?:as\s*a?\s*document|document\s*(?:ekak\s*)?(?:widiyata|widihata|vidiyata|vidihata|washayen|lesa)|doc\s*widiyata|ලෙස\s*එවන්න)/i.test(text);

  const isMediaRetrievalRequest =
    isAsDocRequested ||
    /(?:send|give|show|get|ewanna|evanna|danna|deepan|denna|pennanna|balanna)\s+.*(?:receipt|resit|bill|document|doc|pdf|image|photo|pic|chalan|invoice)\b/i.test(text) ||
    /(?:receipt|resit|bill|document|doc|pdf|image|photo|pic|chalan|invoice)\s+.*(?:ewanna|evanna|danna|deepan|denna|pennanna|send|give|show|get)\b/i.test(text) ||
    /(?:රිසිට්|ඩොකියුමන්ට්|බිල්|පොටෝ|පින්තූර)/i.test(text);

  const isPoSpecificDoc = /(?:ref\s*#?\s*\d+|po\s*#?\s*[A-Za-z0-9_-]+)/i.test(text);

  if (!isPoSpecificDoc && (isMediaRetrievalRequest || (aiResult?.action === "RECALL" && /(?:receipt|resit|bill|document|doc|pdf|image|photo|pic|chalan|invoice)/i.test(text)))) {
    let targetType: "DOCUMENT" | "IMAGE" | "RECEIPT" | "ANY" = "ANY";
    if (/(?:receipt|resit|bill|chalan|රිසිට්|බිල්)/i.test(text)) {
      targetType = "RECEIPT";
    } else if (/(?:document|doc|pdf|ඩොකියුමන්ට්)/i.test(text) || isAsDocRequested) {
      targetType = "DOCUMENT";
    } else if (/(?:image|photo|pic|පොටෝ|පින්තූර)/i.test(text)) {
      targetType = "IMAGE";
    }

    try {
      const mediaMemory = await findLatestMemoryWithMedia({
        ownerId: senderNumber,
        type: targetType,
        query: aiResult?.params?.recallQuery || text,
      });

      if (mediaMemory && mediaMemory.media_path) {
        const fileBuffer = await readStoredFile(mediaMemory.media_path);
        if (fileBuffer && fileBuffer.length > 0) {
          const storedFileName =
            (mediaMemory.extracted_metadata?.fileName as string) ||
            mediaMemory.media_path.split("/").pop() ||
            (targetType === "RECEIPT" ? "receipt.pdf" : targetType === "IMAGE" ? "photo.jpg" : "document.pdf");

          let mimeType = (mediaMemory.extracted_metadata?.mimeType as string) || "";
          if (isAsDocRequested) {
            // Uncompressed document delivery as requested by user
            if (!mimeType || mimeType.startsWith("image/")) {
              mimeType = "application/pdf";
            }
          } else if (!mimeType) {
            if (storedFileName.endsWith(".pdf")) mimeType = "application/pdf";
            else if (storedFileName.endsWith(".png")) mimeType = "image/png";
            else if (storedFileName.endsWith(".jpg") || storedFileName.endsWith(".jpeg")) mimeType = "image/jpeg";
            else mimeType = targetType === "IMAGE" ? "image/jpeg" : "application/pdf";
          }

          const caption = `📄 Here is your stored ${targetType === "RECEIPT" ? "receipt" : targetType === "DOCUMENT" ? "document" : "media"}: *${storedFileName}*`;

          const sendMediaRes = await sendEvolutionMedia({
            to: senderNumber,
            mediaBuffer: fileBuffer,
            fileName: storedFileName,
            caption,
            mimeType,
          });

          if (sendMediaRes.ok) {
            const confirmReply = isAsDocRequested
              ? `📄 ඔයා ඉල්ලපු document එක මම document එකක් විදියට WhatsApp එකට එව්වා! ✨ (Here is your file as an uncompressed document)`
              : `📄 ඔයා ඉල්ලපු ${targetType === "RECEIPT" ? "receipt එක" : targetType === "DOCUMENT" ? "document එක" : "file එක"} මම මෙතනට එව්වා! ✨`;
            await sendAssistantReply(confirmReply);
            return { handled: true, replyText: confirmReply, sentMedia: true };
          }
        }
      }
    } catch (mediaErr) {
      console.warn("[Media Recall Dispatch Error]", mediaErr);
    }
  }

  if (aiResult && aiResult.action !== "UNKNOWN") {
    // A. Pass Creation via AI
    if (aiResult.action === "CREATE_PASS") {
      const p = aiResult.params;
      let driverName = p.driverName?.trim() || "";
      let driverNic = p.driverNic?.trim() || "";
      let driverPhone = p.driverPhone?.trim() || "";
      let vehicleNo = p.vehicleNumber?.trim() || "";
      const visitDate = parseRelativeDate(p.visitDate || "today");

      // Regex fallbacks if AI missed any parameter from raw text
      if (!driverNic) {
        const nicM = text.match(/\b([0-9]{9}[vVxX]|[0-9]{12})\b/);
        if (nicM) driverNic = nicM[1].toUpperCase();
      }
      if (!driverPhone) {
        const phM = text.match(/\b(07\d{8}|947\d{8}|\+947\d{8})\b/);
        if (phM) driverPhone = phM[1];
      }
      if (!vehicleNo) {
        const vehExplicit = text.match(/(?:from\s+lorry|lorry|vehicle|truck|wahane)\s*[:=\-]?\s*([a-zA-Z0-9\s\-]+?)(?:,|\n|\.|\bfor\b|\bdate\b|\btoday\b|\bheta\b|$)/i);
        const vehDigitsM = (vehExplicit ? vehExplicit[1] : text).match(/\b(?:wp\s*)?(?:[a-z]{1,3}\s*[-]?\s*)?(\d{4})\b/i);
        if (vehDigitsM) {
          vehicleNo = `WP PP - ${vehDigitsM[1]}`;
        }
      }
      if (!driverName) {
        const nameM =
          text.match(/(?:pass\s+(?:for|to)|send\s+(?:a\s+)?pass\s+for|make\s+(?:a\s+)?pass\s+for)\s+([a-zA-Z\.\s]{2,20})(?:\s+from|\s+lorry|\s+vehicle|,|\.|\n|$)/i) ||
          text.match(/([a-zA-Z\.\s]{2,20})\s+(?:ta|ge)\s+pass/i);
        if (nameM && !nameM[1].toLowerCase().includes("ekak") && !nameM[1].toLowerCase().includes("pass")) {
          driverName = nameM[1].trim();
        }
      }

      // Format vehicle nicely (e.g. 4239 -> WP PP - 4239)
      if (vehicleNo && !vehicleNo.toUpperCase().startsWith("WP")) {
        const dMatch = vehicleNo.match(/\b(\d{4})\b/);
        if (dMatch) vehicleNo = `WP PP - ${dMatch[1]}`;
      }

      // 1. Check Driver Memory profile (airforce_driver_profiles)
      if (driverName) {
        const savedProfile = await findAirforceDriverProfile(driverName);
        if (savedProfile) {
          if (!driverNic) driverNic = savedProfile.driver_id_card;
          if (!driverPhone && savedProfile.driver_phone) driverPhone = savedProfile.driver_phone;

          // If the user specified a vehicle in THIS message, respect it and update saved profile default!
          if (vehicleNo && savedProfile.id) {
            upsertAirforceDriverProfile({
              driver_name: savedProfile.driver_name || driverName,
              nickname: savedProfile.nickname || driverName.split(/\s+/)[0],
              driver_id_card: driverNic,
              driver_phone: driverPhone,
              default_vehicle: vehicleNo,
            }).catch((err) => console.warn("[Update Driver Vehicle]", err));
          } else if (!vehicleNo && savedProfile.default_vehicle) {
            vehicleNo = savedProfile.default_vehicle;
          }
          if (savedProfile.driver_name && savedProfile.driver_name.length > driverName.length && !driverName.includes(" ")) {
            driverName = savedProfile.driver_name;
          }
        }
      }

      // 2. Check portal users with role DRIVER
      if (!driverNic || !driverPhone || !vehicleNo) {
        const drivers = await listUsers("DRIVER");
        const matchedDriver = driverName
          ? drivers.find((d) => (d.full_name || d.username).toLowerCase().includes(driverName.toLowerCase()))
          : null;
        if (matchedDriver) {
          if (!driverName) driverName = matchedDriver.full_name || matchedDriver.username;
          if (!driverNic) driverNic = matchedDriver.id_card || matchedDriver.nic_number || "";
          if (!driverPhone) driverPhone = matchedDriver.phone || "";
          if (!vehicleNo && matchedDriver.assigned_vehicle) {
            const rawVeh = matchedDriver.assigned_vehicle.trim();
            vehicleNo = rawVeh.toUpperCase().startsWith("WP")
              ? rawVeh.toUpperCase()
              : `WP PP - ${rawVeh.replace(/\D/g, "")}`;
          }
        }
      }

      // 3. Sensible defaults if still unprovided
      if (!driverName) driverName = "Driver";
      if (!driverNic) {
        const askNic =
          `⚠️ Driver *${driverName}* ගේ NIC (හැඳුනුම්පත් අංකය) එක database එකේ හමු නොවුණි.\n\n` +
          `කරුණාකර ${driverName} ගේ NIC එක ඇතුළත් කරන්න:\n` +
          `_උදා: Pass for ${driverName}, NIC 199012345678, lorry ${vehicleNo ? vehicleNo.slice(-4) : "8993"}_\n\n` +
          `එවිට මම මේ විස්තර ස්ථිරවම මතක තබා ගෙන pass එක එවන්නෙමි! 🚀`;
        await sendEvolutionWhatsApp({ to: senderNumber, message: askNic });
        return { handled: true, replyText: askNic };
      }
      if (!vehicleNo) vehicleNo = "WP PP - 8993";
      if (!driverPhone) driverPhone = senderNumber;

      // Auto-save or update profile for future 1-word pass creations
      await upsertAirforceDriverProfile({
        driver_name: driverName,
        nickname: p.driverName?.trim() || driverName.split(/\s+/)[0] || driverName,
        driver_id_card: driverNic,
        driver_phone: driverPhone,
        default_vehicle: vehicleNo,
      }).catch((err) => console.warn("[Driver Memory Upsert Note]", err));

      return handleImmediatePassGeneration({
        senderNumber,
        user,
        isDad,
        driverName,
        driverIdCard: driverNic,
        vehicleNumber: vehicleNo.toUpperCase(),
        driverPhone,
        visitDate,
        rawText: text,
      });
    }

    // A2. Save Driver Profile into Memory
    if (aiResult.action === "SAVE_DRIVER") {
      const p = aiResult.params;
      let driverName = p.driverName || p.nickname || "";
      let nic = p.driverNic || "";
      let phone = p.driverPhone || null;
      let vehicle = p.defaultVehicle || p.vehicleNumber || null;

      // Regex fallbacks if AI missed any driver field
      if (!nic) {
        const nicM = text.match(/\b([0-9]{9}[vVxX]|[0-9]{12})\b/);
        if (nicM) nic = nicM[1].toUpperCase();
      }
      if (!phone) {
        const phM = text.match(/\b(07\d{8}|947\d{8}|\+947\d{8})\b/);
        if (phM) phone = phM[1];
      }
      if (!vehicle) {
        const vehM = text.match(/(?:lorry|vehicle|truck|wahane)\s*[:=\-]?\s*([0-9]{4}|[a-zA-Z0-9\s\-]{4,15})/i) ||
                     text.match(/\b(?:wp\s*)?(?:[a-z]{1,3}\s*[-]?\s*)?(\d{4})\b/i);
        if (vehM) {
          const digits = (vehM[1].match(/\d{4}/) || [vehM[1]])[0];
          vehicle = `WP PP - ${digits}`;
        }
      }
      if (!driverName) {
        const nameM = text.match(/(?:driver|nama|name|save)\s*[:=\-]?\s*([a-zA-Z\.\s]{2,20})(?:,|\n|\.|\bnic\b|\bphone\b|\blorry\b|$)/i);
        if (nameM) {
          driverName = nameM[1].trim();
        } else {
          const words = text
            .split(/[\s,:\-]+/)
            .filter(
              (w) =>
                /^[a-zA-Z]{3,15}$/.test(w) &&
                !["save", "driver", "phone", "lorry", "vehicle", "details", "wisthara", "nic", "karanna", "kenek", "aluth", "danna"].includes(w.toLowerCase())
            );
          if (words.length > 0) driverName = words[0];
        }
      }
      if (!driverName) driverName = "Driver";

      if (vehicle && !vehicle.toUpperCase().startsWith("WP")) {
        const dMatch = vehicle.match(/\b(\d{4})\b/);
        if (dMatch) vehicle = `WP PP - ${dMatch[1]}`;
      }
      const nickname = p.nickname || driverName.split(/\s+/)[0] || driverName;

      if (!nic) {
        const askNic = `⚠️ Driver *${driverName}* ගේ NIC (හැඳුනුම්පත් අංකය) එක සඳහන් කරන්න. (උදා: _Save driver ${driverName}: NIC 199012345678, phone 0716021133, lorry 8993_)`;
        await sendEvolutionWhatsApp({ to: senderNumber, message: askNic });
        return { handled: true, replyText: askNic };
      }

      const saved = await upsertAirforceDriverProfile({
        driver_name: driverName,
        nickname,
        driver_id_card: nic,
        driver_phone: phone,
        default_vehicle: vehicle || "WP PP - 8993",
        notes: `Saved via WhatsApp by ${user?.full_name || senderNumber}`,
      });

      const reply =
        `✅ *Driver Profile Saved Successfully!*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `👤 *Driver:* ${saved.driver_name}\n` +
        `🔖 *Nickname / Short:* ${saved.nickname}\n` +
        `🪪 *NIC Number:* ${saved.driver_id_card}\n` +
        `📱 *Phone:* ${saved.driver_phone || "N/A"}\n` +
        `🚛 *Default Vehicle:* ${saved.default_vehicle || "WP PP - 8993"}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `දැන් ඔයාට:\n` +
        `• "_Pass for ${saved.nickname} tomorrow_"\n` +
        `• "_Send a pass for ${saved.nickname} from lorry ${saved.default_vehicle ? saved.default_vehicle.slice(-4) : "8993"}_\n` +
        `• "_${saved.nickname} ta pass ekak danna heta_"\n` +
        `කියලා කෙලින්ම pass එකක් හදන්න පුළුවන්! 🚀`;

      await sendAssistantReply(reply);
      return { handled: true, replyText: reply };
    }

    // A3. Seranex / CellX Project Proposal via AI
    if (aiResult.action === "SERANEX_PROPOSAL") {
      const p = aiResult.params;
      let clientName = p.clientName || p.customer || "";
      let projectTitle = p.projectTitle || "";
      let totalAmount = p.totalLkr || 0;

      // Fallback extraction from raw text
      if (!totalAmount) {
        const amtM = text.match(/(?:rs\.?|lkr|price|amount|total|fee)?\s*[:=\-]?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?|[0-9]{4,8})\s*(?:rs\.?|lkr)?/i);
        if (amtM) totalAmount = parseFloat(amtM[1].replace(/,/g, "")) || 0;
      }
      if (!clientName) {
        const clientM = text.match(/(?:client|customer|company|to|for)\s*[:=\-]?\s*([a-zA-Z0-9\s\.\&]+?)(?:,|\n|\.|\bproject\b|\bamount\b|\brs\b|\blkr\b|$)/i);
        if (clientM) clientName = clientM[1].trim();
      }
      if (!projectTitle) {
        const projM = text.match(/(?:project|title)\s*[:=\-]?\s*([a-zA-Z0-9\s\.\&]+?)(?:,|\n|\.|\bprice\b|\bamount\b|\bclient\b|\btotal\b|$)/i);
        if (projM) projectTitle = projM[1].trim();
      }

      // If the user simply asks to create a proposal without specific project details,
      // proactively ask clarifying interview questions in easy-to-understand English!
      const isGeneralInquiry =
        p.needsQuestions === true ||
        !clientName ||
        clientName.toLowerCase() === "valued client" ||
        ((!p.projectTitle || p.projectTitle.toLowerCase().includes("digital solution")) && !p.itemsList?.length && !totalAmount) ||
        /^(?:cellx|seranex|srx|ceylex)?\s*(?:eke\s*)?(?:project\s*)?proposal\s*(?:ekak)?\s*(?:hadanna|danna|oni|ona|make|create|generate)?$/i.test(text.trim());

      if (isGeneralInquiry) {
        const questionnaire =
          `🚀 *Seranex Project Proposal Discovery*\n` +
          `━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n` +
          `I'd love to craft a comprehensive, professional project proposal for you in clear, easy-to-understand English! 📄✨\n\n` +
          `To make sure the proposal is detailed, accurate, and tailored specifically to your client's project, could you please share:\n\n` +
          `1️⃣ *Client / Business Name:* (e.g. Welcome Ceylon Tours, Apex Logistics)\n` +
          `2️⃣ *Project Goal & Scope:* (What are we building? e.g. Tour booking portal, E-commerce store, Mobile app, AI customer agent)\n` +
          `3️⃣ *Key Features & Modules Needed:* (e.g. Direct WhatsApp booking, Online card payments, Admin dashboard, Customer reviews)\n` +
          `4️⃣ *Estimated Budget / Price Breakdown:* (e.g. Total LKR 120,000 or itemized: Design LKR 40k, Development LKR 60k, Hosting & Domain LKR 20k)\n` +
          `5️⃣ *Target Delivery Timeline:* (e.g. 2 to 3 weeks, 1 month)\n\n` +
          `💡 *Tip:* You can type short points or send a quick voice note with these details, and I will generate the complete, beautifully detailed 2-page Seranex Proposal PDF ready for client presentation!`;

        await sendAssistantReply(questionnaire);
        return { handled: true, replyText: questionnaire };
      }

      clientName = clientName || "Valued Client";
      projectTitle = projectTitle || "Custom Web & Digital Solution Platform";
      totalAmount = totalAmount || 85000;

      // Base default modules written in clear, accessible, professional English
      let projectGoal =
        p.projectGoal ||
        `Custom digital platform and software engineering solution engineered for ${clientName} to automate customer engagement, streamline operations, and drive business growth.`;

      let whatWeWillBuild: BuildModule[] = [
        {
          code: "A",
          title: "Custom Responsive Design & Modern UI/UX",
          description: `A uniquely crafted, high-performance interface built specifically for ${clientName} that works seamlessly across smartphones, tablets, and desktop computers.`,
          bullets: [
            "Tailormade brand identity with modern visual layouts",
            "100% responsive design optimized for mobile and desktop users",
            "Intuitive navigation for effortless customer conversion",
          ],
        },
        {
          code: "B",
          title: "Core Functionality & Business Automation Engine",
          description: `Engineered core systems for ${projectTitle}, including real-time communication, automated workflows, and streamlined data processing.`,
          bullets: [
            "Direct customer inquiries via WhatsApp and email integrations",
            "Automated order, inquiry, or booking tracking workflows",
            "Secure administrative dashboard for effortless management",
          ],
        },
        {
          code: "C",
          title: "Cloud Infrastructure, High Speed & SSL Security",
          description: "Enterprise-grade cloud hosting configuration with continuous uptime, blazing-fast load speeds, and comprehensive SSL encryption.",
          bullets: [
            "Complimentary 256-bit SSL certificate padlock encryption",
            "High-speed content delivery network (CDN) for fast global loading",
            "Automated cloud backup protection against data loss",
          ],
        },
        {
          code: "D",
          title: "Search Engine Optimization (SEO) & Live Handover",
          description: "Essential search engine optimization and analytics setup to ensure maximum visibility on Google search and smooth team onboarding.",
          bullets: [
            "Google Search Console sitemap indexing & SEO metadata setup",
            "Integrated performance analytics to monitor visitor activity",
            "Comprehensive live staff training and complete source code handover",
          ],
        },
      ];

      let projectSteps: ProjectStep[] = [
        { step: 1, text: "Requirement Analysis, Technical Architecture & Visual Blueprint" },
        { step: 2, text: "Platform Development, Database Engineering & API Integrations" },
        { step: 3, text: "Rigorous Quality Assurance, Speed Optimization & Staging Review" },
        { step: 4, text: "Production Cloud Deployment, Domain Launch & Staff Handover" },
      ];

      let priceBreakdown: PriceItem[] =
        p.itemsList && p.itemsList.length > 0
          ? p.itemsList.map((item) => ({
              service: item.description,
              amount_lkr: item.amount,
            }))
          : [
              {
                service: `${projectTitle} - Core Engineering & Architecture`,
                description: "Full end-to-end development, backend logic, and responsive UI",
                amount_lkr: Math.round(totalAmount * 0.65),
              },
              {
                service: "Cloud Setup, Integrations & Security",
                description: "Cloud hosting configuration, SSL security, and API integrations",
                amount_lkr: Math.round(totalAmount * 0.2),
              },
              {
                service: "Testing, SEO Setup & Deployment Handover",
                description: "Speed audits, search indexing, and final production rollout",
                amount_lkr: totalAmount - Math.round(totalAmount * 0.65) - Math.round(totalAmount * 0.2),
              },
            ];

      // Dynamic synthesis: Generate hyper-detailed, tailored content in easy-to-understand English
      try {
        const synthPrompt = `You are the Lead Solutions Architect at Seranex Digital Agency (seranex.org).
Create an exceptionally detailed, clear, and easy-to-understand 2-page project proposal for:
Client: ${clientName}
Project: ${projectTitle}
User Brief: ${text}
Total Budget: LKR ${totalAmount}

CRITICAL RULES:
1. Write in crystal-clear, accessible, professional English that any client or business owner can easily understand (no confusing jargon).
2. Provide a compelling 2-3 sentence project goal explaining what is built and the direct business benefits for ${clientName}.
3. Provide EXACTLY 4 comprehensive, project-specific build modules (A, B, C, D):
   - Module A: Custom Mobile-Friendly UI/UX Design & Branding
   - Module B: Core System Engineering & Feature Modules (tailored specifically to ${projectTitle})
   - Module C: Cloud Hosting, Data Security & Integrations
   - Module D: SEO, Analytics & Live Handover
   Each module MUST have:
   - "code": "A" | "B" | "C" | "D"
   - "title": string
   - "description": 1-2 clear sentences in simple English explaining what this module delivers
   - "bullets": array of 2-3 specific bullet points describing key features or deliverables
4. Provide EXACTLY 4 actionable project steps:
   - Step 1: Discovery & Architecture Blueprint
   - Step 2: Core Platform Development
   - Step 3: Quality Testing & Staging Review
   - Step 4: Final Launch & Handover
5. Provide 2-4 itemized pricing breakdown items summing to exactly ${totalAmount} LKR.

Return ONLY valid JSON matching this schema:
{
  "projectGoal": "string",
  "whatWeWillBuild": [
    { "code": "A", "title": "...", "description": "...", "bullets": ["...", "..."] },
    { "code": "B", "title": "...", "description": "...", "bullets": ["...", "..."] },
    { "code": "C", "title": "...", "description": "...", "bullets": ["...", "..."] },
    { "code": "D", "title": "...", "description": "...", "bullets": ["...", "..."] }
  ],
  "projectSteps": [
    { "step": 1, "text": "..." },
    { "step": 2, "text": "..." },
    { "step": 3, "text": "..." },
    { "step": 4, "text": "..." }
  ],
  "priceBreakdown": [
    { "service": "string", "amount_lkr": 0 }
  ]
}`;

        const aiCompletion = await openRouterService.createChatCompletion({
          messages: [{ role: "user", content: synthPrompt }],
          temperature: 0.2,
          maxTokens: 1200,
        });

        const raw = aiCompletion.message.content || "";
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          if (parsed.projectGoal && typeof parsed.projectGoal === "string") {
            projectGoal = parsed.projectGoal;
          }
          if (Array.isArray(parsed.whatWeWillBuild) && parsed.whatWeWillBuild.length > 0) {
            whatWeWillBuild = parsed.whatWeWillBuild;
          }
          if (Array.isArray(parsed.projectSteps) && parsed.projectSteps.length > 0) {
            projectSteps = parsed.projectSteps;
          }
          if ((!p.itemsList || p.itemsList.length === 0) && Array.isArray(parsed.priceBreakdown) && parsed.priceBreakdown.length > 0) {
            priceBreakdown = parsed.priceBreakdown;
          }
        }
      } catch (synthErr) {
        console.warn("[Seranex Proposal Synthesis] Using rich fallback details:", synthErr);
      }

      const proposalResult = await generateSeranexProposalPdf({
        clientName,
        documentTitle: "PROJECT PROPOSAL",
        projectGoal,
        whatWeWillBuild,
        projectSteps,
        priceBreakdown,
        totalLkr: totalAmount,
      });

      await saveStoredFile({
        folder: "proposals",
        poNumber: proposalResult.refNumber,
        fileName: proposalResult.fileName,
        buffer: proposalResult.pdfBuffer,
        contentType: "application/pdf",
      });

      await logAudit({
        actor_id: user?.id || senderNumber,
        actor_name: user?.full_name || (isDad ? "Dad" : "WhatsApp"),
        action: "CREATE_PROPOSAL",
        target_type: "PROPOSAL",
        target_id: proposalResult.refNumber,
        metadata: { client: clientName, total: totalAmount, ref: proposalResult.refNumber },
        channel: "WHATSAPP",
      });

      await sendEvolutionMedia({
        to: senderNumber,
        mediaBuffer: proposalResult.pdfBuffer,
        fileName: proposalResult.fileName,
        caption: `📄 *Seranex Project Proposal*\nRef: *${proposalResult.refNumber}*\nClient: *${clientName}*\nTotal: LKR ${totalAmount.toLocaleString("en-US")}`,
        mimeType: "application/pdf",
      });

      const reply =
        `🚀 *Seranex Proposal Generated!*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• *Ref:* ${proposalResult.refNumber}\n` +
        `• *Client:* ${clientName}\n` +
        `• *Project:* ${projectTitle}\n` +
        `• *Total Price:* LKR ${totalAmount.toLocaleString("en-US")}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `PDF proposal sent directly above!`;

      await sendAssistantReply(reply);
      return { handled: true, replyText: reply, sentMedia: true };
    }

    // A4. Seranex / CellX Receipt via AI
    if (aiResult.action === "SERANEX_RECEIPT") {
      const p = aiResult.params;
      let clientName = p.clientName || p.customer || "";
      let totalAmount = p.totalLkr || 0;
      let projectTitle = p.projectTitle || "";

      // Fallback extraction from raw text
      if (!totalAmount) {
        const amtM = text.match(/(?:rs\.?|lkr|price|amount|total|fee)?\s*[:=\-]?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?|[0-9]{4,8})\s*(?:rs\.?|lkr)?/i);
        if (amtM) totalAmount = parseFloat(amtM[1].replace(/,/g, "")) || 0;
      }
      if (!clientName) {
        const clientM = text.match(/(?:client|customer|company|to|from|for)\s*[:=\-]?\s*([a-zA-Z0-9\s\.\&]+?)(?:,|\n|\.|\bproject\b|\bamount\b|\brs\b|\blkr\b|$)/i);
        if (clientM) clientName = clientM[1].trim();
      }

      clientName = clientName || "Valued Client";
      totalAmount = totalAmount || 50000;
      projectTitle = projectTitle || "Digital Software & Cloud Solution";

      const receiptResult = await generateSeranexReceiptPdf({
        clientName,
        clientCompany: p.clientCompany || clientName,
        clientEmail: p.clientEmail || undefined,
        currency: (p.currency as "LKR" | "USD") || "LKR",
        serviceDescription: `Payment received for ${projectTitle}`,
        total: totalAmount,
        paymentMethod: (p as any).paymentMethod || "Bank Transfer / Cash Settlement",
      });

      await sendEvolutionMedia({
        to: senderNumber,
        mediaBuffer: receiptResult.pdfBuffer,
        fileName: receiptResult.fileName,
        caption: `🧾 *Official Receipt* — No: ${receiptResult.receiptNo} | ${clientName} | LKR ${totalAmount.toLocaleString("en-US")}`,
        mimeType: "application/pdf",
      });

      const reply =
        `🧾 *Official Receipt Dispatched!*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• *Receipt No:* ${receiptResult.receiptNo}\n` +
        `• *Client:* ${clientName}\n` +
        `• *Amount:* LKR ${totalAmount.toLocaleString("en-US")}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `Official 1-Page PDF Receipt sent directly above!`;

      await sendAssistantReply(reply);
      return { handled: true, replyText: reply, sentMedia: true };
    }

    // A5. Seranex / CellX IT Invoice via AI
    if (aiResult.action === "SERANEX_INVOICE") {
      const p = aiResult.params;
      let clientName = p.clientName || p.customer || "";
      let clientCompany = p.clientCompany || clientName;
      let totalAmount = p.totalLkr || 0;
      let projectTitle = p.projectTitle || "";
      const currency = (p.currency as "LKR" | "USD") || "LKR";

      // Fallback extraction from raw text
      if (!totalAmount) {
        const amtM = text.match(/(?:rs\.?|lkr|price|amount|total|fee)?\s*[:=\-]?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?|[0-9]{4,8})\s*(?:rs\.?|lkr)?/i);
        if (amtM) totalAmount = parseFloat(amtM[1].replace(/,/g, "")) || 0;
      }
      if (!clientName) {
        const clientM = text.match(/(?:client|customer|company|to|for)\s*[:=\-]?\s*([a-zA-Z0-9\s\.\&]+?)(?:,|\n|\.|\bproject\b|\bamount\b|\brs\b|\blkr\b|$)/i);
        if (clientM) clientName = clientM[1].trim();
      }

      clientName = clientName || "Valued Client";
      clientCompany = clientCompany || clientName;
      totalAmount = totalAmount || 75000;
      projectTitle = projectTitle || "AI Platform Engineering & Cloud Integration";

      const items =
        p.itemsList && p.itemsList.length > 0
          ? p.itemsList.map((it) => ({
              description: it.description,
              quantity: it.quantity || 1,
              unitPrice: it.amount,
              amount: it.amount * (it.quantity || 1),
            }))
          : [
              {
                description: projectTitle,
                quantity: 1,
                unitPrice: totalAmount,
                amount: totalAmount,
              },
            ];

      const invResult = await generateSeranexInvoicePdf({
        clientName,
        clientCompany,
        clientEmail: p.clientEmail || undefined,
        currency,
        items,
        total: totalAmount,
      });

      await sendEvolutionMedia({
        to: senderNumber,
        mediaBuffer: invResult.pdfBuffer,
        fileName: invResult.fileName,
        caption: `🧾 *Seranex IT Invoice* — No: ${invResult.invoiceNo} | ${currency} ${totalAmount.toLocaleString("en-US")}`,
        mimeType: "application/pdf",
      });

      const reply =
        `🧾 *Seranex Invoice Generated!*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• *Invoice No:* ${invResult.invoiceNo}\n` +
        `• *Client:* ${clientName}\n` +
        `• *Amount:* ${currency} ${totalAmount.toLocaleString("en-US")}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `Invoice PDF sent directly above!`;

      await sendAssistantReply(reply);
      return { handled: true, replyText: reply, sentMedia: true };
    }

    // A6. Chithila Direct Transport Hire Invoice via AI
    if (aiResult.action === "CHITHILA_INVOICE") {
      const p = aiResult.params;
      let customerName = p.customer || p.clientName || "";
      let vehicleType = p.vehicleType || "Container 40 ft";
      let startingPoint = p.startingPoint || "";
      let destination = p.destination || "";
      let totalAmount = p.totalLkr || 0;

      // Extract raw vehicle mention first, overriding any generic AI default
      const rawVehicle = resolveChithilaVehicleNumber(text);
      let vehicleNo = rawVehicle || resolveChithilaVehicleNumber(p.vehicleNumber || "") || p.vehicleNumber || "";

      // Fallback extraction from raw text
      if (!totalAmount) {
        const amtM = text.match(/(?:rs\.?|lkr|price|amount|total|fee)?\s*[:=\-]?\s*([0-9]{1,3}(?:,[0-9]{3})*(?:\.[0-9]{2})?|[0-9]{4,8})\s*(?:rs\.?|lkr)?/i);
        if (amtM) totalAmount = parseFloat(amtM[1].replace(/,/g, "")) || 0;
      }
      if (!customerName) {
        const custM = text.match(/(?:customer|client|company|to|for)\s*[:=\-]?\s*([a-zA-Z0-9\s\.\&]+?)(?:,|\n|\.|\blorry\b|\bvehicle\b|\bamount\b|\brs\b|\blkr\b|$)/i);
        if (custM) customerName = custM[1].trim();
      }
      if (!vehicleNo) {
        const vehM = text.match(/(?:lorry|vehicle|truck)\s*[:=\-]?\s*([0-9]{4}|[a-zA-Z0-9\s\-]{4,15})/i) ||
                     text.match(/\b(?:wp\s*)?(?:[a-z]{1,3}\s*[-]?\s*)?(\d{4})\b/i);
        if (vehM) {
          const digits = (vehM[1].match(/\d{4}/) || [vehM[1]])[0];
          vehicleNo = resolveChithilaVehicleNumber(digits) || `WP PP - ${digits}`;
        }
      }
      if (!startingPoint || !destination) {
        const routeM = text.match(/([a-zA-Z\s]+)\s*(?:to|->|➔|idala|sitaw)\s*([a-zA-Z\s]+)/i);
        if (routeM) {
          if (!startingPoint) startingPoint = routeM[1].trim();
          if (!destination) destination = routeM[2].trim();
        }
      }

      customerName = customerName || "MAS Holdings";
      vehicleNo = vehicleNo || "WP PP - 8993";
      startingPoint = startingPoint || "BIA";
      destination = destination || "Biyagama";
      totalAmount = totalAmount || 45000;

      // Resolve Transport Ref No according to system (e.g. H.F.Z - 019)
      let finalRefNo = resolveTransportRefNumber(text) || (p.refNumber ? resolveTransportRefNumber(p.refNumber) : null);
      if (!finalRefNo) {
        const suggestion = await getNextTransportRefSuggestion().catch(() => ({ seq: 19, refNo: "H.F.Z - 019" }));
        finalRefNo = suggestion.refNo;
      }
      await advanceTransportRefIfUsed(finalRefNo).catch(() => undefined);

      const chithilaInvResult = await generateChithilaTransportInvoicePdf({
        customerName,
        refNo: finalRefNo,
        vehicleNo,
        vehicleType,
        startingPoint,
        destination,
        driverName: p.driverName || undefined,
        totalLkr: totalAmount,
      });

      await syncChithilaInvoiceToPortal({
        invoiceNo: chithilaInvResult.invoiceNo,
        refNo: finalRefNo,
        customerName,
        vehicleType,
        vehicleNo,
        startingPoint,
        destination,
        driverName: p.driverName || undefined,
        totalLkr: totalAmount,
        fileName: chithilaInvResult.fileName,
      }).catch((err) => console.error("[Chithila Invoice Sync Error]", err));

      await sendEvolutionMedia({
        to: senderNumber,
        mediaBuffer: chithilaInvResult.pdfBuffer,
        fileName: chithilaInvResult.fileName,
        caption: `🚚 *Chithila Transport Invoice* — ${customerName} | Ref: ${finalRefNo} | LKR ${totalAmount.toLocaleString("en-US")}`,
        mimeType: "application/pdf",
      });

      const reply =
        `🚚 *Chithila Transport Invoice Generated!*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• *Ref No:* ${finalRefNo}\n` +
        `• *Invoice No:* ${chithilaInvResult.invoiceNo}\n` +
        `• *Customer:* ${customerName}\n` +
        `• *Route:* ${startingPoint} ➔ ${destination}\n` +
        `• *Vehicle:* ${vehicleNo}\n` +
        `• *Total:* LKR ${totalAmount.toLocaleString("en-US")}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `Invoice PDF sent directly above!`;

      await sendAssistantReply(reply);
      return { handled: true, replyText: reply, sentMedia: true };
    }

    // B. Add PO via AI
    if (aiResult.action === "ADD_PO" && aiResult.params.poNumber) {
      const poNum = aiResult.params.poNumber.trim();
      const existing = await getPORequestByNumber(poNum);
      if (existing) {
        const alreadyMsg = `⚠️ *PO ${poNum} already exists on dashboard!*\n\nStatus: *${existing.status}* | Vehicle: *${existing.vehicle_no || "N/A"}*`;
        await sendEvolutionWhatsApp({ to: senderNumber, message: alreadyMsg });
        return { handled: true, replyText: alreadyMsg };
      }
      const vendor = (aiResult.params.customer || "HAYLEYS FREE ZONE").toUpperCase();
      const vehicleNo = aiResult.params.vehicleNumber || "";

      await createPendingAction({
        phone: senderNumber,
        userId: user?.id,
        actionType: "ADD_PO",
        payload: { poNumber: poNum, vendor, vehicleNo },
        step: "CONFIRM",
        expiresInMinutes: 15,
      });

      const confirmPrompt =
        `📦 *New Purchase Order (AI Brain)*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• *PO Number:* ${poNum}\n` +
        `• *Vendor:* ${vendor}\n` +
        `• *Vehicle:* ${vehicleNo || "Unassigned"}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `Reply with a number:\n` +
        `*1* — Confirm & Save PO\n` +
        `*2* — Edit details\n` +
        `*3* — Cancel`;

      await sendEvolutionWhatsApp({ to: senderNumber, message: confirmPrompt });
      return { handled: true, replyText: confirmPrompt };
    }

    // C. Invoice PO via AI
    if (aiResult.action === "INVOICE_PO" && aiResult.params.poNumber) {
      const identifier = aiResult.params.poNumber.trim();
      const [allPos, allHires] = await Promise.all([
        listPORequests({ includeDeleted: false }),
        listTripHires("ALL", { includeDeleted: false }),
      ]);
      const bundles = buildRefLookupBundles(allPos, allHires);
      const matchedBundle = bundles.find((b) => b.pos.some((p) => p.po_number === identifier)) || null;
      const poRecord = matchedBundle?.pos[0] || (await getPORequestByNumber(identifier));

      if (poRecord || matchedBundle) {
        const invoiceData: InvoicePayload = matchedBundle
          ? buildInvoicePayloadFromRefBundle(matchedBundle, settings)
          : buildDefaultInvoicePayload({
              po: poRecord,
              settings,
              suggestedRefNo: poRecord?.transport_ref_no || `H.F.Z ${identifier}`,
            });

        const totalBalance = calculateInvoiceTotalBalance(invoiceData);

        await createPendingAction({
          phone: senderNumber,
          userId: user?.id,
          actionType: "CREATE_INVOICE",
          payload: {
            poId: poRecord?.id || null,
            poNumber: poRecord?.po_number || identifier,
            invoiceData,
            totalBalance,
          },
          step: "CONFIRM",
          expiresInMinutes: 15,
        });

        const confirmPrompt =
          `🧾 *Draft Invoice Preview (AI Brain)*\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `• *Invoice No:* ${invoiceData.invoice_no}\n` +
          `• *PO Number:* ${poRecord?.po_number || identifier}\n` +
          `• *Vehicle:* ${invoiceData.vehicle_no}\n` +
          `• *Bill To:* ${(invoiceData.bill_to || "").split("\n")[0]}\n` +
          `• *Amount:* LKR ${totalBalance.toLocaleString("en-US")}\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `Reply with a number:\n` +
          `*1* — Confirm & Generate Invoice PDF\n` +
          `*2* — Edit details\n` +
          `*3* — Cancel`;

        await sendEvolutionWhatsApp({ to: senderNumber, message: confirmPrompt });
        return { handled: true, replyText: confirmPrompt };
      }
    }

    // D. Second Brain Actions via AI
    if (aiResult.action === "REMINDER") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: {
          intent: "REMINDER",
          data: {
            title: aiResult.params.reminderTitle || text,
            target: isDad ? "DAD" : "ME",
            dateStr: parseRelativeDate(aiResult.params.reminderDateStr || "tomorrow"),
            isCritical: Boolean(aiResult.params.isCritical),
          },
        },
      });
      await sendAssistantReply(brainReply);
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "TEAM_REMINDERS" && aiResult.params.teamReminders) {
      const teamReply = await executeTeamRemindersCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        items: aiResult.params.teamReminders,
      });
      await sendAssistantReply(teamReply);
      return { handled: true, replyText: teamReply };
    }

    if (aiResult.action === "REMEMBER") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: {
          intent: "REMEMBER",
          data: { fact: aiResult.params.fact || text },
        },
      });
      await sendAssistantReply(brainReply);
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "RECALL") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: {
          intent: "RECALL",
          data: { query: aiResult.params.recallQuery || text },
        },
      });
      await sendAssistantReply(brainReply);
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "LIST_ADD") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: {
          intent: "LIST_ADD",
          data: { item: aiResult.params.listItem || text },
        },
      });
      await sendAssistantReply(brainReply);
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "LIST_VIEW") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: { intent: "LIST_VIEW" },
      });
      await sendAssistantReply(brainReply);
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "LIST_CHECK") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: {
          intent: "LIST_CHECK",
          data: { item: aiResult.params.listItem || text },
        },
      });
      await sendAssistantReply(brainReply);
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "LIST_CLEAR") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: { intent: "LIST_CLEAR" },
      });
      await sendAssistantReply(brainReply);
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "CALENDAR_SCHEDULE") {
      const { isoString, displayString } = parseReminderTimeAndDate(
        `${aiResult.params.calendarDate || ""} ${aiResult.params.calendarTime || ""} ${text}`
      );
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: {
          intent: "CALENDAR_SCHEDULE",
          data: {
            title: aiResult.params.calendarTitle || text,
            dateStr: isoString,
            displayTime: displayString,
            location: aiResult.params.calendarLocation || null,
          },
        },
      });
      await sendAssistantReply(brainReply);
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "MEDITATE_MODE") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: { intent: "MEDITATE_MODE" },
      });
      await sendAssistantReply(brainReply);
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "TASK_ADD") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: {
          intent: "TASK_ADD",
          data: { title: aiResult.params.taskTitle || text },
        },
      });
      await sendAssistantReply(brainReply);
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "BRIEFING_TODAY") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: { intent: "TASK_VIEW_TODAY" },
      });
      await sendAssistantReply(brainReply);
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "BRIEFING_WEEK") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: { intent: "BRIEFING_WEEK" },
      });
      await sendAssistantReply(brainReply);
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "HABIT_LOG") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: {
          intent: "HABIT_LOG",
          data: { habitName: aiResult.params.habitName || text },
        },
      });
      await sendAssistantReply(brainReply);
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "HABIT_VIEW") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: { intent: "HABIT_VIEW" },
      });
      await sendAssistantReply(brainReply);
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "AUTOPILOT_VIEW") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: { intent: "AUTOPILOT_VIEW" },
      });
      await sendAssistantReply(brainReply);
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "BRAIN_DUMP" && aiResult.items && aiResult.items.length > 0) {
      const dumpReply = await processBrainDump({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        items: aiResult.items,
      });
      await sendAssistantReply(dumpReply);
      return { handled: true, replyText: dumpReply };
    }

    if (aiResult.action === "EXPENSE_LOG") {
      const amount = Math.abs(Number(aiResult.params.expenseAmount) || 0);
      const { member: autoMember, category: autoCategory, description: autoDesc } = detectFamilyMemberAndCategory(text);
      const member = (aiResult.params.expenseMember || autoMember) as FamilyMember;
      const category = aiResult.params.expenseCategory || autoCategory || "General";
      const description = aiResult.params.expenseTitle || autoDesc || text;

      const expenseRecord = await createFamilyExpense({
        ownerId: senderNumber,
        member,
        amount: amount > 0 ? amount : 0,
        category,
        description,
      });

      const summary = await getFamilyExpenseMonthlySummary();
      const expenseReply = await formatFamilyExpenseLoggedReply(expenseRecord, summary);
      await sendAssistantReply(expenseReply);
      return { handled: true, replyText: expenseReply };
    }

    if (aiResult.action === "EXPENSE_SUMMARY") {
      const memberFilter = (aiResult.params.expenseMember || "ALL") as FamilyMember | "ALL";
      const period = (aiResult.params.expensePeriod || "THIS_MONTH") as "TODAY" | "THIS_MONTH" | "LAST_MONTH";
      const summaryReply = await formatFamilyExpenseSummaryReply(memberFilter, period);
      await sendAssistantReply(summaryReply);
      return { handled: true, replyText: summaryReply };
    }

    if (aiResult.action === "EXPENSE_CLEAR_ALL") {
      const memberFilter = (aiResult.params.expenseMember || "ALL") as FamilyMember | "ALL";
      const existing = await listFamilyExpenses({ member: memberFilter, limit: 5000 });
      if (!existing.length) {
        const emptyReply = `✨ *Expense List is Already Empty!*\nNo expenses found to clear (RS 0.00).`;
        await sendAssistantReply(emptyReply);
        return { handled: true, replyText: emptyReply };
      }

      const total = existing.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      await createPendingAction({
        phone: senderNumber,
        userId: user?.id,
        actionType: "CLEAR_ALL_EXPENSES",
        payload: { member: memberFilter, count: existing.length, total },
        step: "CONFIRM",
        expiresInMinutes: 10,
      });

      const scopeLabel = memberFilter === "ALL" ? "ALL family expenses" : `${formatFamilyMemberLabel(memberFilter)} expenses`;
      const confirmPrompt =
        `⚠️ *Confirm Expense Reset*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• *Scope:* ${scopeLabel}\n` +
        `• *Records:* ${existing.length}\n` +
        `• *Total:* RS ${total.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `This will permanently clear these expenses so you can start fresh from RS 0.00.\n\n` +
        `Reply with a number:\n` +
        `*1* — Yes, Clear All Expenses\n` +
        `*3* — Cancel`;

      await sendAssistantReply(confirmPrompt);
      return { handled: true, replyText: confirmPrompt };
    }

    if (aiResult.action === "EXPENSE_DELETE") {
      const amount = aiResult.params.expenseAmount ? Math.abs(Number(aiResult.params.expenseAmount)) : undefined;
      const member =
        aiResult.params.expenseMember && aiResult.params.expenseMember !== "ALL"
          ? (aiResult.params.expenseMember as FamilyMember)
          : undefined;
      const deleted = await deleteLatestFamilyExpense({
        ownerId: senderNumber,
        member,
        amount,
        descriptionQuery: aiResult.params.expenseTitle || undefined,
      });

      if (deleted) {
        const summary = await getFamilyExpenseMonthlySummary();
        const memberLabel = formatFamilyMemberLabel(deleted.member);
        const reply =
          `🗑️ *Family Expense Removed!*\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `• *Item:* ${deleted.description}\n` +
          `• *For:* ${memberLabel}\n` +
          `• *Amount Removed:* RS ${deleted.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `🏠 *Updated Household Spend (${summary.monthName}):* RS ${summary.totalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
          `_වියදම සාර්ථකව delete කරලා අයින් කළා._ ✅`;
        await sendAssistantReply(reply);
        return { handled: true, replyText: reply };
      } else {
        const reply = `⚠️ Delete කිරීමට වියදමක් හමුවුණේ නැත (No matching expense found to delete). Reply "expenses" to see logged items.`;
        await sendAssistantReply(reply);
        return { handled: true, replyText: reply };
      }
    }

    if (aiResult.action === "TASK_DELETE") {
      const deleted = await deleteUserTaskByTitle(senderNumber, aiResult.params.taskTitle || undefined);
      if (deleted) {
        const reply =
          `🗑️ *Task Removed!*\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `• *Deleted Task:* ${deleted.title}\n` +
          `_Task එක Second Brain Action Board එකෙන් සාර්ථකව delete කළා._ ✅`;
        await sendAssistantReply(reply);
        return { handled: true, replyText: reply };
      } else {
        const reply = `⚠️ Delete කිරීමට task එකක් හමුවුණේ නැත (No matching task found). Reply "today" to see active tasks.`;
        await sendAssistantReply(reply);
        return { handled: true, replyText: reply };
      }
    }

    if (aiResult.action === "REMINDER_CANCEL") {
      const cancelled = await cancelReminderByTitle(senderNumber, aiResult.params.reminderTitle || undefined);
      if (cancelled) {
        const reply =
          `🚫 *Reminder Cancelled!*\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `• *Reminder:* ${cancelled.title}\n` +
          `_මතක් කිරීම (Reminder) සාර්ථකව cancel කළා._ ⏰❌`;
        await sendAssistantReply(reply);
        return { handled: true, replyText: reply };
      } else {
        const reply = `⚠️ Cancel කිරීමට reminder එකක් හමුවුණේ නැත (No matching active reminder found).`;
        await sendAssistantReply(reply);
        return { handled: true, replyText: reply };
      }
    }

    if (aiResult.action === "UNPAID_SUMMARY") {
      const unpaidReply = (await processGeneralTransportQuery("unpaid")) || "No unpaid invoices found.";
      await sendAssistantReply(unpaidReply);
      return { handled: true, replyText: unpaidReply };
    }

    if (aiResult.action === "TIMETABLE_GENERATE") {
      let reply = aiResult.params?.replyText;
      if (!reply || reply.length < 50 || reply.includes("Mata timetable eka hadala denna puluwan machan")) {
        const isAmma = isMomSender || /amma|අම්මා|gedara\s*amma|interval|redi|washing/i.test(text);
        const tt = isAmma ? getAmmiDefaultTimetable("admin") : getChithilaDefaultTimetable("admin");
        await saveUserTimetable(tt).catch(() => {});
        reply = formatTimetableForWhatsApp(tt);
      }
      await sendAssistantReply(reply);
      return { handled: true, replyText: reply };
    }

    if (aiResult.action === "CONVERSATIONAL_REPLY" && aiResult.params.replyText) {
      await sendAssistantReply(aiResult.params.replyText);
      return { handled: true, replyText: aiResult.params.replyText };
    }
  }

  // If AI explicitly classified as UNKNOWN, still check explicit expense reset/delete fast-paths
  // before staying SILENT so critical commands never get dropped!
  const isClearOrDeleteExpenseFastCheck =
    /(?:clear|wipe|reset|delete|remove|undo|cancel)\s+(?:all\s+|every\s+|last\s+|that\s+|the\s+|my\s+|test\s+)?(?:expenses?|viyadam|wiyadam|bills?)/i.test(text) ||
    /(?:okkoma|okkomma|siyalla)\s*(?:viyadam|wiyadam|expenses?|bills?)/i.test(text) ||
    /(?:වියදම්|වියදම).*(?:මකන්න|අයින්|clear|reset)/i.test(text) ||
    /(?:restart.*app.*beginning|start\s+fresh.*expense)/i.test(text);

  if (aiResult && aiResult.action === "UNKNOWN" && !isClearOrDeleteExpenseFastCheck) {
    console.log(`[SILENTLY IGNORED UNKNOWN] Sender: ${senderNumber}, text: "${text}"`);
    return { handled: true, ignored: "ai_unknown_silent" };
  }

  // =============================================================
  // SECONDARY FALLBACK: Brittle Regex Handlers (Only when AI is unreachable)
  // =============================================================

  // 5.5 Check for Driver Profile Save Intent (e.g. "save driver Dinesh: NIC 199012345678, phone 0712345678, lorry 8993")
  const isSaveDriverIntent =
    (lower.includes("save driver") ||
      lower.includes("driver save") ||
      lower.includes("driver wisthara") ||
      lower.includes("driver kenek") ||
      lower.includes("aluth driver") ||
      lower.includes("wisthara save") ||
      lower.includes("driver details") ||
      lower.includes("driver ge details") ||
      lower.includes("driver ge wisthara") ||
      (lower.includes("driver") && (lower.includes("nic") || lower.includes("id card") || lower.includes("lorry") || lower.includes("vehicle")))) &&
    (lower.includes("nic") || lower.includes("phone") || lower.includes("lorry") || lower.includes("vehicle") || /[0-9]{9,12}[vVxX]?/.test(text));

  if (isSaveDriverIntent) {
    const nicMatch = text.match(/\b([0-9]{9,12}[vVxX]?)\b/);
    const phoneMatch = text.match(/\b(07\d{8}|947\d{8}|\+947\d{8}|011\d{7})\b/);
    const vehMatch = text.match(/\b(?:wp\s*)?(?:[a-z]{1,3}\s*[-]?\s*)?(\d{4})\b/i);

    let driverName = "";
    const nameMatch =
      text.match(/(?:driver|nama|name)\s*[:=\-]?\s*([a-zA-Z\.\s]{2,30})(?:,|\n|\.|\bnic\b|\bphone\b|\blorry\b|$)/i) ||
      text.match(/(?:save driver|driver save|save|driver kenek|aluth driver)\s+([a-zA-Z\.\s]{2,20})/i) ||
      text.match(/([a-zA-Z\.\s]{2,20})\s+(?:ge\s+details|ge\s+wisthara)/i);
    if (nameMatch) {
      driverName = nameMatch[1].trim();
    } else {
      const words = text
        .split(/[\s,:\-]+/)
        .filter(
          (w) =>
            /^[a-zA-Z]{3,15}$/.test(w) &&
            !["save", "driver", "phone", "lorry", "vehicle", "details", "wisthara", "nic", "karanna", "kenek", "aluth", "danna"].includes(w.toLowerCase())
        );
      if (words.length > 0) driverName = words[0];
    }

    if (!driverName) driverName = "Driver";
    const nic = nicMatch ? nicMatch[1].trim().toUpperCase() : "";
    const phone = phoneMatch ? phoneMatch[1].replace(/[\s\-]/g, "") : null;
    let vehicle = vehMatch ? `WP PP - ${vehMatch[1]}` : null;

    if (!nic) {
      const askNic = `⚠️ Driver *${driverName}* ගේ NIC (හැඳුනුම්පත් අංකය) එක සඳහන් කරන්න. (උදා: _Save driver ${driverName}: NIC 199012345678, phone 0716021133, lorry 8993_)`;
      await sendEvolutionWhatsApp({ to: senderNumber, message: askNic });
      return { handled: true, replyText: askNic };
    }

    const saved = await upsertAirforceDriverProfile({
      driver_name: driverName,
      nickname: driverName.split(/\s+/)[0] || driverName,
      driver_id_card: nic,
      driver_phone: phone,
      default_vehicle: vehicle,
      notes: `Saved via WhatsApp by ${user?.full_name || senderNumber}`,
    });

    const reply =
      `✅ *Driver Profile Saved in Memory!*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `👤 *Driver Name:* ${saved.driver_name}\n` +
      `🔖 *Nickname:* ${saved.nickname}\n` +
      `🪪 *NIC Number:* ${saved.driver_id_card}\n` +
      `📱 *Phone:* ${saved.driver_phone || "N/A"}\n` +
      `🚛 *Default Vehicle:* ${saved.default_vehicle || "Not set"}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `දැන් ඔයාට:\n` +
      `• "_Pass for ${saved.nickname} tomorrow_"\n` +
      `• "_Send a pass for ${saved.nickname} from lorry ${saved.default_vehicle ? saved.default_vehicle.slice(-4) : '8993'}_"\n` +
      `• "_${saved.nickname} ta pass ekak danna heta_"\n` +
      `කියලා කෙලින්ම pass එකක් හදන්න පුළුවන්! 🚀`;

    await sendAssistantReply(reply);
    return { handled: true, replyText: reply };
  }

  // 6. Check for Pass Creation Intent (e.g. "pass for Bandara, lorry 8993 tomorrow", "Send a pass for Dinesh from Lorry 8993", "make a pass for Dinesh")
  const isPassIntent =
    !isReminderOrNote &&
    (lower.includes("day pass") ||
      lower.includes("airforce pass") ||
      lower.includes("air force pass") ||
      lower.includes("bia pass") ||
      lower.includes("pass ekak") ||
      lower.startsWith("pass ") ||
      lower.startsWith("pass for") ||
      lower.includes("pass for") ||
      lower.includes("pass to") ||
      lower.includes("ta pass") ||
      lower.includes("make a pass") ||
      lower.includes("make pass") ||
      lower.includes("send a pass") ||
      lower.includes("send pass") ||
      lower.includes("pass hadanna") ||
      lower.includes("pass danna"));

  if (isPassIntent) {
    // A. Extract Visit Date
    const visitDate = parseRelativeDate(text);

    // B. Resolve Driver Candidate from Text
    let candidateDriverName = "";
    const forMatch = text.match(/(?:pass\s+for|pass\s+to|pass\s+ekak\s+hadanna|pass\s+hadanna|hadanna\s+pass|send\s+(?:a\s+)?pass\s+for|make\s+(?:a\s+)?pass\s+for)\s+([a-zA-Z\.\s]{2,25})(?:\s+from|\s+lorry|\s+vehicle|,|\.|\n|$)/i);
    const taMatch = text.match(/([a-zA-Z\.\s]{2,20})\s+(?:ta|ge)\s+.*?\bpass\b/i) || text.match(/([a-zA-Z\.\s]{2,20})\s+ta\s+pass/i);
    const driverLabelMatch = text.match(/(?:driver|nama|name)\s*[:=\-]?\s*([a-zA-Z\.\s]{2,25})(?:,|\n|\.|\bnic\b|\bvehicle\b|\bphone\b|\blorry\b|$)/i);

    if (forMatch && !forMatch[1].toLowerCase().includes("ekak") && !forMatch[1].toLowerCase().includes("pass")) {
      candidateDriverName = forMatch[1].trim();
    } else if (taMatch && !taMatch[1].toLowerCase().includes("ekak") && !taMatch[1].toLowerCase().includes("pass")) {
      candidateDriverName = taMatch[1].trim();
    } else if (driverLabelMatch) {
      candidateDriverName = driverLabelMatch[1].trim();
    }

    // Extract Vehicle Number (e.g. "from lorry 8993", "lorry 4239", "WP PP - 8993", "WP-LK-1234", "8993")
    let vehicleNo = "";
    const explicitVehMatch = text.match(/(?:from\s+lorry|lorry|vehicle|truck|van|wahane)\s*[:=\-]?\s*([a-zA-Z0-9\s\-]+?)(?:,|\n|\.|\bfor\b|\bdate\b|\btoday\b|\bheta\b|$)/i);
    const vehDigitsMatch = (explicitVehMatch ? explicitVehMatch[1] : text).match(/\b(?:wp\s*)?(?:[a-z]{1,3}\s*[-]?\s*)?(\d{4})\b/i);
    if (vehDigitsMatch) {
      const digits = vehDigitsMatch[1];
      const preMatch = text.match(new RegExp(`([a-z]{1,3})\\s*[-]?\\s*${digits}`, "i"));
      if (preMatch) {
        vehicleNo = `WP ${preMatch[1].toUpperCase()} - ${digits}`;
      } else {
        vehicleNo = `WP PP - ${digits}`;
      }
    }

    // Extract NIC
    const nicMatch =
      text.match(/(?:nic|id(?:\s+card)?|identity)\s*[:=\-]?\s*([0-9]{9,14}[vVxX]?)/i) ||
      text.match(/\b([0-9]{9,14}[vVxX])\b/i) ||
      text.match(/\b([0-9]{12})\b/);
    const textNic = nicMatch ? nicMatch[1].trim().toUpperCase() : "";

    // Extract Phone
    const phoneMatch =
      text.match(/(?:phone|mobile|tel|call|number)\s*[:=\-]?\s*([0-9\s+]{9,15})/i) ||
      text.match(/\b(07\d{8}|947\d{8}|\+947\d{8}|011\d{7})\b/);
    const textPhone = phoneMatch ? phoneMatch[1].replace(/[\s\-]/g, "") : "";

    // AI entity extraction fallback if regex missed driver or NIC
    let finalDriverName = candidateDriverName;
    let finalNic = textNic;
    let finalDriverPhone = textPhone;

    if (!finalDriverName || !finalNic) {
      const aiParsed = await parseAssistantBrainIntentWithAI({
        text,
        senderName: isMomSender ? "Mom" : (user?.full_name || "User"),
        isDad,
        isMom: isMomSender,
      });
      if (aiParsed?.params) {
        if (!finalDriverName && aiParsed.params.driverName) {
          finalDriverName = aiParsed.params.driverName.trim();
        }
        if (!finalNic && aiParsed.params.driverNic) {
          finalNic = aiParsed.params.driverNic.trim().toUpperCase();
        }
        if (!finalDriverPhone && aiParsed.params.driverPhone) {
          finalDriverPhone = aiParsed.params.driverPhone.trim();
        }
        if (!vehicleNo && aiParsed.params.vehicleNumber) {
          vehicleNo = aiParsed.params.vehicleNumber.trim().toUpperCase();
        }
      }
    }

    // Look up Driver in Driver Profiles Memory (check candidate name or whole query)
    const saved = finalDriverName ? await findAirforceDriverProfile(finalDriverName) : await findAirforceDriverProfile(text);
    if (saved) {
      finalDriverName = saved.driver_name || finalDriverName || saved.nickname;
      if (!finalNic && saved.driver_id_card) finalNic = saved.driver_id_card;
      if (!finalDriverPhone && saved.driver_phone) finalDriverPhone = saved.driver_phone;
      if (!vehicleNo && saved.default_vehicle) vehicleNo = saved.default_vehicle;
      // If user specified a vehicle in this message, update default vehicle
      if (vehicleNo && saved.id) {
        upsertAirforceDriverProfile({
          driver_name: finalDriverName,
          nickname: saved.nickname || finalDriverName.split(/\s+/)[0],
          driver_id_card: finalNic,
          driver_phone: finalDriverPhone,
          default_vehicle: vehicleNo,
        }).catch((err) => console.warn("[Update Driver Vehicle]", err));
      }
    }

    // If driver name is missing, ask who the driver is
    if (!finalDriverName) {
      const askDriver =
        `⚠️ *කවුරුන් වෙනුවෙන්ද Pass එක අවශ්‍ය?*\n\n` +
        `කරුණාකර රියදුරුගේ නම සඳහන් කරන්න:\n` +
        `_උදා: Send a pass for Dinesh from Lorry 8993_\n` +
        `_උදා: Pass for Dinesh tomorrow_`;
      await sendEvolutionWhatsApp({ to: senderNumber, message: askDriver });
      return { handled: true, replyText: askDriver };
    }

    // CRITICAL: If NIC is missing, DO NOT inject dummy Bandara or 870920326V!
    if (!finalNic) {
      const askNic =
        `⚠️ Driver *${finalDriverName}* ගේ NIC (හැඳුනුම්පත් අංකය) එක database එකේ හමු නොවුණි.\n\n` +
        `කරුණාකර ${finalDriverName} ගේ NIC එක ඇතුළත් කරන්න:\n` +
        `_උදා: Pass for ${finalDriverName}, NIC 199012345678, lorry ${vehicleNo ? vehicleNo.slice(-4) : '8993'}_\n\n` +
        `එවිට මම මේ විස්තර ස්ථිරවම මතක තබා ගෙන pass එක එවන්නෙමි! 🚀`;
      await sendEvolutionWhatsApp({ to: senderNumber, message: askNic });
      return { handled: true, replyText: askNic };
    }

    if (!vehicleNo) vehicleNo = "WP PP - 8993";
    if (!finalDriverPhone) finalDriverPhone = senderNumber;

    // Auto-save driver into profile memory if not saved before
    if (!saved) {
      upsertAirforceDriverProfile({
        driver_name: finalDriverName,
        nickname: finalDriverName.split(/\s+/)[0] || finalDriverName,
        driver_id_card: finalNic,
        driver_phone: finalDriverPhone,
        default_vehicle: vehicleNo,
        notes: "Auto-saved from WhatsApp pass request",
      }).catch((err) => console.warn("[Auto-save Driver Memory]", err));
    }

    return handleImmediatePassGeneration({
      senderNumber,
      user,
      isDad,
      driverName: finalDriverName,
      driverIdCard: finalNic,
      vehicleNumber: vehicleNo,
      driverPhone: finalDriverPhone,
      visitDate,
      rawText: text,
    });
  }

  // 7. Check for PO Creation Intent (e.g. "add po 4521 for Hayleys", "new po 4521")
  const addPoMatch = text.match(/(?:add|new|create)\s+po\s+([a-zA-Z0-9_-]+)/i);
  if (addPoMatch) {
    const rawPoNum = addPoMatch[1].trim();
    const existing = await getPORequestByNumber(rawPoNum);
    if (existing) {
      const alreadyMsg = `⚠️ *PO ${rawPoNum} already exists on the dashboard!*\n\nStatus: *${existing.status}* | Vehicle: *${existing.vehicle_no || "N/A"}*`;
      await sendEvolutionWhatsApp({ to: senderNumber, message: alreadyMsg });
      return { handled: true, replyText: alreadyMsg };
    }

    let vendor = "HAYLEYS FREE ZONE";
    if (lower.includes("advantis")) vendor = "ADVANTIS FREE ZONE";
    if (lower.includes("freight")) vendor = "EXPEDITORS / FREIGHT";

    let vehicleNo = "";
    const vehMatch = text.match(/\b(?:wp\s*)?(?:[a-z]{1,3}\s*[-]?\s*)?(\d{4})\b/i);
    if (vehMatch) {
      vehicleNo = `WP PP - ${vehMatch[1]}`;
    }

    await createPendingAction({
      phone: senderNumber,
      userId: user?.id,
      actionType: "ADD_PO",
      payload: { poNumber: rawPoNum, vendor, vehicleNo },
      step: "CONFIRM",
      expiresInMinutes: 15,
    });

    const confirmPrompt =
      `📦 *New Purchase Order*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `• *PO Number:* ${rawPoNum}\n` +
      `• *Vendor:* ${vendor}\n` +
      `• *Vehicle:* ${vehicleNo || "Unassigned"}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Reply with a number:\n` +
      `*1* — Confirm & Save PO\n` +
      `*2* — Edit details\n` +
      `*3* — Cancel`;

    await sendEvolutionWhatsApp({ to: senderNumber, message: confirmPrompt });
    return { handled: true, replyText: confirmPrompt };
  }

  // 7.5 Check for Seranex / CellX Project Proposal Intent
  const isProposalIntent =
    (lower.includes("proposal") || lower.includes("quotation") || lower.includes("quote") || lower.includes("cellx") || lower.includes("seranex")) &&
    (lower.includes("proposal") || lower.includes("quotation") || lower.includes("quote")) &&
    !lower.includes("po ") &&
    !lower.includes("purchase order");

  if (isProposalIntent) {
    const clientMatch = text.match(/(?:client|customer|to|company|for)\s*[:=\-]?\s*([a-zA-Z0-9\s\.\&]+?)(?:,|\n|\.|\bproject\b|\bprice\b|\bamount\b|\btotal\b|$)/i);
    const projectMatch = text.match(/(?:project|title)\s*[:=\-]?\s*([a-zA-Z0-9\s\.\&]+?)(?:,|\n|\.|\bprice\b|\bamount\b|\bclient\b|\btotal\b|$)/i);
    const priceMatch =
      text.match(/(?:price|amount|total|cost|rs\.?|lkr|fee)\s*[:=\-]?\s*([0-9,]+(?:\.[0-9]{2})?)/i) ||
      text.match(/\b([0-9]{4,8})\s*(?:lkr|rs|rupees)?\b/i);

    let clientName = clientMatch ? clientMatch[1].trim() : "";
    let projectTitle = projectMatch ? projectMatch[1].trim() : "";
    let totalAmount = priceMatch ? parseFloat(priceMatch[1].replace(/,/g, "")) || 0 : 0;

    // AI entity extraction fallback if Sinhala/Singlish or natural sentence
    if (!clientName || !totalAmount) {
      const aiParsed = await parseAssistantBrainIntentWithAI({
        text,
        senderName: isMomSender ? "Mom" : (user?.full_name || "User"),
        isDad,
        isMom: isMomSender,
      });
      if (aiParsed?.params) {
        if (!clientName && (aiParsed.params.clientName || aiParsed.params.customer)) {
          clientName = (aiParsed.params.clientName || aiParsed.params.customer)!.trim();
        }
        if (!totalAmount && aiParsed.params.totalLkr) {
          totalAmount = aiParsed.params.totalLkr;
        }
        if (!projectTitle && aiParsed.params.projectTitle) {
          projectTitle = aiParsed.params.projectTitle.trim();
        }
      }
    }

    clientName = clientName || "Valued Client";
    projectTitle = projectTitle || "Digital Solution Platform & AI Integration";
    totalAmount = totalAmount || 75000;
    const projectGoal = `Custom software, AI platform & digital engineering solution tailored for ${clientName}.`;

    const proposalResult = await generateSeranexProposalPdf({
      clientName,
      documentTitle: "PROJECT PROPOSAL",
      projectGoal,
      whatWeWillBuild: [
        {
          code: "A",
          title: projectTitle,
          description: projectGoal,
          bullets: [
            "Production-grade modern web/mobile platform",
            "Automated workflows & instant notifications",
            "Secure cloud hosting & responsive UX",
          ],
        },
      ],
      projectSteps: [
        { step: 1, text: "Requirement Discovery & Architecture Blueprint" },
        { step: 2, text: "Platform Development & API Integrations" },
        { step: 3, text: "Quality Testing, Staging & Client Review" },
        { step: 4, text: "Final Production Deployment & Live Handover" },
      ],
      priceBreakdown: [
        {
          service: projectTitle,
          description: "Full end-to-end development, deployment & cloud setup",
          amount_lkr: totalAmount,
        },
      ],
      totalLkr: totalAmount,
    });

    await saveStoredFile({
      folder: "proposals",
      poNumber: proposalResult.refNumber,
      fileName: proposalResult.fileName,
      buffer: proposalResult.pdfBuffer,
      contentType: "application/pdf",
    });

    await sendEvolutionMedia({
      to: senderNumber,
      mediaBuffer: proposalResult.pdfBuffer,
      fileName: proposalResult.fileName,
      caption: `📄 *Seranex Project Proposal*\nRef: *${proposalResult.refNumber}*\nClient: *${clientName}*\nTotal: LKR ${totalAmount.toLocaleString("en-US")}`,
      mimeType: "application/pdf",
    });

    const reply =
      `🚀 *Seranex Proposal Generated!*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `• *Ref:* ${proposalResult.refNumber}\n` +
      `• *Client:* ${clientName}\n` +
      `• *Project:* ${projectTitle}\n` +
      `• *Total Price:* LKR ${totalAmount.toLocaleString("en-US")}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `PDF proposal sent directly above!`;

    await sendAssistantReply(reply);
    return { handled: true, replyText: reply, sentMedia: true };
  }

  // 7.6 Check for Seranex / CellX Official Receipt Intent
  const isReceiptIntent = lower.includes("receipt") || lower.includes("resit") || lower.includes("recipt");
  if (isReceiptIntent) {
    const clientMatch = text.match(/(?:client|customer|to|from|for)\s*[:=\-]?\s*([a-zA-Z0-9\s\.\&]+?)(?:,|\n|\.|\bamount\b|\bprice\b|\bfor\b|$)/i);
    const amountMatch =
      text.match(/(?:amount|rs\.?|lkr|price|total)\s*[:=\-]?\s*([0-9,]+(?:\.[0-9]{2})?)/i) ||
      text.match(/\b([0-9]{4,8})\s*(?:lkr|rs)?\b/i);
    let clientName = clientMatch ? clientMatch[1].trim() : "";
    let totalAmount = amountMatch ? parseFloat(amountMatch[1].replace(/,/g, "")) || 0 : 0;
    let serviceDesc = "Payment received for digital services / project";

    // AI extraction fallback
    if (!clientName || !totalAmount) {
      const aiParsed = await parseAssistantBrainIntentWithAI({
        text,
        senderName: isMomSender ? "Mom" : (user?.full_name || "User"),
        isDad,
        isMom: isMomSender,
      });
      if (aiParsed?.params) {
        if (!clientName && (aiParsed.params.clientName || aiParsed.params.customer)) {
          clientName = (aiParsed.params.clientName || aiParsed.params.customer)!.trim();
        }
        if (!totalAmount && aiParsed.params.totalLkr) {
          totalAmount = aiParsed.params.totalLkr;
        }
        if (aiParsed.params.projectTitle) {
          serviceDesc = `Payment for ${aiParsed.params.projectTitle}`;
        }
      }
    }

    clientName = clientName || "Valued Client";
    totalAmount = totalAmount || 50000;

    const receiptResult = await generateSeranexReceiptPdf({
      clientName,
      currency: "LKR",
      serviceDescription: serviceDesc,
      total: totalAmount,
      paymentMethod: "Bank Transfer / Cash Settlement",
    });

    await sendEvolutionMedia({
      to: senderNumber,
      mediaBuffer: receiptResult.pdfBuffer,
      fileName: receiptResult.fileName,
      caption: `🧾 *Official Receipt* — ${clientName} | LKR ${totalAmount.toLocaleString("en-US")}`,
      mimeType: "application/pdf",
    });

    const reply = `🧾 *Official Receipt Dispatched!*\n• *Receipt No:* ${receiptResult.receiptNo}\n• *Client:* ${clientName}\n• *Amount:* LKR ${totalAmount.toLocaleString("en-US")}\n\nOfficial PDF receipt sent above!`;
    await sendAssistantReply(reply);
    return { handled: true, replyText: reply, sentMedia: true };
  }

  // 7.7 Check for Seranex / CellX IT Invoice Intent
  const isSeranexInvoice =
    lower.includes("invoice") &&
    (lower.includes("seranex") ||
      lower.includes("cellx") ||
      lower.includes("ceylex") ||
      lower.includes("cellex") ||
      lower.includes("selanex") ||
      lower.includes("serenex") ||
      lower.includes("software") ||
      lower.includes("it ") ||
      lower.includes("web") ||
      lower.includes("app") ||
      lower.includes("system"));

  if (isSeranexInvoice) {
    const clientMatch = text.match(/(?:client|customer|to|company)\s*[:=\-]?\s*([a-zA-Z0-9\s\.\&]+?)(?:,|\n|\.|\bamount\b|\bprice\b|$)/i);
    const amountMatch =
      text.match(/(?:amount|rs\.?|lkr|price|total)\s*[:=\-]?\s*([0-9,]+(?:\.[0-9]{2})?)/i) ||
      text.match(/\b([0-9]{4,8})\s*(?:lkr|rs)?\b/i);
    let clientName = clientMatch ? clientMatch[1].trim() : "";
    let totalAmount = amountMatch ? parseFloat(amountMatch[1].replace(/,/g, "")) || 0 : 0;
    let projectTitle = "AI Platform Engineering & Cloud Integration";

    if (!clientName || !totalAmount) {
      const aiParsed = await parseAssistantBrainIntentWithAI({
        text,
        senderName: isMomSender ? "Mom" : (user?.full_name || "User"),
        isDad,
        isMom: isMomSender,
      });
      if (aiParsed?.params) {
        if (!clientName && (aiParsed.params.clientName || aiParsed.params.customer)) {
          clientName = (aiParsed.params.clientName || aiParsed.params.customer)!.trim();
        }
        if (!totalAmount && aiParsed.params.totalLkr) {
          totalAmount = aiParsed.params.totalLkr;
        }
        if (aiParsed.params.projectTitle) {
          projectTitle = aiParsed.params.projectTitle;
        }
      }
    }

    clientName = clientName || "Valued Client";
    totalAmount = totalAmount || 75000;

    const invResult = await generateSeranexInvoicePdf({
      clientName,
      clientCompany: clientName,
      currency: "LKR",
      items: [
        {
          description: projectTitle,
          quantity: 1,
          unitPrice: totalAmount,
          amount: totalAmount,
        },
      ],
      total: totalAmount,
    });

    await sendEvolutionMedia({
      to: senderNumber,
      mediaBuffer: invResult.pdfBuffer,
      fileName: invResult.fileName,
      caption: `🧾 *Seranex IT Invoice* — No: ${invResult.invoiceNo} | LKR ${totalAmount.toLocaleString("en-US")}`,
      mimeType: "application/pdf",
    });

    const reply =
      `🧾 *Seranex Invoice Generated!*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `• *Invoice No:* ${invResult.invoiceNo}\n` +
      `• *Client:* ${clientName}\n` +
      `• *Amount:* LKR ${totalAmount.toLocaleString("en-US")}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Invoice PDF sent directly above!`;

    await sendAssistantReply(reply);
    return { handled: true, replyText: reply, sentMedia: true };
  }

  // 8. Check for Direct Chithila Transport Invoice Intent
  const isDirectInvoice =
    lower.includes("invoice") &&
    (lower.includes("chithila") ||
      lower.includes("transport") ||
      lower.includes("route") ||
      lower.includes("mas holdings") ||
      lower.includes("lorry") ||
      lower.includes("hire"));

  if (isDirectInvoice) {
    const clientMatch = text.match(/(?:client|customer|to|company)\s*[:=\-]?\s*([a-zA-Z0-9\s\.\&]+?)(?:,|\n|\.|\bamount\b|\broute\b|\bvehicle\b|\blorry\b|$)/i);
    const amountMatch = text.match(/(?:amount|rs\.?|lkr|price|gana)\s*[:=\-]?\s*([0-9,]+(?:\.[0-9]{2})?)/i);
    const routeMatch = text.match(/(?:route|para)\s*[:=\-]?\s*([a-zA-Z0-9\s\-]+?)(?:,|\n|\.|\bvehicle\b|\blorry\b|\bamount\b|\bclient\b|$)/i);
    const vehMatch = text.match(/(?:vehicle|lorry|van|truck)\s*[:=\-]?\s*([a-zA-Z0-9\s\-]+?)(?:,|\n|\.|\bamount\b|\broute\b|\bclient\b|$)/i);

    let clientName = (clientMatch ? clientMatch[1].trim() : "").toUpperCase();
    let rawAmt = amountMatch ? amountMatch[1].replace(/,/g, "") : "";
    let amountNum = parseFloat(rawAmt) || 0;
    let routeStr = routeMatch ? routeMatch[1].trim() : "";
    let vehicleNo = "";

    if (!clientName || !amountNum || !routeStr) {
      const aiParsed = await parseAssistantBrainIntentWithAI({
        text,
        senderName: isMomSender ? "Mom" : (user?.full_name || "User"),
        isDad,
        isMom: isMomSender,
      });
      if (aiParsed?.params) {
        if (!clientName && (aiParsed.params.customer || aiParsed.params.clientName)) {
          clientName = (aiParsed.params.customer || aiParsed.params.clientName)!.trim().toUpperCase();
        }
        if (!amountNum && aiParsed.params.totalLkr) {
          amountNum = aiParsed.params.totalLkr;
        }
        if (!routeStr && (aiParsed.params.startingPoint || aiParsed.params.destination)) {
          routeStr = `${aiParsed.params.startingPoint || "BIA"} to ${aiParsed.params.destination || "Biyagama"}`;
        }
        if (aiParsed.params.vehicleNumber) {
          vehicleNo = aiParsed.params.vehicleNumber;
        }
      }
    }

    if (!clientName || !amountNum) {
      const askDetails =
        `⚠️ *Chithila Transport Invoice විස්තර අවශ්‍යයි*\n\n` +
        `කරුණාකර Client ගේ නම සහ මුදල සඳහන් කරන්න:\n` +
        `_උදා: Chithila invoice client: Hayleys, amount: 45000, route: BIA to Biyagama, lorry: 8993_`;
      await sendEvolutionWhatsApp({ to: senderNumber, message: askDetails });
      return { handled: true, replyText: askDetails };
    }

    routeStr = routeStr || "BIA to Biyagama";

    const routeParts = routeStr.split(/\s+(?:to|-|➔)\s+/i);
    const fromLoc = routeParts[0]?.trim() || "BIA";
    const toLoc = routeParts[1]?.trim() || "Biyagama";

    // Resolve Vehicle Number properly using fleet patterns
    const rawVeh = resolveChithilaVehicleNumber(text);
    if (rawVeh) {
      vehicleNo = rawVeh;
    } else if (vehicleNo) {
      vehicleNo = resolveChithilaVehicleNumber(vehicleNo) || vehicleNo;
    } else {
      const vDigits = (vehMatch ? vehMatch[1] : text).match(/\b(\d{4})\b/);
      if (vDigits) {
        vehicleNo = resolveChithilaVehicleNumber(vDigits[1]) || `WP PP - ${vDigits[1]}`;
      } else {
        vehicleNo = "WP PP - 8993";
      }
    }

    // Resolve Transport Ref No according to system (e.g. H.F.Z - 019)
    let finalRefNo = resolveTransportRefNumber(text);
    if (!finalRefNo) {
      const suggestion = await getNextTransportRefSuggestion().catch(() => ({ seq: 19, refNo: "H.F.Z - 019" }));
      finalRefNo = suggestion.refNo;
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const invNumber = `CTS-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}`;

    const settings = await getCompanySettings().catch(() => null);
    const basePayload = buildDefaultInvoicePayload({
      settings,
      suggestedRefNo: finalRefNo,
    });

    const directInvoiceData: InvoicePayload = {
      ...basePayload,
      invoice_no: invNumber,
      transport_ref_no: finalRefNo,
      invoice_date: todayStr,
      shipper: clientName,
      bill_to: `${clientName}\nSRI LANKA`,
      vehicle_no: vehicleNo,
      transport_from: fromLoc,
      transport_to: toLoc,
      transport_charge: amountNum,
      sub_total: amountNum,
      cheque_payee: settings?.invoice_cheque_payee || "V.H.L. Gunasekara",
    };

    await createPendingAction({
      phone: senderNumber,
      userId: user?.id,
      actionType: "CREATE_INVOICE",
      payload: {
        poId: null,
        poNumber: invNumber,
        invoiceData: directInvoiceData,
        totalBalance: amountNum,
      },
      step: "CONFIRM",
      expiresInMinutes: 15,
    });

    const directPrompt =
      `🧾 *Chithila Transport Invoice Draft*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `• *Ref No:* ${finalRefNo}\n` +
      `• *Invoice No:* ${invNumber}\n` +
      `• *Client:* ${clientName}\n` +
      `• *Amount:* LKR ${amountNum.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
      `• *Vehicle:* ${vehicleNo}\n` +
      `• *Route:* ${fromLoc} ➔ ${toLoc}\n` +
      `• *Date:* ${todayStr}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Reply with a number:\n` +
      `*1* — Confirm & Generate Invoice PDF\n` +
      `*2* — Edit details\n` +
      `*3* — Cancel`;

    await sendEvolutionWhatsApp({ to: senderNumber, message: directPrompt });
    return { handled: true, replyText: directPrompt };
  }

  // 9. Check for Invoice Creation Intent by PO or Ref (e.g. "invoice po 4521", "invoice ref 19", "bill po 4521")
  const invPoMatch = text.match(/(?:invoice|bill|create invoice)\s+(?:po\s+)?([a-zA-Z0-9_-]+)/i);
  const invRefMatch = text.match(/(?:invoice|bill)\s+(?:ref\s+)(\d{1,4})/i);

  if (invRefMatch || invPoMatch) {
    const isRef = Boolean(invRefMatch);
    const identifier = (invRefMatch ? invRefMatch[1] : invPoMatch![1]).trim();

    const [allPos, allHires, settings] = await Promise.all([
      listPORequests({ includeDeleted: false }),
      listTripHires("ALL", { includeDeleted: false }),
      getCompanySettings().catch(() => null),
    ]);

    const bundles = buildRefLookupBundles(allPos, allHires);
    let matchedBundle = null;

    if (isRef) {
      matchedBundle = bundles.find((b) => b.transportRefNo.replace(/\D/g, "") === identifier.replace(/\D/g, "")) || null;
    } else {
      matchedBundle = bundles.find((b) => b.pos.some((p) => p.po_number === identifier)) || null;
    }

    let poRecord = null;
    if (!matchedBundle && !isRef) {
      poRecord = await getPORequestByNumber(identifier);
    } else if (matchedBundle && matchedBundle.pos.length > 0) {
      poRecord = matchedBundle.pos[0];
    }

    if (!matchedBundle && !poRecord) {
      const notFoundMsg = `⚠️ Could not find PO or Ref *${identifier}* to invoice.\nPlease check the number or send _unpaid_ to see pending jobs.`;
      await sendEvolutionWhatsApp({ to: senderNumber, message: notFoundMsg });
      return { handled: true, replyText: notFoundMsg };
    }

    const invoiceData: InvoicePayload = matchedBundle
      ? buildInvoicePayloadFromRefBundle(matchedBundle, settings)
      : buildDefaultInvoicePayload({
          po: poRecord,
          settings,
          suggestedRefNo: poRecord?.transport_ref_no || `H.F.Z ${identifier}`,
        });

    const totalBalance = calculateInvoiceTotalBalance(invoiceData);

    await createPendingAction({
      phone: senderNumber,
      userId: user?.id,
      actionType: "CREATE_INVOICE",
      payload: {
        poId: poRecord?.id || null,
        poNumber: poRecord?.po_number || identifier,
        invoiceData,
        totalBalance,
      },
      step: "CONFIRM",
      expiresInMinutes: 15,
    });

    const confirmPrompt =
      `🧾 *Draft Invoice Preview*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `• *Invoice No:* ${invoiceData.invoice_no}\n` +
      `• *PO Number:* ${poRecord?.po_number || identifier}\n` +
      `• *Vehicle:* ${invoiceData.vehicle_no}\n` +
      `• *Bill To:* ${(invoiceData.bill_to || "").split("\n")[0]}\n` +
      `• *Amount:* LKR ${totalBalance.toLocaleString("en-US")}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Reply with a number:\n` +
      `*1* — Confirm & Generate Invoice PDF\n` +
      `*2* — Edit details\n` +
      `*3* — Cancel`;

    await sendEvolutionWhatsApp({ to: senderNumber, message: confirmPrompt });
    return { handled: true, replyText: confirmPrompt };
  }

  // 9.8 Fast-Path Deletion, Clear All & Cancellation Commands (Expenses, Tasks, Reminders)
  const isExpenseClearAllMatch =
    /(?:clear|wipe|reset|delete|remove)\s+(?:all\s+|every\s+|the\s+)?(?:test\s+)?(?:expenses|viyadam|wiyadam|expense\s+list|viyadam\s+list|wiyadam\s+list)/i.test(text) ||
    /(?:okkoma|okkomma|siyalla|siallama)\s*(?:viyadam|wiyadam|expenses?|bills?)\s*(?:clear|delete|remove|reset|ain|makanna)/i.test(text) ||
    /(?:viyadam|wiyadam|expenses?)\s*(?:okkoma|okkomma|list\s*eka)?\s*(?:clear|reset|delete|ain\s*karanna|ain\s*kranna|makanna)/i.test(text) ||
    /(?:වියදම්|වියදම)\s*(?:ඔක්කොම|සියල්ල|ලැයිස්තුව|ටික)?\s*(?:මකන්න|අයින්\s*කරන්න|clear\s*කරන්න|reset\s*කරන්න)/i.test(text) ||
    /(?:ඔක්කොම|සියලු)\s*වියදම්\s*(?:මකන්න|අයින්\s*කරන්න|clear|reset)/i.test(text) ||
    /(?:start\s+fresh|aluthin\s+patan).*(?:expense|viyadam|wiyadam|වියදම්)/i.test(text) ||
    /(?:clear\s+all.*expenses?|restart\s+(?:the\s+)?app\s+(?:from\s+)?(?:the\s+)?(?:beginning|scratch|start))/i.test(text);

  if (isExpenseClearAllMatch) {
    const existing = await listFamilyExpenses({ limit: 5000 });
    if (!existing.length) {
      const emptyReply = `✨ *Expense List is Already Empty!*\nNo expenses found to clear (RS 0.00).`;
      await sendAssistantReply(emptyReply);
      return { handled: true, replyText: emptyReply };
    }

    const total = existing.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    await createPendingAction({
      phone: senderNumber,
      userId: user?.id,
      actionType: "CLEAR_ALL_EXPENSES",
      payload: { member: "ALL", count: existing.length, total },
      step: "CONFIRM",
      expiresInMinutes: 10,
    });

    const confirmPrompt =
      `⚠️ *Confirm Expense Reset*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `• *Scope:* ALL family expenses\n` +
      `• *Records:* ${existing.length}\n` +
      `• *Total:* RS ${total.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `This will permanently clear these expenses so you can start fresh from RS 0.00.\n\n` +
      `Reply with a number:\n` +
      `*1* — Yes, Clear All Expenses\n` +
      `*3* — Cancel`;

    await sendAssistantReply(confirmPrompt);
    return { handled: true, replyText: confirmPrompt };
  }

  const isExpenseDeleteMatch =
    text.match(/^(?:delete|remove|cancel|undo)\s+(?:last\s+|that\s+|the\s+|my\s+)?(?:expense|viyadam|wiyadam|bill)/i) ||
    text.match(/(?:accidentally|mistake|waradila).*(?:expense|viyadam|wiyadam|bill)/i) ||
    text.match(/^(?:viyadam|wiyadam|viyadama|wiyadama|bill|expense)\s*(?:eka)?\s*(?:ain\s*karanna|ain\s*kranna|delete|remove|cancel|makanna)/i) ||
    text.match(/^(?:delete|remove|ain\s*karanna|makanna)\s*(?:rs\.?|lkr)?\s*([0-9,]+)\s*(?:expense|viyadam|wiyadam)?/i) ||
    text.match(/(?:අන්තිම|වැරදිලා\s*දැම්ම|ඒ)\s*වියදම\s*(?:අයින්\s*කරන්න|මකන්න|delete|remove)/i) ||
    text.match(/(?:රුපියල්|rs\.?|lkr)?\s*([0-9,]+)\s*වියදම\s*(?:අයින්\s*කරන්න|මකන්න)/i);

  if (isExpenseDeleteMatch) {
    const rawAmt = isExpenseDeleteMatch[1] ? parseFloat(isExpenseDeleteMatch[1].replace(/,/g, "")) : undefined;
    const deleted = await deleteLatestFamilyExpense({
      ownerId: senderNumber,
      amount: rawAmt,
      descriptionQuery: rawAmt ? undefined : text,
    });

    if (deleted) {
      const summary = await getFamilyExpenseMonthlySummary();
      const memberLabel = formatFamilyMemberLabel(deleted.member);
      const reply =
        `🗑️ *Family Expense Removed!*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• *Item:* ${deleted.description}\n` +
        `• *For:* ${memberLabel}\n` +
        `• *Amount Removed:* RS ${deleted.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🏠 *Updated Household Spend (${summary.monthName}):* RS ${summary.totalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
        `_වියදම සාර්ථකව delete කරලා අයින් කළා._ ✅`;
      await sendAssistantReply(reply);
      return { handled: true, replyText: reply };
    } else {
      const reply = `⚠️ Delete කිරීමට වියදමක් හමුවුණේ නැත (No matching expense found to delete). Reply "expenses" to see logged items.`;
      await sendAssistantReply(reply);
      return { handled: true, replyText: reply };
    }
  }

  const isTaskDeleteMatch =
    text.match(/^(?:delete\s+task|remove\s+task|delete\s+last\s+task)\s*[:\s]*(.*)/i) ||
    text.match(/^task\s*(?:eka)?\s*(?:delete|remove|ain\s*karanna|ain\s*kranna)\s*(.*)/i);

  if (isTaskDeleteMatch) {
    const titleQuery = (isTaskDeleteMatch[1] || "").trim();
    const deleted = await deleteUserTaskByTitle(senderNumber, titleQuery || undefined);
    if (deleted) {
      const reply =
        `🗑️ *Task Removed!*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• *Deleted Task:* ${deleted.title}\n` +
        `_Task එක Second Brain Action Board එකෙන් සාර්ථකව delete කළා._ ✅`;
      await sendAssistantReply(reply);
      return { handled: true, replyText: reply };
    } else {
      const reply = `⚠️ Delete කිරීමට task එකක් හමුවුණේ නැත (No matching task found). Reply "today" to see active tasks.`;
      await sendAssistantReply(reply);
      return { handled: true, replyText: reply };
    }
  }

  const isReminderCancelMatch =
    text.match(/^(?:cancel\s+reminder|delete\s+reminder|remove\s+reminder)\s*[:\s]*(.*)/i) ||
    text.match(/^reminder\s*(?:eka)?\s*(?:cancel|delete|remove|ain\s*karanna)\s*(.*)/i);

  if (isReminderCancelMatch) {
    const titleQuery = (isReminderCancelMatch[1] || "").trim();
    const cancelled = await cancelReminderByTitle(senderNumber, titleQuery || undefined);
    if (cancelled) {
      const reply =
        `🚫 *Reminder Cancelled!*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• *Reminder:* ${cancelled.title}\n` +
        `_මතක් කිරීම (Reminder) සාර්ථකව cancel කළා._ ⏰❌`;
      await sendAssistantReply(reply);
      return { handled: true, replyText: reply };
    } else {
      const reply = `⚠️ Cancel කිරීමට reminder එකක් හමුවුණේ නැත (No matching active reminder found).`;
      await sendAssistantReply(reply);
      return { handled: true, replyText: reply };
    }
  }

  // 10. Direct Expense Fast-Path (Home & Family Financial Manager: Mom, Dad, Home, Me)
  const expenseFastMatch =
    text.match(
      /^(ammata|ammage|amma|thaththata|thaththage|thaththa|current\s*bill|water\s*bill|wifi\s*bill|electricity\s*bill|gedara\s*badu|kade\s*giya|diesel|thela?|lunch|tea|food|bath|class\s*fees|repair|tyre|service)\s*(?:rs\.?|lkr)?\s*([0-9,]+)(?:\s*(?:gewwa|gaththa|dunna))?/i
    ) ||
    text.match(/^(?:bought|paid|spent|gewwa|gaththa)\s+(.+?)\s*(?:rs\.?|lkr)?\s*([0-9,]+)/i);

  if (expenseFastMatch) {
    const rawAmt = (expenseFastMatch[2] || "").replace(/,/g, "");
    const amountNum = parseFloat(rawAmt) || 0;

    if (amountNum > 0) {
      const { member, category, description } = detectFamilyMemberAndCategory(text);
      const expenseRecord = await createFamilyExpense({
        ownerId: senderNumber,
        member,
        amount: amountNum,
        category,
        description,
      });

      const summary = await getFamilyExpenseMonthlySummary();
      const expenseReply = await formatFamilyExpenseLoggedReply(expenseRecord, summary);

      await sendAssistantReply(expenseReply);
      return { handled: true, replyText: expenseReply };
    }
  }

  // 11. Check for Document Dispatch Intent (e.g. "send documents for po 4521", "send po 4521 documents", "submit po 4521")
  const sendDocsMatch =
    text.match(/(?:send\s+(?:po\s+)?(?:docs|documents)|submit\s+po)\s*(?:for\s+)?(?:po\s+)?([a-zA-Z0-9_-]+)/i) ||
    text.match(/send\s+po\s+([a-zA-Z0-9_-]+)\s+(?:docs|documents)/i);

  if (sendDocsMatch) {
    const poNum = sendDocsMatch[1].trim();
    const po = await getPORequestByNumber(poNum);

    if (!po) {
      const missingMsg = `⚠️ Could not find PO *${poNum}* on the dashboard.`;
      await sendEvolutionWhatsApp({ to: senderNumber, message: missingMsg });
      return { handled: true, replyText: missingMsg };
    }

    const docCount = (po.documents || []).length;
    if (docCount === 0) {
      const noDocsMsg =
        `⚠️ *No Driver Documents Uploaded Yet for PO ${po.po_number}*\n\n` +
        `Drivers must scan the documents via the driver upload portal, or files must be uploaded via dashboard before sending.`;
      await sendEvolutionWhatsApp({ to: senderNumber, message: noDocsMsg });
      return { handled: true, replyText: noDocsMsg };
    }

    await createPendingAction({
      phone: senderNumber,
      userId: user?.id,
      actionType: "SEND_DOCUMENTS",
      payload: { poId: po.id, poNumber: po.po_number, docCount },
      step: "CONFIRM",
      expiresInMinutes: 15,
    });

    const confirmPrompt =
      `📬 *Send Document Bundle for PO ${po.po_number}*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `• *PO Number:* ${po.po_number}\n` +
      `• *Files Attached:* ${docCount} scanned documents (ZIP Bundle)\n` +
      `• *Vehicle:* ${po.vehicle_no || "N/A"}\n` +
      `• *Dispatch Mode:* Reply-All Email Thread\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Reply with a number:\n` +
      `*1* — Confirm & Send Reply-All Email\n` +
      `*3* — Cancel`;

    await sendEvolutionWhatsApp({ to: senderNumber, message: confirmPrompt });
    return { handled: true, replyText: confirmPrompt };
  }

  // 10. Check for Memorae Second Brain Intents (Reminders, Facts, Lists, Kanban Tasks, Today)
  const brainIntent = parseSecondBrainIntent(text);
  if (brainIntent.intent !== "UNKNOWN") {
    const brainReply = await executeSecondBrainCommand({
      userIdOrPhone: senderNumber,
      userName: user?.full_name || (isDad ? "Dad" : "User"),
      isDad,
      intent: brainIntent,
    });
    await sendAssistantReply(brainReply);
    return { handled: true, replyText: brainReply };
  }

  // 11. General Transport Lookups & Existing Commands
  const transportReply = await processGeneralTransportQuery(text);
  if (transportReply) {
    await sendAssistantReply(transportReply);
    return { handled: true, replyText: transportReply };
  }

  // 12. Only respond to explicit greetings, help, identity, or timetable requests.
  // Silently ignore random chatter, acknowledgements, or unrelated messages so Sera never spams unwanted replies!
  const isExplicitConversationalTrigger =
    /^(who\s*are\s*you|oya\s*kauda|kauda\s*oya|nama\s*mokakda|oyage\s*nama|what\s*is\s*your\s*name|help|menu|commands|\?|\/?(?:call|live\s*call|voice\s*call|call\s*me)|hi|hello|hey|good\s*morning|good\s*evening|suba\s*udasanak|suba\s*rathriyak|kohomada|sera|සේරා)\b/i.test(lower) ||
    /ඔයා\s*කවුද|ඔයාගේ\s*නම|timetable|time\s*table|කාලසටහන/i.test(text);

  if (!isExplicitConversationalTrigger) {
    console.log(`[SILENTLY IGNORED UNWANTED FALLBACK] Sender: ${senderNumber}, text: "${text}"`);
    return { handled: true, ignored: "non_command_silent" };
  }

  const friendlyReply = generateFriendlyAssistantResponse(text, isMomSender ? "Mom" : (user?.full_name || (isDad ? "Dad" : "User")));
  await sendAssistantReply(friendlyReply);
  return { handled: true, replyText: friendlyReply };
}

/**
 * Generates a warm, friendly, Singlish/Sinhala assistant response like a close buddy (Memorae style).
 * Never outputs robotic errors or commands menus unless explicitly requested.
 */
export function generateFriendlyAssistantResponse(text: string, senderName?: string): string {
  const clean = text.trim();
  const lower = clean.toLowerCase();
  const isMom = Boolean(senderName?.toLowerCase().includes("mom") || senderName?.toLowerCase().includes("amma"));
  const isDad = Boolean(senderName?.toLowerCase().includes("dad") || senderName?.toLowerCase().includes("thaththa"));

  // 0. Identity query ("who are you", "oya kauda", "kauda oya", "nama mokakda", "your name")
  if (
    /^(who\s*are\s*you|oya\s*kauda|kauda\s*oya|nama\s*mokakda|oyage\s*nama|what\s*is\s*your\s*name)\b/i.test(lower) ||
    lower.includes("oya kauruda") ||
    lower.includes("ඔයා කවුද") ||
    lower.includes("ඔයාගේ නම")
  ) {
    if (isMom) {
      return `අම්මේ, මම සේරා (Sera)! ☁️💜 අම්මාගේ දෛනික වැඩ, කාලසටහන්, බඩු ලැයිස්තු සහ මතක් කිරීම් පිළිවෙලට ලෑස්ති කරලා දෙන අම්මාගේ පෞද්ගලික Second Brain සහායිකාව. අම්මාට මගෙන් ඕනෑම උදව්වක් ලබාගන්න පුළුවන්! 😊`;
    }
    return `Mama Sera! ☁️💜 Oyaage personal Second Brain and logistics assistant. Wada tika schedule karanna, reminders daanna, lists hadanna, wiyadam note karanna saha lorry passes/invoices hadanna mama innawa! Monawada ada api karanne? 🚀`;
  }

  // 1. Explicit Help query
  if (lower === "help" || lower === "menu" || lower === "commands" || lower === "?") {
    if (isMom) {
      return (
        `🌸 *සේරා (Sera) — අම්මාගේ Second Brain සහායක* 🌸\n\n` +
        `අම්මේ, මට අම්මාගේ දෛනික වැඩ පහසු කරන්න මේ දේවල් කරන්න පුළුවන්:\n\n` +
        `• *කාලසටහන (Timetable):* "මට දවසේ timetable එකක් හදලා දෙන්න"\n` +
        `• *මතක් කිරීම් (Reminders):* "හෙට උදේ 9ට බෙහෙත් බොන්න මතක් කරන්න"\n` +
        `• *වියදම් සටහන් (Expenses):* "කඩේ ගියා 3500", "කරන්ට් බිල් ගෙව්වා 12000"\n` +
        `• *බඩු ලැයිස්තු (Lists):* "ගෙදරට ගේන්න ඕන බඩු ලැයිස්තුවට පරිප්පු දාන්න"\n` +
        `• *දවසේ සැලසුම (Daily Briefing):* "අද මොනවද තියෙන්නේ"\n\n` +
        `අම්මාට ඕනෑම දෙයක් Voice Message එකකින් හෝ Text එකකින් එවන්න, මම පිළිවෙලට කරලා දෙන්නම්! ❤️`
      );
    }
    return (
      `☁️ *Sera — Your Second Brain & Operations Assistant* ☁️\n\n` +
      `*🪖 Operations:*\n` +
      `• *Pass:* _Pass for Bandara 8993 tomorrow_\n` +
      `• *Ref Lookup:* _ref 019_\n` +
      `• *PO Lookup:* _po 6530010449_\n` +
      `• *Unpaid Balances:* _unpaid_\n` +
      `• *Passes History:* _passes_\n\n` +
      `*🧠 Second Brain:*\n` +
      `• *Reminders:* _Remind me Friday to renew domain_\n` +
      `• *Memories:* _Remember Nimal gave 42,000 for BIA hire_\n` +
      `• *Recall:* _What price did we give Nimal?_\n` +
      `• *Lists:* _Add diesel receipt to my list_ | _list_\n` +
      `• *Daily Briefing:* _today_ or _ada monawada thiyenne_\n` +
      `• *Timetables:* _ko timetable eka_ | _mage wada_\n` +
      `• *Voice Notes:* Send any Sinhala voice note to hear voice replies!\n\n` +
      `Send any voice note or message anytime!`
    );
  }

  // Live Call query
  if (/^\/?(?:call|live\s*call|voice\s*call|call\s*me)\b/i.test(lower) || lower.includes("gemini live")) {
    return (
      `📞 *Gemini Live & WhatsApp Voice Options*\n\n` +
      `1. 🎙️ *Voice Notes (Walkie-Talkie Mode):*\n` +
      `ඔයාට ඕනෑම වෙලාවක WhatsApp Voice Note එකක් එවන්න පුළුවන්. මම ඒකට සවන් දීලා, තත්පර කිහිපයකින් සිංහල Voice Note (TTS) එකකින්ම කෙලින්ම උත්තර දෙන්නම්! (No typing needed!)\n\n` +
      `2. ⚡ *Gemini Live Direct Call (WebRTC):*\n` +
      `WhatsApp VoIP calls end-to-end encrypted නිසා WhatsApp ඇමතුම් සෘජුවම stream කරන්න බැහැ. ඒ වෙනුවට duplex real-time WebRTC Live Audio call එකක් හරහා real-time Gemini Live එක්ක කතා කරන්න පුළුවන්.\n\n` +
      `දැනට පහසුවෙන්ම WhatsApp Voice Note එකක් එවන්න, මම සිංහලෙන්ම Voice එකකින් උත්තර දෙන්නම්! 😊`
    );
  }

  // Direct Timetable / Routine query
  if (/timetable|time\s*table|schedule|කාලසටහන|routine|mage\s*wada|මගේ\s*වැඩ/i.test(lower)) {
    if (isMom || /amma|අම්මා|gedara\s*amma|interval|redi|washing/i.test(lower)) {
      return formatTimetableForWhatsApp(getAmmiDefaultTimetable("admin"));
    }
    return formatTimetableForWhatsApp(getChithilaDefaultTimetable("admin"));
  }

  // 2. Greetings & Casual affirmation
  if (
    /^(hi|hello|hey|kohomada|machan|mchn|bro|ah|oi|suba udasanak|suba rathriyak|good morning|good evening)\b/i.test(lower) ||
    lower === "ela" ||
    lower === "elakiri" ||
    lower === "ow" ||
    lower === "hari"
  ) {
    if (isMom) {
      return `ආයුබෝවන් අම්මේ! කොහොමද? අද මොනවද කරන්න තියෙන්නේ? අම්මාගේ වැඩ වලට උදව් කරන්න මම හැමවෙලේම ලෑස්තියි! 😊❤️`;
    }
    if (isDad) {
      return `ආයුබෝවන් තාත්තේ! කොහොමද? අද මොනවද තියෙන වැඩ? ලොරි පාස් එකක් හෝ වෙනත් උදව්වක් අවශ්‍යද? මම ලෑස්තියි! 🚚`;
    }
    return `Machan! Kohomada ithin? Ada monawada wada thiyenne? Pass ekak daanna da, reminder ekak daanna da, nathnam monawa hari mathak karala thiyanna da? Mama innawa help ekata! 🚀`;
  }

  // 3. Activity / Schedule statement (e.g. "ada palliye practice yanna thiyenawa bn", "wadata yanawa", "kade yanawa")
  if (
    /practice|palliye|church|pansal|clz|class|lecture|office|gedara|kade|match|trip|meeting|yanna|yanawa|thiyenawa|thiyenwa|thiyenne|inawa|inne|bn|bng/i.test(lower)
  ) {
    if (isMom) {
      return `අම්මේ, මට තේරුණා! මේ ගැන අම්මාට අමතක නොවෙන්න මම reminder එකක් දාලා තියන්නද? වෙලාව කිව්වොත් මම මතක් කරන්නම්. 😊`;
    }
    if (isDad) {
      return `තාත්තේ, මට තේරුණා! මේ ගැන අමතක නොවෙන්න reminder එකක් දාලා තියන්නද? වෙලාව කිව්වොත් මම මතක් කරන්නම්.`;
    }
    return `Elakiri machan! Eka amathaka novi inna mama reminder ekak daala thiyannada? වෙලාව කියන්න මම reminder එකක් දාන්නම්. 😊`;
  }

  // 4. Memory / Note intent
  if (/remember|note|mathaka|save|liyapanko|liypn/i.test(lower)) {
    if (isMom) {
      return `හරි අම්මේ! මම ඒක සටහන් කරගන්නම්. ලැයිස්තුවකට දාන්නද, නැත්නම් මතක් කිරීමක් (reminder) දාන්නද? මට විස්තර කියන්න අම්මේ. 👍`;
    }
    return `Hari machan! Mama eka note karaganna puluwan. Eka list ekata danna da, nathnam reminder ekak danna da? Mata wisthara kiyanna. 👍`;
  }

  // 5. Sinhala script response
  const isSinhala = /[\u0D80-\u0DFF]/.test(clean);
  if (isSinhala) {
    if (isMom) {
      return `අම්මේ, මට පැහැදිලිව තේරුණා. මේ ගැන මම අම්මාට reminder එකක් දාලා තියන්නද, නැත්නම් වෙනත් විදියකට සටහන් කරගන්නද? මොකක්ද මම කරලා දෙන්න ඕනෙ කියලා කියන්න. 😊`;
    }
    return `එළකිරි මචං! මට තේරුණා. මේ ගැන මම reminder එකක් දාලා තියන්නද, නැත්නම් note එකක් විදියට save කරන්නද? මොකක්ද මම කරන්න ඕනෙ කියලා කියන්න. 😊`;
  }

  // 6. Never dump Ammi's timetable randomly unless actually requested!
  if (isMom) {
    return `අම්මේ, මට තේරුණා. උදව්වක් අවශ්‍ය නම් කියන්න අම්මේ (උදා: "timetable එක", "ලැයිස්තුව", "වියදම්" හෝ "හෙට 9ට මතක් කරන්න"). 😊`;
  }
  return `Oya kiyapu eka mata pahadili uneth na. Reminder, list, expense, pass hari invoice ekak hadanna one nam mata kiyanna — mama ready! ☁️`;
}

/**
 * Detects family member and category from text for Home & Family Financial Manager
 */
export function detectFamilyMemberAndCategory(rawText: string): {
  member: FamilyMember;
  category: string;
  description: string;
  amount: number;
} {
  const clean = rawText.trim();
  const lower = clean.toLowerCase();

  // 1. Detect Member (MOM, DAD, HOME, ME)
  let member: FamilyMember = "ME";
  if (/\b(amma|ammata|ammage|mom|mother|අම්මා|අම්මට|අම්මගේ)\b/i.test(lower)) {
    member = "MOM";
  } else if (/\b(thaththa|thaththata|thaththage|dad|father|lorry|තාත්තා|තාත්තට|තාත්තගේ)\b/i.test(lower)) {
    member = "DAD";
  } else if (/\b(gedara|gedarata|current|water|electricity|wifi|dialog|slt|peotv|ceb|waterboard|bill|gas|house|ගෙදර|කරන්ට්|වතුර|බිල්)\b/i.test(lower)) {
    member = "HOME";
  }

  // 2. Detect Category
  let category = "General";
  if (/\b(beheth|medicine|pharmacy|clinic|doctor|hospital|tablet|panadol|syrup|test|channelling)\b/i.test(lower)) {
    category = "Medical & Health";
  } else if (/\b(current|electricity|water|wifi|dialog|slt|ceb|waterboard|bill|reload|recharge|gas|peotv)\b/i.test(lower)) {
    category = "Utilities & Bills";
  } else if (/\b(kade|keells|cargills|badu|vegetable|pol|rice|groceries|supermarket|fish|chicken|piti)\b/i.test(lower)) {
    category = "Groceries & House";
  } else if (/\b(diesel|petrol|fuel|thela?|oil|service|repair|tyre|wash|grease)\b/i.test(lower)) {
    category = "Fuel & Vehicle";
  } else if (/\b(lunch|dinner|breakfast|tea|bath|kema|food|snack|restaurant|hotel|bites|bakery|shorties)\b/i.test(lower)) {
    category = "Food & Dining";
  } else if (/\b(class|fees|tuition|books|stationery|exam|course|clz)\b/i.test(lower)) {
    category = "Education";
  } else if (/\b(shirt|tshirt|shoes|clothes|gym|salon|haircut|shopping|pant|dress)\b/i.test(lower)) {
    category = "Personal & Shopping";
  }

  // 3. Extract Amount
  const amtMatch = clean.match(/(?:rs\.?|lkr)?\s*([0-9]{2,3}(?:,[0-9]{3})*|[0-9]{2,7})(?:\.\d{2})?\b/i);
  let amount = 0;
  if (amtMatch) {
    amount = parseFloat(amtMatch[1].replace(/,/g, "")) || 0;
  }

  // 4. Description
  const description =
    clean
      .replace(/(?:rs\.?|lkr)\s*([0-9,]+)/i, "")
      .replace(/\b[0-9,]{3,}\b/, "")
      .replace(/\s+/g, " ")
      .trim() || clean;

  return { member, category, description, amount };
}

export function formatFamilyMemberLabel(member: FamilyMember): string {
  switch (member) {
    case "MOM":
      return "👩 Amma (Mom)";
    case "DAD":
      return "👨 Thaththa (Dad)";
    case "HOME":
      return "🏡 Home & Utilities";
    case "ME":
      return "🧑 Chithila (Me)";
    default:
      return "📦 Other";
  }
}

export async function formatFamilyExpenseLoggedReply(
  expense: FamilyExpenseRecord,
  summary: any
): Promise<string> {
  const memberLabel = formatFamilyMemberLabel(expense.member);
  const memberTotal = summary.byMember[expense.member] || expense.amount;
  const householdTotal = summary.totalAmount || expense.amount;

  return (
    `💳 *Family Expense Logged!*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `👤 *For:* ${memberLabel}\n` +
    `🏷️ *Category:* ${expense.category}\n` +
    `📝 *Item:* ${expense.description}\n` +
    `💵 *Amount:* RS ${expense.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `📊 *${memberLabel.split(" ")[1] || "Member"}'s Spend (${summary.monthName}):* RS ${memberTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
    `🏠 *Total Home Spend (${summary.monthName}):* RS ${householdTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n\n` +
    `_Reply "expenses" anytime to see the full family monthly report._`
  );
}

export async function formatFamilyExpenseSummaryReply(
  memberFilter?: FamilyMember | "ALL",
  period: "TODAY" | "THIS_MONTH" | "LAST_MONTH" = "THIS_MONTH"
): Promise<string> {
  if (period === "TODAY") {
    const daily = await getFamilyExpenseDailySummary();
    let reply =
      `🏠 *Today's Family Expenses* (${daily.date})\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `💰 *Total Today:* RS ${daily.total.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n\n` +
      `👥 *By Member:*\n` +
      `• 🧑 Me: RS ${daily.byMember.ME.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
      `• 👩 Amma: RS ${daily.byMember.MOM.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
      `• 👨 Thaththa: RS ${daily.byMember.DAD.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
      `• 🏡 Home: RS ${daily.byMember.HOME.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n\n`;

    if (daily.items.length) {
      reply +=
        `📝 *Entries Today:*\n` +
        daily.items
          .map((i) => `• ${formatFamilyMemberLabel(i.member).slice(0, 2)} ${i.description}: RS ${i.amount.toLocaleString("en-US")}`)
          .join("\n");
    } else {
      reply += `_No expenses logged yet today._`;
    }
    return reply;
  }

  const summary = await getFamilyExpenseMonthlySummary({ member: memberFilter });

  let reply =
    `🏠 *Family Financial Overview*\n` +
    `📅 *${summary.monthName} ${summary.year}*\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    `💰 *Total Household Spend:* RS ${summary.totalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n\n` +
    `👥 *Breakdown by Family Member:*\n` +
    `• 🧑 *Me (Chithila):* RS ${summary.byMember.ME.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
    `• 👩 *Amma (Mom):* RS ${summary.byMember.MOM.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
    `• 👨 *Thaththa (Dad):* RS ${summary.byMember.DAD.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
    `• 🏡 *Home & Utilities:* RS ${summary.byMember.HOME.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n\n`;

  const topCategories = Object.entries(summary.byCategory)
    .sort(([, a], [, b]) => b - a)
    .slice(0, 5);

  if (topCategories.length) {
    reply +=
      `📂 *Top Spending Categories:*\n` +
      topCategories.map(([cat, amt]) => `• ${cat}: RS ${amt.toLocaleString("en-US", { minimumFractionDigits: 2 })}`).join("\n") +
      `\n\n`;
  }

  if (summary.recentExpenses.length) {
    reply +=
      `📝 *Recent Expenses:*\n` +
      summary.recentExpenses
        .slice(0, 5)
        .map(
          (e) =>
            `• ${e.expense_date.slice(5)}: ${formatFamilyMemberLabel(e.member).slice(0, 2)} ${e.description} (RS ${e.amount.toLocaleString("en-US")})`
        )
        .join("\n") +
      `\n\n`;
  }

  reply += `💡 _Tip: You can log an expense anytime, e.g. "Ammata beheth 4500", "Current bill 12500", "Kade giya 3200"._`;
  return reply;
}

/**
 * Handles PO, Ref, Unpaid, and Summary lookups
 */
export async function processGeneralTransportQuery(text: string): Promise<string | null> {
  const q = text.trim().toLowerCase();

  // Fast direct Home & Family expenses summary command
  if (
    q === "expenses" ||
    q === "expense" ||
    q === "viyadam" ||
    q === "expenses summary" ||
    q === "viyadam summary" ||
    q === "family expenses"
  ) {
    return await formatFamilyExpenseSummaryReply("ALL", "THIS_MONTH");
  }

  // 1. Explicit Help query
  if (q === "help" || q === "menu" || q === "commands" || q === "?") {
    return (
      `🤖 *Seranex & Chithila Transport Assistant*\n\n` +
      `*Operational Commands:*\n` +
      `• *pass <driver> <vehicle> <date>* — e.g. _Pass for Bandara 8993 tomorrow_\n` +
      `• *add po <number>* — e.g. _Add PO 4521 for Hayleys_\n` +
      `• *invoice po <number>* — e.g. _Invoice PO 4521_\n` +
      `• *send documents <po>* — e.g. _Send documents for PO 4521_\n` +
      `• *ref <number>* — e.g. _ref 019_ or _ref 19_\n` +
      `• *po <number>* — e.g. _po 6530010449_\n` +
      `• *unpaid* — Total unpaid money & overdue list\n` +
      `• *passes* — View recent Air Force passes\n\n` +
      `*Personal & Memorae Commands:*\n` +
      `• *remind me <time> to <task>* — e.g. _Remind me Friday to renew domain_\n` +
      `• *remind dad <time> to <task>* — Delegated reminder\n` +
      `• *remember <fact>* — e.g. _Remember we gave Nimal LKR 42,000 for BIA hire_\n` +
      `• *recall <query>* — e.g. _What price did we give Nimal?_\n` +
      `• *add <item> to my list* — e.g. _Add diesel receipt to my list_\n` +
      `• *list* — View active checklist\n` +
      `• *add task: <title>* — Add to Kanban board\n` +
      `• *today* — Morning briefing & action plan\n\n` +
      `Send any command anytime!`
    );
  }

  // 2. Recent passes list
  if (q === "passes" || q === "pass list" || q === "airforce list") {
    const passes = await listAirforcePasses(5);
    if (!passes.length) {
      return `🪖 No recent Air Force passes on file. Send _Pass for Bandara 8993 tomorrow_ to create one!`;
    }
    const list = passes
      .map(
        (p, i) =>
          `${i + 1}. *${p.pass_ref}* (${p.vehicle_number})\n` +
          `   👤 Driver: ${p.driver_name}\n` +
          `   📅 Date: ${p.visit_date} | Status: *${p.status}*`
      )
      .join("\n\n");
    return `🪖 *Recent Air Force BIA Passes:*\n\n${list}`;
  }

  const [allPos, allHires] = await Promise.all([
    listPORequests({ includeDeleted: false }),
    listTripHires("ALL", { includeDeleted: false }),
  ]);

  // 3. Ref lookup
  const refMatch = q.match(/(?:ref|hfz|h\.f\.z)[^\d]*(\d{1,4})/i);
  if (refMatch) {
    const numPart = refMatch[1].padStart(3, "0");
    const bundles = buildRefLookupBundles(allPos, allHires);
    const bundle = bundles.find(
      (b) =>
        b.transportRefNo.toLowerCase().includes(numPart) ||
        b.transportRefNo.toLowerCase().replace(/[^0-9]/g, "") === String(Number(numPart))
    );

    if (!bundle) {
      return `❌ No record found for Ref *${refMatch[0].toUpperCase()}* in the system.`;
    }

    const inv = buildInvoicePayloadFromRefBundle(bundle);
    const totalAmount = calculateInvoiceTotalBalance(inv);
    const firstPo = bundle.pos[0];
    const payStatus = bundle.pos.some((p) => p.payment_status === "PAID")
      ? "PAID ✅"
      : bundle.pos.some((p) => p.payment_status === "INVOICED")
        ? "INVOICED / UNPAID ⏳"
        : "UNBILLED 📝";

    const receivedAmt = Number(firstPo?.received_amount || bundle.hire?.received_amount || 0);
    const balance = Math.max(0, totalAmount - receivedAmt);

    return (
      `🚚 *Ref ${bundle.transportRefNo} Details:*\n` +
      `📅 *Date:* ${inv.invoice_date || bundle.hire?.trip_date || "-"}\n` +
      `🚛 *Vehicle:* ${inv.vehicle_no || "-"}\n` +
      `📍 *Route:* ${inv.transport_from || "Free Zone"} ➔ ${inv.transport_to || inv.shipper || "-"}\n` +
      `📦 *Cusdec:* ${inv.cusdec_no || "-"}\n` +
      `📋 *PO(s):* ${inv.po_numbers || "None"}\n` +
      `💰 *Total Billed:* RS ${totalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
      `💳 *Payment:* ${payStatus}` +
      (receivedAmt > 0 ? ` (Recv: RS ${receivedAmt.toLocaleString("en-US")}, Bal: RS ${balance.toLocaleString("en-US")})` : "") +
      `\n📁 *Files:* ${(bundle.hire?.staged_docs?.length || 0) + bundle.pos.reduce((s, p) => s + (p.documents?.length || 0), 0)} attached`
    );
  }

  // 4. PO lookup (e.g. "po 6530010449", "po# 6530010449", or standalone 10-digit PO number)
  let poNum: string | null = null;
  let isExplicitPo = false;
  const explicitPoMatch = q.match(/\b(?:po|po\s*#|p\.o\.?|purchase\s*order)\s*[:=\-#]?\s*([0-9]{6,12})\b/i);
  if (explicitPoMatch) {
    poNum = explicitPoMatch[1];
    isExplicitPo = true;
  } else {
    const rawTrim = q.trim();
    // Standalone 8-12 digit number that is NOT a Sri Lankan phone number (07x, 011x, 94x) or NIC
    if (/^[0-9]{8,12}$/.test(rawTrim) && !rawTrim.startsWith("07") && !rawTrim.startsWith("011") && !rawTrim.startsWith("94") && !rawTrim.startsWith("0")) {
      poNum = rawTrim;
    }
  }

  // Strict Phone Number & Non-PO Guard: Sri Lankan numbers are NEVER POs!
  if (poNum && (poNum.startsWith("07") || poNum.startsWith("011") || poNum.startsWith("94") || (poNum.length === 10 && poNum.startsWith("0")))) {
    poNum = null;
  }

  if (poNum) {
    // If it looks like a phone number (e.g. starts with 07, 011, 94, or 10 digits starting with 0), NEVER treat as PO!
    if (poNum.startsWith("07") || poNum.startsWith("011") || poNum.startsWith("94") || (poNum.length === 10 && poNum.startsWith("0"))) {
      return null;
    }
    // If the message has conversational context or memory/contact/recall/save words, fall through to AI Brain!
    if (
      q.includes("phone") ||
      q.includes("number") ||
      q.includes("numbr") ||
      q.includes("amma") ||
      q.includes("recall") ||
      q.includes("save") ||
      q.includes("dapan") ||
      q.includes("kiyapan") ||
      q.includes("deepan") ||
      q.includes("balapan") ||
      q.includes("mokakda") ||
      q.includes("nic")
    ) {
      return null;
    }

    const po = allPos.find((p) => p.po_number === poNum || p.po_number.includes(poNum));

    if (!po) {
      const isStrictPoQuery = /^(?:check\s+|view\s+|find\s+|show\s+|get\s+)?(?:po|p\.o\.|purchase\s*order)\s*#?\s*[:=\-#]?\s*\d+$/i.test(q.trim());
      if (isStrictPoQuery) {
        return `❌ No PO found for *${poNum}*.`;
      }
      // If not explicitly requested as standalone PO, don't block AI Brain
      return null;
    }

    const amt = Number(po.invoice_amount) || 0;
    const recv = Number(po.received_amount) || 0;
    const bal = Math.max(0, amt - recv);

    return (
      `📋 *PO #${po.po_number} Details:*\n` +
      `🔖 *Ref No:* ${po.ref_no || po.transport_ref_no || "-"}\n` +
      `📅 *Date:* ${po.cusdec_close_on || po.created_at.slice(0, 10)}\n` +
      `🚛 *Vehicle:* ${po.vehicle_no || "-"}\n` +
      `📦 *Cusdec:* ${po.cusdec_no || "-"}\n` +
      `🔄 *Status:* ${po.status}\n` +
      `💰 *Billed Amount:* RS ${amt.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
      `💳 *Payment:* ${po.payment_status || "UNBILLED"}` +
      (recv > 0 ? ` (Recv: RS ${recv.toLocaleString("en-US")}, Bal: RS ${bal.toLocaleString("en-US")})` : "") +
      `\n📁 *Docs Attached:* ${po.documents?.length || 0}`
    );
  }

  // 5. Unpaid / Overdue
  if (q.includes("unpaid") || q.includes("due") || q.includes("pending") || q.includes("salli")) {
    let totalUnpaid = 0;
    let unpaidCount = 0;
    const overdueList: Array<{ ref: string; po: string; bal: number; days: number }> = [];
    const now = Date.now();

    for (const po of allPos) {
      if (po.payment_status === "PAID") continue;
      const billed = Number(po.invoice_amount) || 0;
      const received = Number(po.received_amount) || 0;
      const due = Math.max(0, billed - received);
      if (billed > 0 && due <= 0) continue;

      const effectiveDue = due > 0 ? due : billed;
      totalUnpaid += effectiveDue;
      unpaidCount++;

      const dateStr = po.cusdec_close_on || po.created_at.slice(0, 10);
      const days = dateStr ? Math.max(0, Math.floor((now - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24))) : 0;

      overdueList.push({
        ref: po.ref_no || "-",
        po: po.po_number,
        bal: effectiveDue,
        days,
      });
    }

    overdueList.sort((a, b) => b.days - a.days);
    const topOldest = overdueList.slice(0, 5);

    const breakdown = topOldest
      .map(
        (item, i) =>
          `${i + 1}. *${item.ref}* (PO ${item.po}): RS ${item.bal.toLocaleString("en-US")} (${item.days}d ago)`
      )
      .join("\n");

    return (
      `💰 *Unpaid / Pending Balances Summary:*\n\n` +
      `• *Total Pending:* RS ${totalUnpaid.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
      `• *Pending Invoices:* ${unpaidCount} items\n\n` +
      `*Oldest Outstanding Items:*\n${breakdown || "No items overdue!"}\n\n` +
      `_Tip: Reply with 'ref <num>' for details of any trip._`
    );
  }

  // 6. Today / Summary
  if (q.includes("today") || q.includes("summary") || q.includes("report")) {
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayPos = allPos.filter((p) => (p.created_at || "").slice(0, 10) === todayIso);
    const todayHires = allHires.filter((h) => (h.trip_date || h.created_at || "").slice(0, 10) === todayIso);

    const submittedToday = todayPos.filter((p) => p.status === "SUBMITTED").length;
    const totalUnpaid = allPos
      .filter((p) => p.payment_status !== "PAID")
      .reduce((s, p) => s + (Number(p.invoice_amount) || 0) - (Number(p.received_amount) || 0), 0);

    return (
      `📊 *Daily Dispatch Summary (${todayIso})*\n\n` +
      `• 🚛 *Trips Recorded Today:* ${todayHires.length}\n` +
      `• 📋 *POs Created Today:* ${todayPos.length}\n` +
      `• 📤 *POs Submitted to Hayleys:* ${submittedToday}\n` +
      `• 💰 *Overall Unpaid Total:* RS ${totalUnpaid.toLocaleString("en-US")}\n\n` +
      `Type *help* for more commands.`
    );
  }

  return null;
}
