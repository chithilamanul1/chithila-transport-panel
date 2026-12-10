import {
  createAirforcePass,
  createManualPORequest,
  createPendingAction,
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
  listUsers,
  logAudit,
  recordWaMessage,
  updateAirforcePassStatus,
  updatePendingActionStatus,
  updatePORequestDetails,
} from "./db";
import { generateAirForcePassPdf } from "./airforcePassPdf";
import { sendAirforcePassEmail } from "./airforceEmail";
import { readStoredFile, saveStoredFile } from "./storage";
import { sendEvolutionMedia, sendEvolutionWhatsApp } from "./evolution";
import { canonicalSriLankaNumber } from "./notify";
import { buildRefLookupBundles } from "./refMatcher";
import {
  buildDefaultInvoicePayload,
  buildInvoicePayloadFromRefBundle,
  calculateInvoiceTotalBalance,
} from "./invoiceDefaults";
import { generateChithilaInvoicePdf } from "./invoicePdf";
import { dispatchPoDocuments } from "./poDispatch";
import { parseSecondBrainIntent, executeSecondBrainCommand, processBrainDump } from "./secondBrain";
import { parseAssistantBrainIntentWithAI } from "./ai";
import type { AirforcePassRecord, InvoicePayload, PortalUser } from "./types";

export interface InboundWhatsAppMessage {
  messageId: string;
  remoteJid: string;
  senderPhone: string;
  fromMe: boolean;
  body: string;
  mediaUrl?: string;
  rawPayload?: any;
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
export async function isAllowlistedSender(phone: string): Promise<{ authorized: boolean; user?: PortalUser | null; isDad?: boolean }> {
  const clean = canonicalSriLankaNumber(phone) || phone.replace(/\D/g, "");
  if (!clean) return { authorized: false };

  // 1. Check user by phone in portal users
  const user = await findUserByPhone(clean);
  if (user && user.is_active) {
    const isDad = user.role === "ADMIN" || clean.endsWith("775220563") || clean.endsWith("774139621");
    return { authorized: true, user, isDad };
  }

  // 2. Check company settings phone numbers (Dad's numbers)
  const settings = await getCompanySettings().catch(() => null);
  const primaryPhones = `${settings?.phone_primary || ""} ${settings?.phone_secondary || ""}`;
  const phoneDigits = primaryPhones.replace(/\D/g, "");
  if (phoneDigits.includes(clean.slice(-9))) {
    return { authorized: true, isDad: true };
  }

  // 3. Environment overrides
  const envAdminsRaw = `${process.env.WHATSAPP_ADMIN_NUMBERS || ""} ${process.env.ADMIN_WHATSAPP_NUMBER || ""}`;
  const envAdmins = envAdminsRaw.split(/[,; ]+/);
  for (const envNum of envAdmins) {
    const cleanEnv = canonicalSriLankaNumber(envNum);
    if (cleanEnv && cleanEnv === clean) {
      return { authorized: true, isDad: false }; // User's personal admin number
    }
  }

  // If in demo or open mode
  if (process.env.WHATSAPP_OPEN_ALLOWLIST === "true") {
    return { authorized: true };
  }

  return { authorized: false };
}

/**
 * Parses relative date strings ("tomorrow", "today", "friday") into YYYY-MM-DD
 */
export function parseRelativeDate(input: string): string {
  const text = input.trim().toLowerCase();
  const now = new Date();

  if (text.includes("tomorrow") || text.includes("heta") || text.includes("heto")) {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString().slice(0, 10);
  }

  if (text.includes("today") || text.includes("ada")) {
    return now.toISOString().slice(0, 10);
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
      return target.toISOString().slice(0, 10);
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

  // Default to tomorrow for passes
  const def = new Date(now);
  def.setDate(def.getDate() + 1);
  return def.toISOString().slice(0, 10);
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

  const senderNumber = canonicalSriLankaNumber(msg.senderPhone) || msg.senderPhone.replace(/\D/g, "");
  const text = (msg.body || "").trim();
  if (!text) {
    return { handled: true, ignored: "empty_text" };
  }

  // 4. Verify sender allowlist
  const { authorized, user, isDad } = await isAllowlistedSender(senderNumber);
  if (!authorized) {
    console.warn(`[UNAUTHORIZED WA ATTEMPT] Sender: ${senderNumber}, message: "${text}"`);
    const rejection =
      `⚠️ *Access Restricted*\n\n` +
      `This automated WhatsApp dispatch assistant is only accessible to authorized Chithila Transport personnel.\n` +
      `Your number (${senderNumber}) is not registered in the system.`;
    await sendEvolutionWhatsApp({ to: senderNumber, message: rejection });
    return { handled: true, replyText: rejection };
  }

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

        const followUp =
          `✅ *Pass Created Successfully!*\n` +
          `Ref: *${pass.pass_ref}* | Lorry: *${p.vehicleNumber}*\n\n` +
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

  // 6. Check for Pass Creation Intent (e.g. "pass for Bandara, lorry 8993 tomorrow")
  const lower = text.toLowerCase();
  const isPassIntent =
    lower.includes("pass") ||
    lower.includes("airforce") ||
    lower.includes("air force") ||
    lower.includes("bia pass") ||
    lower.startsWith("pp ") ||
    lower.startsWith("wp pp");

  if (isPassIntent) {
    // A. Extract vehicle number: e.g. "8993", "pp 8993", "wp pp-8993", "wp-pp 8993"
    let vehicleNo = "";
    const vehMatch = text.match(/\b(?:wp\s*)?(?:[a-z]{1,3}\s*[-]?\s*)?(\d{4})\b/i);
    if (vehMatch) {
      const digits = vehMatch[1];
      // Check prefix before digits
      const preMatch = text.match(new RegExp(`([a-z]{1,3})\\s*[-]?\\s*${digits}`, "i"));
      if (preMatch) {
        vehicleNo = `WP ${preMatch[1].toUpperCase()} - ${digits}`;
      } else {
        vehicleNo = `WP PP - ${digits}`; // Default prefix in Chithila fleet
      }
    }

    // B. Extract Visit Date
    const visitDate = parseRelativeDate(text);

    // C. Resolve Driver
    const drivers = await listUsers("DRIVER");
    let matchedDriver: PortalUser | null = null;

    // First try matching driver by full name or username in text
    for (const d of drivers) {
      const nameParts = (d.full_name || d.username).toLowerCase().split(/\s+/);
      for (const part of nameParts) {
        if (part.length >= 3 && lower.includes(part)) {
          matchedDriver = d;
          break;
        }
      }
      if (matchedDriver) break;
    }

    // If driver not explicitly named, check if any driver is assigned to this vehicle
    if (!matchedDriver && vehicleNo) {
      const digits = vehicleNo.replace(/\D/g, "");
      matchedDriver = drivers.find((d) => (d.assigned_vehicle || "").replace(/\D/g, "") === digits) || null;
    }

    const driverName = matchedDriver?.full_name || matchedDriver?.username || "";
    const driverIdCard = matchedDriver?.id_card || matchedDriver?.nic_number || "";
    const driverPhone = matchedDriver?.phone || "";

    // If driver not found in DB, try to extract name from text
    let finalDriverName = driverName;
    if (!finalDriverName) {
      const forMatch = text.match(/pass\s+(?:for\s+)?([a-zA-Z\s]{3,20})(?:,|\s+lorry|\s+vehicle|\s+tomorrow|\s+today|$)/i);
      if (forMatch) {
        finalDriverName = forMatch[1].trim();
      }
    }

    // Check if we have minimum requirements
    if (!vehicleNo || !finalDriverName) {
      const promptHelp =
        `⚠️ *Could not recognize pass details.*\n\n` +
        `Please send in this format:\n` +
        `_Pass for [Driver Name], lorry [Vehicle Number] [Date]_\n\n` +
        `*Examples:*\n` +
        `• _Pass for Bandara, lorry 8993 tomorrow_\n` +
        `• _Pass Sarath 8993 on friday_`;
      await sendEvolutionWhatsApp({ to: senderNumber, message: promptHelp });
      return { handled: true, replyText: promptHelp };
    }

    // If driver NIC is missing, provide fallback or ask
    const finalNic = driverIdCard || "870920326V"; // Standard driver format fallback if not yet in DB

    // Create pending action
    await createPendingAction({
      phone: senderNumber,
      userId: user?.id,
      actionType: "CREATE_PASS",
      payload: {
        driverName: finalDriverName,
        driverIdCard: finalNic,
        vehicleNumber: vehicleNo,
        driverPhone: driverPhone || senderNumber,
        visitDate,
      },
      step: "CONFIRM",
      expiresInMinutes: 15,
    });

    const confirmationPrompt =
      `🪖 *Air Force BIA Pass Request*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `👤 *Driver:* ${finalDriverName}\n` +
      `🆔 *NIC:* ${finalNic}\n` +
      `📱 *Phone:* ${driverPhone || senderNumber}\n` +
      `🚛 *Vehicle:* ${vehicleNo}\n` +
      `📅 *Visit Date:* ${visitDate}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Reply with a number:\n` +
      `*1* — Confirm & Generate Pass PDF\n` +
      `*2* — Edit details\n` +
      `*3* — Cancel`;

    await sendEvolutionWhatsApp({ to: senderNumber, message: confirmationPrompt });
    return { handled: true, replyText: confirmationPrompt };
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

  // 8. Check for Invoice Creation Intent (e.g. "invoice po 4521", "invoice ref 19", "bill po 4521")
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

  // 9. Check for Document Dispatch Intent (e.g. "send documents for po 4521", "send po 4521 documents", "submit po 4521")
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
    await sendEvolutionWhatsApp({ to: senderNumber, message: brainReply });
    return { handled: true, replyText: brainReply };
  }

  // 11. General Transport Lookups & Existing Commands
  const reply = await processGeneralTransportQuery(text);
  if (!reply.startsWith("❓ Command not recognized")) {
    await sendEvolutionWhatsApp({ to: senderNumber, message: reply });
    return { handled: true, replyText: reply };
  }

  // 12. Intelligent OpenRouter AI Brain Fallback (Sinhala/Singlish, Voice Transcripts, Casual Queries)
  const settings = await getCompanySettings().catch(() => null);
  const aiResult = await parseAssistantBrainIntentWithAI({
    text,
    senderName: user?.full_name || (isDad ? "Dad" : "User"),
    isDad,
    model: settings?.openrouter_model,
  });
  console.log(`[WA AI Brain Result] Action: ${aiResult?.action}, items: ${aiResult?.items?.length}, reason: ${aiResult?.reason}`);

  if (aiResult && aiResult.action !== "UNKNOWN") {
    // A. Pass Creation via AI
    if (aiResult.action === "CREATE_PASS") {
      const p = aiResult.params;
      const drivers = await listUsers("DRIVER");
      let matchedDriver = null;
      if (p.driverName) {
        const pLower = p.driverName.toLowerCase();
        matchedDriver = drivers.find((d) => (d.full_name || d.username).toLowerCase().includes(pLower)) || null;
      }
      const vehicleNo = p.vehicleNumber || (matchedDriver?.assigned_vehicle ? `WP PP - ${matchedDriver.assigned_vehicle.replace(/\D/g, "")}` : "");
      const driverName = matchedDriver?.full_name || p.driverName || "";
      const driverNic = matchedDriver?.id_card || matchedDriver?.nic_number || "870920326V";
      const driverPhone = matchedDriver?.phone || senderNumber;
      const visitDate = parseRelativeDate(p.visitDate || "tomorrow");

      if (vehicleNo && driverName) {
        await createPendingAction({
          phone: senderNumber,
          userId: user?.id,
          actionType: "CREATE_PASS",
          payload: {
            driverName,
            driverIdCard: driverNic,
            vehicleNumber: vehicleNo.toUpperCase(),
            driverPhone,
            visitDate,
          },
          step: "CONFIRM",
          expiresInMinutes: 15,
        });

        const confirmationPrompt =
          `🪖 *Air Force BIA Pass Request (AI Brain)*\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `👤 *Driver:* ${driverName}\n` +
          `🆔 *NIC:* ${driverNic}\n` +
          `📱 *Phone:* ${driverPhone}\n` +
          `🚛 *Vehicle:* ${vehicleNo.toUpperCase()}\n` +
          `📅 *Visit Date:* ${visitDate}\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `Reply with a number:\n` +
          `*1* — Confirm & Generate Pass PDF\n` +
          `*2* — Edit details\n` +
          `*3* — Cancel`;

        await sendEvolutionWhatsApp({ to: senderNumber, message: confirmationPrompt });
        return { handled: true, replyText: confirmationPrompt };
      }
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
      await sendEvolutionWhatsApp({ to: senderNumber, message: brainReply });
      return { handled: true, replyText: brainReply };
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
      await sendEvolutionWhatsApp({ to: senderNumber, message: brainReply });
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
      await sendEvolutionWhatsApp({ to: senderNumber, message: brainReply });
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
      await sendEvolutionWhatsApp({ to: senderNumber, message: brainReply });
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "LIST_VIEW") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: { intent: "LIST_VIEW" },
      });
      await sendEvolutionWhatsApp({ to: senderNumber, message: brainReply });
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
      await sendEvolutionWhatsApp({ to: senderNumber, message: brainReply });
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "BRIEFING_TODAY") {
      const brainReply = await executeSecondBrainCommand({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        intent: { intent: "TASK_VIEW_TODAY" },
      });
      await sendEvolutionWhatsApp({ to: senderNumber, message: brainReply });
      return { handled: true, replyText: brainReply };
    }

    if (aiResult.action === "BRAIN_DUMP" && aiResult.items && aiResult.items.length > 0) {
      const dumpReply = await processBrainDump({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        items: aiResult.items,
      });
      await sendEvolutionWhatsApp({ to: senderNumber, message: dumpReply });
      return { handled: true, replyText: dumpReply };
    }

    if (aiResult.action === "EXPENSE_LOG") {
      const expenseItem = {
        type: "EXPENSE" as const,
        title: aiResult.params.expenseCategory || text,
        amount: aiResult.params.expenseAmount || null,
      };
      const dumpReply = await processBrainDump({
        userIdOrPhone: senderNumber,
        userName: user?.full_name || (isDad ? "Dad" : "User"),
        isDad,
        items: [expenseItem],
      });
      await sendEvolutionWhatsApp({ to: senderNumber, message: dumpReply });
      return { handled: true, replyText: dumpReply };
    }

    if (aiResult.action === "UNPAID_SUMMARY") {
      const unpaidReply = await processGeneralTransportQuery("unpaid");
      await sendEvolutionWhatsApp({ to: senderNumber, message: unpaidReply });
      return { handled: true, replyText: unpaidReply };
    }

    if (aiResult.action === "CONVERSATIONAL_REPLY" && aiResult.params.replyText) {
      await sendEvolutionWhatsApp({ to: senderNumber, message: aiResult.params.replyText });
      return { handled: true, replyText: aiResult.params.replyText };
    }
  }

  // 13. Default Unrecognized Command Menu
  await sendEvolutionWhatsApp({ to: senderNumber, message: reply });
  return { handled: true, replyText: reply };
}

/**
 * Handles PO, Ref, Unpaid, and Summary lookups
 */
async function processGeneralTransportQuery(text: string): Promise<string> {
  const q = text.trim().toLowerCase();

  // 1. Help query
  if (q === "help" || q === "hi" || q === "hello" || q === "menu" || q === "?") {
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

  // 4. PO lookup
  const poMatch = q.match(/(?:po|po\s*#)?[^\d]*([0-9]{8,12})/i);
  if (poMatch) {
    const poNum = poMatch[1];
    const po = allPos.find((p) => p.po_number === poNum || p.po_number.includes(poNum));

    if (!po) {
      return `❌ No PO found for *${poNum}*.`;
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

  return (
    `❓ Command not recognized.\n\n` +
    `Try replying with:\n` +
    `• *Pass for Bandara, lorry 8993 tomorrow*\n` +
    `• *ref 019*\n` +
    `• *po 6530010449*\n` +
    `• *unpaid*\n` +
    `• *today*`
  );
}
