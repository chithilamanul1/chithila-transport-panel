import { getCompanySettings, listPORequests, listTripHires } from "./db";
import { buildRefLookupBundles } from "./refMatcher";
import { buildInvoicePayloadFromRefBundle, calculateInvoiceTotalBalance } from "./invoiceDefaults";
import { canonicalSriLankaNumber, sendWhatsAppMessage } from "./notify";

export interface EvolutionSendTextParams {
  to: string;
  message: string;
}

export async function sendEvolutionWhatsApp(params: EvolutionSendTextParams): Promise<{ ok: boolean; error?: string }> {
  const settings = await getCompanySettings().catch(() => null);

  const apiUrl = settings?.evolution_api_url || process.env.EVOLUTION_API_URL;
  const apiKey = settings?.evolution_api_key || process.env.EVOLUTION_API_KEY;
  const instance = settings?.evolution_instance_name || process.env.EVOLUTION_INSTANCE_NAME || "chithila";

  const targetNumber = canonicalSriLankaNumber(params.to);
  if (!targetNumber) {
    return { ok: false, error: "Invalid target number" };
  }

  // If Evolution API is configured, use Evolution API
  if (apiUrl && apiKey) {
    try {
      const cleanUrl = apiUrl.replace(/\/$/, "");
      const res = await fetch(`${cleanUrl}/message/sendText/${instance}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: apiKey,
        },
        body: JSON.stringify({
          number: targetNumber,
          options: {
            delay: 1200,
            presence: "composing",
            linkPreview: false,
          },
          textMessage: {
            text: params.message,
          },
        }),
        signal: AbortSignal.timeout(10000),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, error: data?.message || `HTTP ${res.status}` };
      }
      return { ok: true };
    } catch (err) {
      console.warn("Evolution API send failed:", err);
      // Fallback to bridge if evolution fails
    }
  }

  // Fallback to existing WhatsApp bridge
  return sendWhatsAppMessage({
    to: targetNumber,
    message: params.message,
  });
}

/**
 * Parses user text message and returns instant assistant response
 */
export async function processWhatsAppAssistantQuery(text: string): Promise<string> {
  const q = text.trim().toLowerCase();

  // 1. Help query
  if (q === "help" || q === "hi" || q === "hello" || q === "menu" || q === "?") {
    return (
      `🤖 *Chithila Transport WhatsApp Assistant*\n\n` +
      `Here is what you can ask me on the road:\n\n` +
      `• *ref <number>* — e.g. _ref 019_ or _ref 19_\n` +
      `• *po <number>* — e.g. _po 6530010449_\n` +
      `• *unpaid* — Total unpaid money & overdue list\n` +
      `• *today* or *summary* — Today's trip & billing summary\n` +
      `• *lorry <number>* — Recent trips for lorry\n\n` +
      `Send any of these anytime to get an instant reply!`
    );
  }

  const [allPos, allHires] = await Promise.all([
    listPORequests({ includeDeleted: false }),
    listTripHires("ALL", { includeDeleted: false }),
  ]);

  // 2. Ref lookup (e.g. "ref 019", "ref19", "hfz 019", "h.f.z - 019")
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

  // 3. PO lookup (e.g. "po 6530010449", "6530010449")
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

  // 4. Unpaid / Due / Pending query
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

  // 5. Today / Summary query
  if (q.includes("today") || q.includes("summary") || q.includes("report")) {
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayPos = allPos.filter((p) => (p.created_at || "").slice(0, 10) === todayIso);
    const todayHires = allHires.filter((h) => (h.trip_date || h.created_at || "").slice(0, 10) === todayIso);

    const submittedToday = todayPos.filter((p) => p.status === "SUBMITTED").length;
    const totalUnpaid = allPos
      .filter((p) => p.payment_status !== "PAID")
      .reduce((s, p) => s + (Number(p.invoice_amount) || 0) - (Number(p.received_amount) || 0), 0);

    return (
      `📊 *Chithila Transport Daily Summary (${todayIso})*\n\n` +
      `• 🚛 *Trips Recorded Today:* ${todayHires.length}\n` +
      `• 📋 *POs Created Today:* ${todayPos.length}\n` +
      `• 📤 *POs Submitted to Hayleys:* ${submittedToday}\n` +
      `• 💰 *Overall Unpaid Total:* RS ${totalUnpaid.toLocaleString("en-US")}\n\n` +
      `All systems operational. Type *help* for more commands.`
    );
  }

  return (
    `❓ I didn't recognize that command.\n\n` +
    `Try replying with:\n` +
    `• *ref 019*\n` +
    `• *po 6530010449*\n` +
    `• *unpaid*\n` +
    `• *today*`
  );
}
