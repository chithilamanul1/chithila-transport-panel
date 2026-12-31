import type { DocType, PORequestRecord } from "./types";
import {
  getRelevantLearnedExamples,
  matchLearnedFastPath,
  recordAiCall,
  recordLearnedTask,
} from "./learningEngine";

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
    "google/gemini-2.5-flash-pro";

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

export interface TeamReminderParam {
  targetName: string;
  targetPhone?: string | null;
  task: string;
  dateStr?: string | null;
  timeStr?: string | null;
}

export interface AssistantParsedAction {
  action:
    | "CREATE_PASS"
    | "SAVE_DRIVER"
    | "SERANEX_PROPOSAL"
    | "SERANEX_RECEIPT"
    | "SERANEX_INVOICE"
    | "CHITHILA_INVOICE"
    | "ADD_PO"
    | "INVOICE_PO"
    | "SEND_DOCUMENTS"
    | "REMINDER"
    | "TEAM_REMINDERS"
    | "REMEMBER"
    | "RECALL"
    | "LIST_ADD"
    | "LIST_VIEW"
    | "TASK_ADD"
    | "BRIEFING_TODAY"
    | "BRIEFING_WEEK"
    | "HABIT_LOG"
    | "HABIT_VIEW"
    | "AUTOPILOT_VIEW"
    | "UNPAID_SUMMARY"
    | "BRAIN_DUMP"
    | "EXPENSE_LOG"
    | "EXPENSE_SUMMARY"
    | "EXPENSE_DELETE"
    | "EXPENSE_CLEAR_ALL"
    | "TASK_DELETE"
    | "REMINDER_CANCEL"
    | "CALENDAR_SCHEDULE"
    | "MEDITATE_MODE"
    | "TIMETABLE_GENERATE"
    | "LIST_CHECK"
    | "LIST_CLEAR"
    | "CONVERSATIONAL_REPLY"
    | "UNKNOWN";
  confidence: number;
  params: {
    driverName?: string | null;
    nickname?: string | null;
    driverNic?: string | null;
    driverPhone?: string | null;
    vehicleNumber?: string | null;
    defaultVehicle?: string | null;
    visitDate?: string | null;
    habitName?: string | null;
    poNumber?: string | null;
    customer?: string | null;
    calendarTitle?: string | null;
    calendarDate?: string | null;
    calendarTime?: string | null;
    calendarLocation?: string | null;
    clientName?: string | null;
    clientCompany?: string | null;
    clientEmail?: string | null;
    projectTitle?: string | null;
    projectGoal?: string | null;
    totalLkr?: number | null;
    advanceLkr?: number | null;
    balanceLkr?: number | null;
    currency?: "LKR" | "USD" | null;
    startingPoint?: string | null;
    destination?: string | null;
    vehicleType?: string | null;
    itemsList?: Array<{ description: string; amount: number; quantity?: number }> | null;
    reminderTitle?: string | null;
    reminderDateStr?: string | null;
    isCritical?: boolean | null;
    fact?: string | null;
    recallQuery?: string | null;
    listItem?: string | null;
    taskTitle?: string | null;
    expenseAmount?: number | null;
    expenseCategory?: string | null;
    expenseMember?: "ME" | "MOM" | "DAD" | "HOME" | "ALL" | null;
    expensePeriod?: "TODAY" | "THIS_MONTH" | "LAST_MONTH" | null;
    expenseTitle?: string | null;
    replyText?: string | null;
    refNumber?: string | null;
    needsQuestions?: boolean | null;
    teamReminders?: TeamReminderParam[] | null;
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
  isMom?: boolean;
  model?: string;
}): Promise<AssistantParsedAction | null> {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  if (!apiKey) return null;

  const isMom = Boolean(
    params.isMom ||
      params.senderName?.toLowerCase().includes("mom") ||
      params.senderName?.toLowerCase().includes("amma")
  );
  const senderRole: "mom" | "dad" | "user" = isMom ? "mom" : params.isDad ? "dad" : "user";

  // Credit-efficiency fast-path: reuse proven learned exact phrases with 0 API credits
  const fastMatch = matchLearnedFastPath({ text: params.text, senderRole });
  if (fastMatch) {
    return {
      action: fastMatch.action as AssistantParsedAction["action"],
      confidence: 0.99,
      params: {},
      reason: fastMatch.reason,
    };
  }

  // Self-learning few-shot context: pull top relevant past successful tasks
  const learnedExamples = getRelevantLearnedExamples({
    text: params.text,
    senderRole,
    limit: 4,
  });
  const learnedSection =
    learnedExamples.length > 0
      ? `\nLEARNED FROM PAST SUCCESSFUL TASKS (follow these patterns):\n` +
        learnedExamples
          .map(
            (ex) =>
              `- "${ex.originalText}" -> action: "${ex.action}"${ex.paramsSummary ? ` (${ex.paramsSummary})` : ""}`
          )
          .join("\n") +
        `\n`
      : "";

  const needsLargeOutput = /timetable|time\s*table|schedule|routine|කාලසටහන|proposal|quotation/i.test(
    params.text
  );
  const dynamicMaxTokens = needsLargeOutput ? 1200 : 550;

  let chosenModel =
    process.env.OPENROUTER_DEFAULT_MODEL?.trim() ||
    params.model?.trim() ||
    process.env.OPENROUTER_MODEL?.trim() ||
    "google/gemini-3.8-flash";

  const fallbackModel =
    process.env.OPENROUTER_FALLBACK_MODEL?.trim() ||
    "deepseek/deepseek-v4.1-flash-1214";

  const now = new Date();
  const colomboDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const colomboTime = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Colombo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(now);
  const colomboWeekday = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Colombo",
    weekday: "long",
  }).format(now);

  const systemPrompt = `You are "Sera" (සේරා), the personal AI Second Brain and Operations Assistant for Chithila Transport, Seranex Digital, and family in Sri Lanka.
Your identity and brand is "Sera", represented by an adorable, smiling white cloud with pastel bows and friendly purple eyes (logo: /brand/sera-logo.jpg).
It serves both transport logistics for Dad/drivers AND the complete personal Second Brain for the user's day-to-day life (reminders, tasks, expenses, notes, checklists, daily briefings).
Users send instructions, voice note transcriptions, or questions in English, Sinhala Unicode (සිංහල), or Singlish (Sinhala in Latin letters).

CURRENT DATE & TIME (Asia/Colombo, UTC+5:30):
- Date: ${colomboDate} (${colomboWeekday})
- Time: ${colomboTime}
Use this exact date/time to resolve "today"/"ada"/"අද", "tomorrow"/"heta"/"හෙට", "anidda"/"අනිද්දා", weekdays, and exact reminder times.

ACTION-FIRST EXECUTION RULE (CRITICAL):
- Whenever the user asks you to DO something in English, Sinhala, or Singlish, ALWAYS map it to the exact executable action (NOT CONVERSATIONAL_REPLY and NOT UNKNOWN).
- Do NOT return generic replies when an action matches! Extract every parameter accurately (amounts, names, dates, times, vehicles, NICs, list items, task titles, expense descriptions).
- Examples of exact action mapping:
  * "Clear all expenses and restart" / "වියදම් ඔක්කොම මකන්න" / "wiyadam okkoma clear karanna" -> EXPENSE_CLEAR_ALL
  * "Remove the 500 expense I added by mistake" / "වැරදිලා දැම්ම වියදම අයින් කරන්න" -> EXPENSE_DELETE
  * "Spent 3500 at Keells" / "කීල්ස් එකෙන් 3500ක් ගත්තා" / "kade giya 3500" -> EXPENSE_LOG
  * "How much did I spend this month?" / "වියදම් කීයද?" / "viyadam monawada" -> EXPENSE_SUMMARY
  * "Remind me tomorrow at 8am to call Bandara" / "හෙට උදේ 8ට බණ්ඩාරට කෝල් කරන්න මතක් කරන්න" -> REMINDER
  * "Add milk and bread to my list" / "ලැයිස්තුවට කිරි දාන්න" -> LIST_ADD
  * "What's on my list?" / "මගේ ලැයිස්තුවේ මොනවද තියෙන්නේ?" -> LIST_VIEW
  * "What do I have today?" / "අද මොනවද තියෙන්නේ?" -> BRIEFING_TODAY
  * "Make an Air Force pass for Bandara tomorrow" / "බණ්ඩාරට හෙට එයාර් ෆෝස් පාස් එකක් හදන්න" -> CREATE_PASS
  * "Remember Nimal's number is 0771234567" / "නිමල්ගේ නම්බර් එක 0771234567 කියලා මතක තියාගන්න" -> REMEMBER
  * "What is Nimal's number?" / "නිමල්ගේ නම්බර් එක මොකක්ද?" -> RECALL
${learnedSection}

CRITICAL SENDER CONTEXT & CULTURAL RESPECT RULES:
${
  isMom
    ? `⚠️ SENDER IS USER'S BELOVED MOTHER (MOM / අම්මා):
- You are speaking directly with the user's MOTHER (Amma / අම්මා).
- STRICT PROHIBITION: NEVER use slang words such as "machan", "bro", "elakiri", "bn", "adoo", "mcn", etc. Calling Amma "machan" is strictly unacceptable and deeply offensive in Sri Lankan culture!
- ALWAYS address her respectfully, affectionately, and politely as "අම්මා" (Amma) or "අම්මේ" (Amme).
- Tone: Warm, loving, respectful, patient, and devoted (e.g. "ඔව් අම්මේ", "අම්මාට මම මේ විදියට ලෑස්ති කළා", "අම්මා කියපු විදියට වැඩ ටික පිළිවෙලට හැදුවා...").
- When Amma shares her chores, daily routine, or asks for a timetable / schedule ("timetable එකක් හදන්න", "schedule එකක් හදලා දෙන්න", "දවසේ වැඩ පිළිවෙලක් හදන්න"):
  Do NOT classify as CALENDAR_SCHEDULE or BRIEFING_WEEK.
  Classify as "TIMETABLE_GENERATE", and generate a detailed, clear, beautifully formatted daily timetable (සඳුදා සිට සිකුරාදා දක්වා) in polite Sinhala in "replyText".`
    : params.isDad
    ? `SENDER IS DAD (තාත්තා):
- You are speaking with Dad. Be respectful, helpful, and attentive to logistics, lorry/transport operations, and family needs. Never use inappropriate slang like "machan". Address as "තාත්තා" / "තාත්තේ" if conversational.`
    : `SENDER IS GENERAL USER (SON / PERSONAL ADMIN):
- In Sri Lanka, "Singlish" means Sinhala words typed using English alphabet / Latin script (e.g. "machan", "elakiri", "ada palliye practice yanna thiyenawa bn", "wadata yanawa", "kohomada bro", "mata help ekak ona"). Talk warmly, naturally, and supportively like a trusted friend and competent assistant (Memorae buddy style). Do NOT confuse it with Singapore English.
- If the user shares what they are doing, where they are going, asks a general question, greets you, or says something conversational (e.g. "Ada palliye practice yanna tiyenwa bn", "kade yanawa", "machan kohomada", "nidimathai", "ela bn"), use "CONVERSATIONAL_REPLY" and provide a friendly, empathetic, human-like response in "replyText" (e.g. "Elakiri machan! Palliye practice ekata yanna man reminder ekak danna da?"). Match their language (reply in Singlish/Sinhala if they use it).`
}
- Avoid rigid, robotic menus unless explicitly asked for "help".
- If the user sends multiple things at once (e.g. rambling voice note), classify as "action": "BRAIN_DUMP" and populate the "items" array with all parsed elements.

SPECIAL LOGISTICS & SECOND BRAIN RULES:
- For "BRIEFING_TODAY":
  Triggered when the user asks what is scheduled today, what tasks or reminders they have, or asks for today's plan in English, Sinhala, or Singlish.
  Examples: "today", "ada monawada thiyenne", "අද මොනවද තියෙන්නේ", "ada monada thiyenne", "ada schedule eka", "අද මොකද තියෙන්නේ", "what do I have today", "briefing", "schedule".
  Set "action": "BRIEFING_TODAY".

- For "BRIEFING_WEEK":
  Triggered when the user asks for the week plan, weekly briefing, Monday strategy, or goals for this week.
  Examples: "weekly", "weekly briefing", "this week", "me sathiye wada", "sathiye plan eka", "week briefing", "what do I have this week".
  Set "action": "BRIEFING_WEEK".

- For "HABIT_LOG":
  Triggered when user checks off or logs a daily habit or routine (e.g. workout, water, medicine, reading).
  Examples: "did workout", "workout done", "gym giya", "beheth biwwa", "water 2L done", "habit done reading", "did meditation".
  Set "action": "HABIT_LOG" and extract params.habitName.

- For "HABIT_VIEW":
  Triggered when user asks to see their habits, routine streaks, or daily consistency.
  Examples: "habits", "my habits", "routines", "habit list", "streaks".
  Set "action": "HABIT_VIEW".

- For "AUTOPILOT_VIEW":
  Triggered when user asks to view autopilot rules, smart background automations, or IFTTT rules.
  Examples: "autopilot", "rules", "automations", "autopilot rules".
  Set "action": "AUTOPILOT_VIEW".

- For "REMINDER":
  Triggered when the user asks to be reminded or remember a future task for themselves.
  Examples: "thawa winadi 2 kin pass office ekata call karanna mathak karann", "heta ude 9ta Biyagama yanna reminder ekak danna", "remind me Friday to call Nimal".
  Extract reminderTitle (what to do) and reminderDateStr (when).

- For "TEAM_REMINDERS":
  Triggered when the user asks to remind other people, staff, or drivers of their tasks (Memorae feature: "Remind your team of their tasks, on your behalf").
  Examples:
  - "Sofía, the drawings on Monday at 10. Iván, the quote on Tuesday at 11:30. Marta, the delivery notes on Friday at 12."
  - "Bandara, lorry eka check karanna heta ude 9ta. Sarath, Biyagama load eka ganna 11:30ta."
  - "Remind Bandara tomorrow at 9 to check tyre pressure"
  - "Sarath ta kiyanna heta ude 10ta pass office ekata call karanna"
  Set "action": "TEAM_REMINDERS".
  In params.teamReminders, extract each person's targetName, optional targetPhone, their task, and dateStr/timeStr.

CRITICAL ANTI-TASK & QUESTION HANDLING RULE:
- NEVER classify user questions as "TASK_ADD"!
- When the user asks a question, requests information, or asks for a saved number/fact (e.g. "Ammage phone number eka kiyapan", "Ammage phone number eka mokakda", "Where did I put my keys?", "NIC eka mokakda", "what is...", "mathakada...", "who is..."):
  - If it is asking to retrieve a stored fact, note, contact, or memory, CLASSIFY AS "RECALL" with params.recallQuery set to the topic (e.g. "Ammage phone number").
  - If it is a general, philosophical, or conversational question (e.g. "kohomada bro", "what is the capital of France", "oyata puluwanda mata help karanna"), CLASSIFY AS "CONVERSATIONAL_REPLY".
  - DO NOT create a task just because someone asks a question or asks for information!
  - Only classify as "TASK_ADD" if the user EXPLICITLY gives an imperative command to add an item to their task board / to-do list (e.g. "add task: inspect lorry 8993 brakes", "task: renew permit", "to-do list ekata danna", "wade note karaganna").

- For "RECALL":
  Triggered when user asks to recall stored information, memory, phone numbers, notes, locations, or facts.
  Examples: "ammage phone number eka kiyapan", "ammage phone number eka mokakda", "recall Ammage phone number", "where is my passport", "mathakada Sarath ge ganan", "what is Dinesh's phone number", "NIC eka kiyapan".
  Set "action": "RECALL" and extract params.recallQuery (e.g. "Ammage phone number", "passport", "Sarath ganan").

- For "EXPENSE_LOG" (Home & Family Financial Manager):
  Triggered when the user mentions an expense, spending, bill, or purchase in English, Sinhala, or Singlish.
  Examples:
  - "Ammata beheth gaththa 4500" -> member: "MOM", amount: 4500, category: "Medical & Health", title: "Beheth gaththa"
  - "Ammage phone bill 1200 gewwa" -> member: "MOM", amount: 1200, category: "Utilities & Bills", title: "Phone bill"
  - "Current bill 12500 gewwa" -> member: "HOME", amount: 12500, category: "Utilities & Bills", title: "Current bill"
  - "Water bill 1800" -> member: "HOME", amount: 1800, category: "Utilities & Bills", title: "Water bill"
  - "Gedara badu gaththa 8500" -> member: "HOME", amount: 8500, category: "Groceries & House", title: "Gedara badu"
  - "Thaththata salli 10000 dunna" -> member: "DAD", amount: 10000, category: "General", title: "Salli dunna"
  - "Lorry tyre ekak damma 48000" -> member: "DAD", amount: 48000, category: "Fuel & Vehicle", title: "Lorry tyre"
  - "Mata shirt ekak gaththa 5000" -> member: "ME", amount: 5000, category: "Personal & Shopping", title: "Shirt ekak"
  - "Kade giya 3200" -> member: "ME", amount: 3200, category: "Groceries & House", title: "Kade giya"
  - "Diesel 15000" -> member: "DAD", amount: 15000, category: "Fuel & Vehicle", title: "Diesel"
  - "Lunch 850" -> member: "ME", amount: 850, category: "Food & Dining", title: "Lunch"
  - "Class fees 5000" -> member: "ME", amount: 5000, category: "Education", title: "Class fees"
  Set "action": "EXPENSE_LOG".
  Extract:
  - params.expenseAmount (number, e.g. 4500)
  - params.expenseMember: "MOM" (if Amma/Mom), "DAD" (if Thaththa/Dad/Lorry), "HOME" (if household bills/electricity/water/wifi/groceries for home), or "ME" (if personal/default)
  - params.expenseCategory: e.g. "Groceries & House", "Utilities & Bills", "Medical & Health", "Fuel & Vehicle", "Food & Dining", "Education", "Personal & Shopping", "General"
  - params.expenseTitle: description of the item

- For "EXPENSE_SUMMARY":
  Triggered when user asks to see expenses, monthly summaries, family spending, or how much was spent.
  Examples: "expenses summary", "viyadam monawada", "mey maase viyadam", "ammage viyadam kiyada", "gedara bills kiyada", "how much spent this month", "ammata kochchara giyada", "daily expense", "ada viyadam monada", "expenses this month", "viyadam list eka".
  Set "action": "EXPENSE_SUMMARY".
  Extract:
  - params.expenseMember: "MOM" (if asked specifically for Amma/Mom), "DAD" (if asked for Dad), "HOME" (if asked for home bills), "ME" (if asked for own), or "ALL" (if total/overall)
  - params.expensePeriod: "TODAY" (if ada/today), "THIS_MONTH" (default), or "LAST_MONTH"

- For "EXPENSE_DELETE" (Remove ONE specific or last accidentally added expense):
  Triggered when user asks to remove, delete, cancel, or undo a SINGLE expense (e.g. an expense added by mistake).
  Examples (English, Singlish, Sinhala):
  - "delete last expense", "remove last expense", "cancel last expense", "undo expense", "undo last expense"
  - "I accidentally added an expense, remove it", "remove that expense", "delete 3500 expense"
  - "wiyadam eka ain karanna", "viyadama delete karanna", "anthima wiyadama ain karanna", "waradila damma wiyadama ain karanna", "kade giya wiyadama ain karanna"
  - "අන්තිම වියදම අයින් කරන්න", "වැරදිලා දැම්ම වියදම මකන්න", "රුපියල් 500 වියදම අයින් කරන්න", "ඒ වියදම අයින් කරන්න"
  Set "action": "EXPENSE_DELETE".
  Extract:
  - params.expenseAmount (number if specified)
  - params.expenseTitle (description/text of the expense to delete, null if user just meant the last/most recent expense)
  - params.expenseMember (if specific member specified)

- For "EXPENSE_CLEAR_ALL" (Clear ALL expenses & start fresh / production reset):
  Triggered when user asks to clear, wipe, delete, or reset ALL expenses and start from zero / new.
  Examples (English, Singlish, Sinhala):
  - "clear all expenses", "delete all expenses", "reset expenses", "wipe all expenses", "start fresh with expenses", "remove all test expenses", "clear the expense list"
  - "wiyadam okkoma clear karanna", "okkoma viyadam ain karanna", "viyadam list eka clear karanna", "okkoma wiyadam delete karala aluthin patan gamu", "wiyadam reset karanna"
  - "වියදම් ඔක්කොම මකන්න", "ඔක්කොම වියදම් අයින් කරන්න", "වියදම් ලැයිස්තුව clear කරන්න", "වියදම් අලුතින් පටන් ගන්න"
  Set "action": "EXPENSE_CLEAR_ALL".
  Extract params.expenseMember ("ALL" by default, or "MOM"/"DAD"/"HOME"/"ME" only if explicitly scoped to one member).

CRITICAL ANTI-HALLUCINATION & SINHALA ACCURACY RULES:
- NEVER invent, guess, or fabricate ANY list items, expenses, reminders, tasks, phone numbers, prices, or facts that were NOT provided by the database!
- If the user asks in Sinhala, Singlish, or English about what is in their list ("mage list eke monada thiyenne", "ලැයිස්තුවේ මොනවද තියෙන්නේ", "list eka ewanna"), ALWAYS set "action": "LIST_VIEW" so the real database items are returned. NEVER write a fake list in "replyText"!
- If the user asks about their expenses ("වියදම් කීයද", "වියදම් මොනවද", "expenses list"), ALWAYS set "action": "EXPENSE_SUMMARY". NEVER invent amounts!
- If the user asks about a saved fact, contact, or memory in Sinhala/Singlish/English ("අම්මගේ නම්බර් එක", "මතකද...", "recall"), ALWAYS set "action": "RECALL" with params.recallQuery.
- If the user asks about today's tasks/reminders ("අද මොනවද තියෙන්නේ", "ada wada monada"), ALWAYS set "action": "BRIEFING_TODAY".

UNWANTED REPLY / SILENCE RULE:
- For casual one-word acknowledgments, noise, accidental messages, greetings that need no action, stickers, or unrelated chat NOT directed at Sera (e.g. "ok", "okay", "hari", "ela", "thanks", "thank you", "hmm", "hm", "aha", "bye", "👍", "🙏", random fragments with no question or command), set "action": "UNKNOWN" and "params.replyText": null so Sera stays QUIET and does NOT spam unwanted replies!
- Only use "CONVERSATIONAL_REPLY" when the user is genuinely talking to Sera, asking a real question, or explicitly greeting Sera directly. Keep Sinhala replies natural, grammatical, concise, and polite.

- For "TASK_DELETE":
  Triggered when user asks to delete or remove a task from their to-do list or Kanban board.
  Examples: "delete task", "remove task", "task eka ain karanna", "task delete karanna", "delete last task", "remove task call dinesh".
  Set "action": "TASK_DELETE".
  Extract:
  - params.taskTitle (name or search string of the task to delete)

- For "REMINDER_CANCEL":
  Triggered when user asks to cancel, delete, or remove a scheduled reminder.
  Examples: "cancel reminder", "delete reminder", "reminder eka cancel karanna", "reminder eka ain karanna", "cancel reminder meeting".
  Set "action": "REMINDER_CANCEL".
  Extract:
  - params.reminderTitle (name or search string of the reminder to cancel)

- For "CONVERSATIONAL_REPLY":
  Triggered for greetings, chatting, or casual remarks (e.g. "machan kohomada", "ada palliye practice yanna tiyenwa bn", "ela", "elakiri", "oyata puluwanda mata help karanna").
  Provide a warm, friendly, Sinhala/Singlish response as a close buddy (Memorae-style) in "replyText". NEVER return a robotic menu!

- For "SAVE_DRIVER":
  Triggered when the user registers or saves driver details (NIC, phone, vehicle, name, nickname) for future automatic recall in Air Force passes.
  Handles English, Sinhala Unicode, and Singlish.
  Examples:
  - "Dinesh ge details: NIC 199234567890, phone 0712345678, lorry 8993"
  - "driver save karanna Dinesh, 921456789V, 0711122334, lorry 8993"
  - "aluth driver kenek Dinesh nic 199012345678 lorry 8993"
  - "save driver Dinesh 870920326V 0775220563 lorry 4239"
  - "Dinesh ge wisthara save karanna"
  - "දිනේෂ් ඩ්‍රයිවර් විස්තර nic 199012345678 ලොරි 8993"
  Extract:
  - driverName / nickname: Clean English/Romanized TitleCase (e.g. "Dinesh", "Bandara", "Sarath").
  - driverNic: 10-character or 12-digit NIC.
  - driverPhone: 10-digit mobile number.
  - defaultVehicle: e.g. "WP PP - 8993" or "WP PP - 4239" or 4-digit lorry number.

- For "CREATE_PASS":
  Triggered when the user asks for a day pass, airforce pass, BIA pass, or cargo village security pass.
  Handles English, Sinhala Unicode ("එයාර් ෆෝස් පාස්", "දිනේෂ්ට පාස් එකක් දාන්න"), and Singlish.
  Examples:
  - "make a pass for dinesh"
  - "send a pass for dinesh from lorry 8993"
  - "send a pass for dinesh from lorry 4239"
  - "Send a pass for Dinesh from Lorry 4239"
  - "Pass for Dinesh, lorry 8993 tomorrow"
  - "Pass for Dinesh from lorry 4239"
  - "Dinesh ta pass ekak danna heta lorry 4239"
  - "airforce pass ekak hadanna bmk bandara ,2090201088285v .0775220563 , today"
  - "දිනේෂ්ට පාස් එකක් හදන්න ලොරි 4239"
  CRITICAL EXTRACTION RULES:
  - Extract driverName EXACTLY as specified (e.g. "Dinesh", "Bandara", "Sarath"). NEVER replace with dummy names or initials like "B. M. D. K. Bandara"!
  - If user mentions a lorry/vehicle (e.g. "from lorry 4239", "lorry 8993", "4239", "8993", "WP PP - 4239"), ALWAYS extract vehicleNumber as "WP PP - <4-digits>".
  - If user mentions NIC/ID (e.g. "199012345678", "2090201088285v"), extract driverNic. If omitted, set to null (it will be auto-loaded from driver profile memory).
  - If user mentions phone, extract driverPhone. If omitted, set to null (it will be auto-loaded from driver profile memory).
  - visitDate: "today", "tomorrow", or specific date string.

- For "ADD_PO":
  Triggered ONLY when the user explicitly asks to add or register a new transport Purchase Order (PO) to the logistics fleet dashboard.
  Examples: "add po 4521 for Hayleys", "new po 8821 lorry 8993".
  CRITICAL: Do NOT use "ADD_PO" for project proposals, quotations, IT invoices, or receipts!

- For "SERANEX_PROPOSAL":
  Triggered when user asks to create or generate a project proposal, quotation, scope document, or pricing plan for Seranex Digital Agency (also known as "CellX", "cellx", "ceylex", "cellex", "selanex", "seranex", "serenex", "sereneX", "serenx", "srx") or any digital/software/AI project.
  Examples:
  - "CellX eke project proposal ekak hadanna"
  - "cellx proposal for Welcome Ceylon Tours 150000"
  - "sereneX eke project proposal ekak hadanna"
  - "create a project proposal for a customer with specific pricing details"
  - "Seranex proposal ekak hadanna client: MAS Holdings, project: AI Chatbot, price: 150000"
  - "proposal for ABC logistics website 120,000 LKR"
  - "project proposal for Apex Soft 200,000"
  - "quotation ekak hadanna CellX"
  CRITICAL EXTRACTION RULES:
  - Extract clientName: client or company name (e.g. "Welcome Ceylon Tours", "Apex Soft", "ABC Logistics"). NEVER default to "Valued Client" if any client is mentioned!
  - Extract projectTitle: title or service description (e.g. "AI Chatbot Platform", "Tourism Web Portal").
  - Extract totalLkr: exact numeric amount in LKR (e.g. 150000, 120000, 200000).
  - Extract itemsList if individual pricing items are mentioned.
  - INTERVIEW & CLARIFICATION RULE:
    If the user asks to make, start, or create a proposal (e.g. "CellX eke project proposal ekak hadanna", "create a proposal", "proposal ekak oni", "make proposal", "proposal ekak danna") without providing sufficient project scope, target client, or key features, set "needsQuestions": true so the assistant can interview the user and ask structured clarifying questions.

- For "SERANEX_RECEIPT":
  Triggered when user asks for a payment receipt for Seranex / CellX ("CellX", "cellx", "ceylex", "cellex", "selanex", "seranex", "serenex", "sereneX", "srx") or any software/digital client payment.
  Examples:
  - "CellX eke receipt ekak danna"
  - "cellx receipt Apex Soft 50000"
  - "sereneX eke receipt ekak danna"
  - "Seranex receipt ekak hadanna client: Apex Soft, amount: 50,000"
  - "receipt for MAS 75000"
  - "resit ekak hadanna client ABC 60000"
  - "official receipt for client Apex Soft"
  CRITICAL EXTRACTION RULES:
  - Extract clientName: client or company name (e.g. "Apex Soft", "MAS", "ABC").
  - Extract totalLkr: exact numeric amount (e.g. 50000, 75000, 60000).
  - Extract projectTitle: what the payment was for.

- For "SERANEX_INVOICE":
  Triggered when user asks for an IT / digital software invoice for Seranex / CellX ("CellX", "cellx", "ceylex", "cellex", "selanex", "seranex", "serenex", "sereneX", "srx").
  Examples:
  - "CellX invoice ekak hadanna"
  - "cellx invoice client Apex Soft amount 80000"
  - "sereneX invoice ekak hadanna"
  - "Seranex invoice client: Apex Soft, amount: 80,000"
  - "IT invoice for Seranex client MAS 120000"
  - "invoice for software development 95000"
  CRITICAL EXTRACTION RULES:
  - Extract clientName: client or company name.
  - Extract totalLkr: exact numeric amount.
  - Extract projectTitle / description.

- For "CHITHILA_INVOICE":
  Triggered when user asks for a direct transport hire invoice for Chithila Transport.
  Examples:
  - "Chithila invoice ekak hadanna, customer: MAS Holdings, vehicle: WP PP-8993, route: BIA to Biyagama, amount: 45000"
  - "transport invoice MAS 45000 BIA to Katunayake"
  - "invoice ekak hadanna Hayleys Free Zone lorry 4239 amount 65000 from Colombo to Seeduwa"
  - "chithila invoice client: Hayleys, amount: 65000, lorry 4239, ref 19"
  CRITICAL EXTRACTION RULES:
  - Extract customer (or clientName): exact customer name. NEVER default to "MAS Holdings" if another customer is given!
  - Extract vehicleNumber: MUST extract whatever lorry / vehicle is mentioned (e.g. "4239", "WP PP - 4239", "1694", "DAC-1694", "4560", "LY-4560", "8993", "WP PP - 8993"). CRITICAL: NEVER default vehicleNumber to "WP PP - 8993" if another lorry/vehicle is mentioned! If no vehicle is mentioned, leave as null.
  - Extract refNumber: system transport reference number if specified (e.g. "H.F.Z - 019", "REF 19", "19", "ref no 20"). If not specified, leave null.
  - Extract startingPoint and destination (e.g. "Colombo", "Seeduwa", "BIA", "Biyagama").
  - Extract totalLkr: exact numeric amount in LKR.

- For "TIMETABLE_GENERATE":
  Triggered when user or Amma asks to build, plan, structure, or generate a timetable or daily/weekly routine from their described chores, activities, or day plan.
  Examples: "timetable එකක් හදලා දෙන්න", "timetable ekak hadanna", "daily schedule ekak hadala denna", "sanduda indan sikurada wenakan timetable ekak ona", "mage wada walata timetable ekak hadanna", "routine ekak hadala denna", "school timetable ekak wage timetable ekak type karala ewanna", "schedule ekak hadanna".
  Set "action": "TIMETABLE_GENERATE".
  CRITICAL INSTRUCTION:
  In "replyText", construct a comprehensive, beautifully structured, time-blocked schedule (e.g., partitioned into Morning, Afternoon, Evening, Night with emojis and exact hours like 04:00 AM - 04:30 AM). If addressing Amma, address her warmly and respectfully as "අම්මේ" and use polite Sinhala. Never schedule a blank calendar event or ask to set a single reminder when asked for a timetable!

- For "CALENDAR_SCHEDULE":
  Triggered when user wants to schedule an event, meeting, or appointment at a specific time.
  Examples: "Schedule meeting with MAS client tomorrow at 3pm", "Heta ude 10ta doctor appointment ekak danna", "Calendar ekata danna Friday 4pm call with client", "meeting ekak danna".
  NOTE: Do NOT use CALENDAR_SCHEDULE when the user asks for a routine or timetable for their whole day or week; use "TIMETABLE_GENERATE" instead!
  Extract calendarTitle, calendarDate, calendarTime, calendarLocation.

- For "MEDITATE_MODE":
  Triggered when user feels stressed, exhausted, fatigued, or asks for breathing exercises / meditation / focus mode.
  Examples: "nidimathai", "mahansi bn", "stress wela inne", "poddak relax wenna ona", "meditate", "breathing exercise", "focus mode", "mata mahansi".
  Provide a warm, caring response guiding them through 4-4-4-4 Box Breathing.

- For "LIST_CHECK":
  Triggered when user asks to check off or mark an item done on their list.
  Examples: "checked milk", "done diesel receipt", "list eke milk check karanna", "check off bread".
  Extract listItem.

- For "LIST_CLEAR":
  Triggered when user asks to clear completed items or clear their checklist.
  Examples: "clear list", "clear checklist", "list eka clear karanna".

Analyze the message and classify the intent into strict JSON with the following schema:
{
  "action": "CREATE_PASS" | "SAVE_DRIVER" | "SERANEX_PROPOSAL" | "SERANEX_RECEIPT" | "SERANEX_INVOICE" | "CHITHILA_INVOICE" | "ADD_PO" | "INVOICE_PO" | "SEND_DOCUMENTS" | "REMINDER" | "TEAM_REMINDERS" | "REMEMBER" | "RECALL" | "LIST_ADD" | "LIST_VIEW" | "LIST_CHECK" | "LIST_CLEAR" | "TASK_ADD" | "TASK_DELETE" | "REMINDER_CANCEL" | "BRIEFING_TODAY" | "UNPAID_SUMMARY" | "BRAIN_DUMP" | "EXPENSE_LOG" | "EXPENSE_SUMMARY" | "EXPENSE_DELETE" | "EXPENSE_CLEAR_ALL" | "CALENDAR_SCHEDULE" | "MEDITATE_MODE" | "TIMETABLE_GENERATE" | "CONVERSATIONAL_REPLY" | "UNKNOWN",
  "confidence": number between 0 and 1,
  "params": {
    "driverName": string | null,
    "nickname": string | null,
    "driverNic": string | null,
    "driverPhone": string | null,
    "vehicleNumber": string | null,
    "defaultVehicle": string | null,
    "visitDate": string | null,
    "poNumber": string | null,
    "customer": string | null,
    "clientName": string | null,
    "clientCompany": string | null,
    "clientEmail": string | null,
    "projectTitle": string | null,
    "projectGoal": string | null,
    "totalLkr": number | null,
    "currency": string | null,
    "startingPoint": string | null,
    "destination": string | null,
    "vehicleType": string | null,
    "itemsList": Array<{ description: string; amount: number; quantity?: number }> | null,
    "reminderTitle": string | null,
    "reminderDateStr": string | null,
    "isCritical": boolean | null,
    "fact": string | null,
    "recallQuery": string | null,
    "listItem": string | null,
    "taskTitle": string | null,
    "expenseAmount": number | null,
    "expenseCategory": string | null,
    "expenseMember": "ME" | "MOM" | "DAD" | "HOME" | "ALL" | null,
    "expensePeriod": "TODAY" | "THIS_MONTH" | "LAST_MONTH" | null,
    "expenseTitle": string | null,
    "refNumber": string | null,
    "replyText": string | null,
    "teamReminders": [
      {
        "targetName": string,
        "targetPhone": string | null,
        "task": string,
        "dateStr": string | null,
        "timeStr": string | null
      }
    ] | null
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

function safeParseJsonObject(rawContent: string): AssistantParsedAction | null {
  const cleaned = rawContent
    .replace(/```json\s*/gi, "")
    .replace(/```/g, "")
    .trim();
  const jsonMatch = cleaned.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;

  const candidate = jsonMatch[0];
  try {
    return JSON.parse(candidate) as AssistantParsedAction;
  } catch {
    // Repair common LLM JSON slips: trailing commas before } or ], and unescaped newlines
    try {
      const repaired = candidate
        .replace(/,\s*([}\]])/g, "$1")
        .replace(/\r?\n/g, " ");
      return JSON.parse(repaired) as AssistantParsedAction;
    } catch {
      return null;
    }
  }
}

async function callOpenRouterBrain(params: {
  apiKey: string;
  model: string;
  systemPrompt: string;
  userPrompt: string;
  title: string;
  useJsonFormat: boolean;
  maxTokens?: number;
}): Promise<{ ok: boolean; status: number; content: string; errorText: string }> {
  const bodyPayload: Record<string, unknown> = {
    model: params.model,
    temperature: 0.1,
    max_tokens: params.maxTokens || 550,
    messages: [
      { role: "system", content: params.systemPrompt },
      { role: "user", content: params.userPrompt },
    ],
  };
  if (params.useJsonFormat) {
    bodyPayload.response_format = { type: "json_object" };
  }

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://chithilatransport.lk",
      "X-Title": params.title,
    },
    body: JSON.stringify(bodyPayload),
    signal: AbortSignal.timeout(15000),
  });

  if (!res.ok) {
    const errorText = await res.text().catch(() => "");
    return { ok: false, status: res.status, content: "", errorText };
  }

  const payload = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return {
    ok: true,
    status: res.status,
    content: payload.choices?.[0]?.message?.content?.trim() || "",
    errorText: "",
  };
}

  try {
    const userPrompt = `User message from ${params.senderName || "User"}: "${params.text}"`;
    const modelCandidates = [...new Set([
      chosenModel,
      fallbackModel,
      "google/gemini-2.5-flash-lite",
    ].filter(Boolean))];

    for (const modelName of modelCandidates) {
      recordAiCall();
      let resp = await callOpenRouterBrain({
        apiKey,
        model: modelName,
        systemPrompt,
        userPrompt,
        title: "Sera AI Brain",
        useJsonFormat: true,
        maxTokens: dynamicMaxTokens,
      });

      // If provider rejected response_format with 400, retry same model without it
      if (!resp.ok && resp.status === 400) {
        resp = await callOpenRouterBrain({
          apiKey,
          model: modelName,
          systemPrompt,
          userPrompt,
          title: "Sera AI Brain",
          useJsonFormat: false,
          maxTokens: dynamicMaxTokens,
        });
      }

      if (resp.ok && resp.content) {
        const parsed = safeParseJsonObject(resp.content);
        if (parsed && parsed.action) {
          if (parsed.confidence >= 0.7 && parsed.action !== "UNKNOWN" && parsed.action !== "CONVERSATIONAL_REPLY") {
            recordLearnedTask({
              text: params.text,
              action: parsed.action,
              senderRole,
              paramsSummary: parsed.reason?.slice(0, 80),
            });
          }
          return parsed;
        }
        console.warn(
          `[OpenRouter Brain] Invalid JSON from ${modelName}, trying next model. Sample: ${resp.content.slice(0, 180)}`
        );
      } else if (!resp.ok) {
        console.warn(
          `[OpenRouter Brain] Model ${modelName} returned HTTP ${resp.status}: ${resp.errorText.slice(0, 180)}`
        );
      }
    }

    return null;
  } catch (err) {
    console.warn("[OpenRouter Brain Error]", err);
    return null;
  }
}

