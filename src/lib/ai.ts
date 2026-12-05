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
