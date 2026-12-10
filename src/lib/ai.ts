import type { DocType, PORequestRecord } from "./types";

export interface AIMatchResult {
  matchedPoNumber: string | null;
  confidence: number;
  detectedDocType: DocType;
  reason: string;
  usedAi: boolean;
  model: string;
}

const VALID_DOC_TYPES: DocType[] = [
  "GATE_PASS",
  "BOI_PASS",
  "HIGHWAY_PASS",
  "CUSDEC",
  "POD",
  "SEAL_PHOTO",
  "INVOICE",
  "TIME_SHEET",
  "OTHER",
];

function deterministicFallback(
  text: string,
  fileNames: string[],
  openPOs: PORequestRecord[]
): AIMatchResult {
  const combined = `${text} ${fileNames.join(" ")}`.toLowerCase();

  let matchedPoNumber: string | null = null;
  let confidence = 0;
  let reason = "No PO or vehicle match found in message.";

  // 1. Direct PO number match (e.g. "Po 6530010932" or "6530010932")
  for (const po of openPOs) {
    if (combined.includes(po.po_number.toLowerCase())) {
      matchedPoNumber = po.po_number;
      confidence = 0.99;
      reason = `Exact PO number ${po.po_number} found in text.`;
      break;
    }
  }

  // 2. Vehicle / Lorry number match (e.g. "DAC-1694" or "DAC 1694" or "41-4239")
  if (!matchedPoNumber) {
    const cleanCombined = combined.replace(/[\s-]+/g, "");
    for (const po of openPOs) {
      const cleanVeh = po.vehicle_no.toLowerCase().replace(/[\s-]+/g, "");
      if (cleanVeh && cleanCombined.includes(cleanVeh)) {
        matchedPoNumber = po.po_number;
        confidence = 0.85;
        reason = `Matched Vehicle No ${po.vehicle_no} to PO ${po.po_number}.`;
        break;
      }
      const cleanRef = po.ref_no.toLowerCase().replace(/[\s-]+/g, "");
      if (cleanRef && cleanCombined.includes(cleanRef)) {
        matchedPoNumber = po.po_number;
        confidence = 0.85;
        reason = `Matched Ref No ${po.ref_no} to PO ${po.po_number}.`;
        break;
      }
    }
  }

  let detectedDocType: DocType = "OTHER";
  if (/gate\s*pass|gp\b/.test(combined)) detectedDocType = "GATE_PASS";
  else if (/boi/.test(combined)) detectedDocType = "BOI_PASS";
  else if (/highway|toll|expressway/.test(combined)) detectedDocType = "HIGHWAY_PASS";
  else if (/cusdec|customs/.test(combined)) detectedDocType = "CUSDEC";
  else if (/invoice|tax\s*inv|\binv[\s._#-]*\d|\binv\b/.test(combined)) detectedDocType = "INVOICE";
  else if (/time\s*sheet|timesheet/.test(combined)) detectedDocType = "TIME_SHEET";
  else if (/pod|delivery|dispatch/.test(combined)) detectedDocType = "POD";
  else if (/seal|container/.test(combined)) detectedDocType = "SEAL_PHOTO";

  return {
    matchedPoNumber,
    confidence,
    detectedDocType,
    reason,
    usedAi: false,
    model: "rule-based-fallback",
  };
}

/**
 * Uses a low-cost OpenRouter model (default: google/gemini-2.5-flash-lite)
 * to match incoming WhatsApp messages / driver notes to open Hayleys POs
 * and classify Sri Lankan transport documents.
 */
export async function analyzeMessageWithAI(params: {
  text: string;
  fileNames?: string[];
  openPOs: PORequestRecord[];
  model?: string;
  aiEnabled?: boolean;
}): Promise<AIMatchResult> {
  const { text, fileNames = [], openPOs, model, aiEnabled = true } = params;
  const fallback = deterministicFallback(text, fileNames, openPOs);

  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!aiEnabled || !apiKey || openPOs.length === 0) {
    return fallback;
  }

  const chosenModel =
    model?.trim() ||
    process.env.OPENROUTER_MODEL?.trim() ||
    "google/gemini-2.5-flash-lite";

  const candidateList = openPOs.slice(0, 40).map((po) => ({
    po_number: po.po_number,
    vehicle_no: po.vehicle_no,
    ref_no: po.ref_no,
    cusdec_no: po.cusdec_no,
    status: po.status,
  }));

  const systemPrompt = [
    "You are an operations assistant for Chithila Transport Services in Sri Lanka.",
    "Given a WhatsApp message or driver note plus filenames and a list of open Hayleys/Advantis POs,",
    "return ONLY strict JSON with keys:",
    '{"matchedPoNumber": string|null, "confidence": number (0..1), "detectedDocType": "GATE_PASS"|"BOI_PASS"|"HIGHWAY_PASS"|"CUSDEC"|"POD"|"SEAL_PHOTO"|"INVOICE"|"TIME_SHEET"|"OTHER", "reason": string}',
    "Match PO numbers, lorry numbers (e.g. DAC-1694, 41-4239), Ref Nos, or Cusdec Nos even if written casually in English or Sinhala/Singlish.",
  ].join(" ");

  const userPrompt = JSON.stringify({
    message: text,
    files: fileNames,
    open_pos: candidateList,
  });

  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://chithilatransport.lk",
        "X-Title": "Chithila Transport PO Portal",
      },
      body: JSON.stringify({
        model: chosenModel,
        temperature: 0.1,
        max_tokens: 220,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) {
      return fallback;
    }

    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = payload.choices?.[0]?.message?.content?.trim() || "";
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return fallback;

    const parsed = JSON.parse(jsonMatch[0]) as {
      matchedPoNumber?: string | null;
      confidence?: number;
      detectedDocType?: string;
      reason?: string;
    };

    const validPo =
      parsed.matchedPoNumber &&
      openPOs.some((p) => p.po_number === String(parsed.matchedPoNumber).trim())
        ? String(parsed.matchedPoNumber).trim()
        : fallback.matchedPoNumber;

    const docType = VALID_DOC_TYPES.includes(parsed.detectedDocType as DocType)
      ? (parsed.detectedDocType as DocType)
      : fallback.detectedDocType;

    return {
      matchedPoNumber: validPo,
      confidence:
        typeof parsed.confidence === "number"
          ? Math.max(0, Math.min(1, parsed.confidence))
          : fallback.confidence,
      detectedDocType: docType,
      reason: parsed.reason || fallback.reason,
      usedAi: true,
      model: chosenModel,
    };
  } catch {
    return fallback;
  }
}

export interface BrainDumpItem {
  type: "REMINDER" | "TASK" | "LIST" | "MEMORY" | "EXPENSE";
  title: string;
  detail?: string | null;
  dateStr?: string | null;
  amount?: number | null;
  isCritical?: boolean | null;
}

export interface AssistantParsedAction {
  action:
    | "CREATE_PASS"
    | "ADD_PO"
    | "INVOICE_PO"
    | "SEND_DOCUMENTS"
    | "REMINDER"
    | "REMEMBER"
    | "RECALL"
    | "LIST_ADD"
    | "LIST_VIEW"
    | "TASK_ADD"
    | "BRIEFING_TODAY"
    | "UNPAID_SUMMARY"
    | "BRAIN_DUMP"
    | "EXPENSE_LOG"
    | "CONVERSATIONAL_REPLY"
    | "UNKNOWN";
  confidence: number;
  params: {
    driverName?: string | null;
    vehicleNumber?: string | null;
    visitDate?: string | null;
    poNumber?: string | null;
    customer?: string | null;
    reminderTitle?: string | null;
    reminderDateStr?: string | null;
    isCritical?: boolean | null;
    fact?: string | null;
    recallQuery?: string | null;
    listItem?: string | null;
    taskTitle?: string | null;
    expenseAmount?: number | null;
    expenseCategory?: string | null;
    replyText?: string | null;
  };
  items?: BrainDumpItem[];
  reason: string;
}

/**
 * Uses OpenRouter LLM as the intelligent "Brain" for Seranex & Chithila Transport Assistant.
 * Understands natural English, Sinhala, and Singlish messages, voice transcripts, and conversational queries.
 */
export async function parseAssistantBrainIntentWithAI(params: {
  text: string;
  senderName?: string;
  isDad?: boolean;
  model?: string;
}): Promise<AssistantParsedAction | null> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) return null;

  let chosenModel =
    params.model?.trim() ||
    process.env.OPENROUTER_MODEL?.trim() ||
    "google/gemini-2.5-flash-lite";

  if (chosenModel === "google/gemini-2.5-flash") {
    chosenModel = "google/gemini-2.5-flash-lite";
  }

  const systemPrompt = `You are the AI brain for the Chithila Transport & Seranex Digital WhatsApp Assistant in Sri Lanka.
It serves both transport logistics for Dad/drivers AND the complete Memorae-style personal Second Brain for the user's day-to-day life (reminders, tasks, expenses, notes, checklists, daily briefings).
Users send instructions, voice note transcriptions, or questions in English, Sinhala, or Singlish (e.g. "Bandara heta 8993 ta pass ekak danna", "PO 4521 invoice karanna", "Remind me Friday to pay diesel", "Spent 1500 on lunch", "What did we give Nimal?", "Ayubowan kohomada").

If the user sends multiple things at once (e.g. rambling voice note or multi-task text like "Remind me at 9am to call doctor, add milk to grocery list, and add finish presentation to tasks"), classify as "action": "BRAIN_DUMP" and populate the "items" array with all parsed elements.

Analyze the message and classify the intent into strict JSON with the following schema:
{
  "action": "CREATE_PASS" | "ADD_PO" | "INVOICE_PO" | "SEND_DOCUMENTS" | "REMINDER" | "REMEMBER" | "RECALL" | "LIST_ADD" | "LIST_VIEW" | "TASK_ADD" | "BRIEFING_TODAY" | "UNPAID_SUMMARY" | "BRAIN_DUMP" | "EXPENSE_LOG" | "CONVERSATIONAL_REPLY" | "UNKNOWN",
  "confidence": number between 0 and 1,
  "params": {
    "driverName": string | null,
    "vehicleNumber": string | null,
    "visitDate": string | null,
    "poNumber": string | null,
    "customer": string | null,
    "reminderTitle": string | null,
    "reminderDateStr": string | null,
    "isCritical": boolean | null,
    "fact": string | null,
    "recallQuery": string | null,
    "listItem": string | null,
    "taskTitle": string | null,
    "expenseAmount": number | null,
    "expenseCategory": string | null,
    "replyText": string | null
  },
  "items": [
    {
      "type": "REMINDER" | "TASK" | "LIST" | "MEMORY" | "EXPENSE",
      "title": string,
      "detail": string | null,
      "dateStr": string | null,
      "amount": number | null,
      "isCritical": boolean | null
    }
  ] | null,
  "reason": string
}

Return ONLY valid JSON. No markdown code blocks or extra text.`;

  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://chithilatransport.lk",
        "X-Title": "Chithila Transport AI Brain",
      },
      body: JSON.stringify({
        model: chosenModel,
        temperature: 0.1,
        max_tokens: 450,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: `User message from ${params.senderName || "User"}: "${params.text}"` },
        ],
      }),
      signal: AbortSignal.timeout(12000),
    });

    if (!res.ok) return null;

    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const rawContent = payload.choices?.[0]?.message?.content?.trim() || "";
    const jsonMatch = rawContent.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return null;

    const parsed = JSON.parse(jsonMatch[0]) as AssistantParsedAction;
    return parsed;
  } catch (err) {
    console.warn("[OpenRouter Brain Error]", err);
    return null;
  }
}

