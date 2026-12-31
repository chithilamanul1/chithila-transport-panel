import {
  addListItem,
  createMemory,
  createReminder,
  createUserTask,
  getDueReminders,
  getUserOrCreateList,
  getUserOrCreateTaskBoard,
  listUserReminders,
  listUserTasks,
  listUsers,
  searchMemories,
  updateReminderStatus,
  deleteReminder,
  cancelReminderByTitle,
  deleteUserTask,
  deleteUserTaskByTitle,
  deleteListItem,
  deleteMemory,
  getFamilyExpenseDailySummary,
  getFamilyExpenseMonthlySummary,
  createFamilyExpense,
  deleteFamilyExpense,
  deleteLatestFamilyExpense,
  clearAllFamilyExpenses,
  listAllLists,
  toggleListItem,
  clearCompletedListItems,
  updateTaskColumn,
  listAirforceDriverProfiles,
  listUserHabits,
  createUserHabit,
  logHabitCompletion,
  getUserHabitSummary,
  listAutopilotRules,
} from "./db";
import { sendCriticalSms } from "./smsGateway";
import { sendEvolutionWhatsApp } from "./evolution";
import { parseRelativeDate, detectFamilyMemberAndCategory, formatFamilyMemberLabel } from "./whatsappAssistant";
import type { BrainDumpItem } from "./ai";
import type { KanbanColumnStatus, MemoryRecord, ReminderRecord, UserTaskRecord } from "./types";

export interface IntentParseResult {
  intent:
    | "REMINDER"
    | "REMINDER_CANCEL"
    | "REMEMBER"
    | "RECALL"
    | "LIST_ADD"
    | "LIST_VIEW"
    | "LIST_CHECK"
    | "LIST_CLEAR"
    | "LIST_REMOVE"
    | "TASK_ADD"
    | "TASK_DELETE"
    | "TASK_COMPLETE"
    | "TASK_VIEW_TODAY"
    | "BRIEFING_WEEK"
    | "HABIT_LOG"
    | "HABIT_VIEW"
    | "AUTOPILOT_VIEW"
    | "CALENDAR_SCHEDULE"
    | "MEDITATE_MODE"
    | "EXPENSE_DELETE"
    | "EXPENSE_CLEAR_ALL"
    | "UNKNOWN";
  data?: Record<string, any>;
}

/**
 * Extracts date and exact time from English, Sinhala, and Singlish reminder requests.
 */
export function parseReminderTimeAndDate(text: string): { isoString: string; displayString: string } {
  const lower = text.toLowerCase();
  const now = new Date();

  // 1. Minute offsets: "winadi 2 kin", "in 2 minutes", "winadi 5", "2 mins", "විනාඩි 2"
  let mins = 0;
  const minMatch = lower.match(/(?:winadi|min|minute|minutes|විනාඩි)\s*(\d+)|(\d+)\s*(?:winadi|min|minute|minutes|විනාඩි)/);
  if (minMatch) {
    mins = parseInt(minMatch[1] || minMatch[2], 10);
  } else if (/(?:winadi\s*(?:dekak|deka|dekakin)|dekakin|විනාඩි\s*දෙක)/.test(lower)) {
    mins = 2;
  } else if (/(?:winadi\s*(?:thunak|thuna|thunakin)|thunakin|විනාඩි\s*තුන)/.test(lower)) {
    mins = 3;
  } else if (/(?:winadi\s*(?:pahak|paha|pahakin)|pahakin|විනාඩි\s*පහ)/.test(lower)) {
    mins = 5;
  } else if (/(?:winadi\s*(?:dahayak|dahaya|dahayakin)|dahayakin|විනාඩි\s*දහය)/.test(lower)) {
    mins = 10;
  } else if (/(?:winadi\s*(?:pahalawak|pahalawa|pahalawakin))/.test(lower)) {
    mins = 15;
  }

  if (mins > 0) {
    const targetTime = new Date(Date.now() + mins * 60 * 1000);
    const timeStr = targetTime.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Colombo" });
    return {
      isoString: targetTime.toISOString(),
      displayString: `in ${mins} minute${mins > 1 ? "s" : ""} (at ${timeStr})`,
    };
  }

  // 2. Day extraction (today, tomorrow, heta, etc.)
  const baseDateStr = parseRelativeDate(lower); // returns YYYY-MM-DD
  const isTomorrow = lower.includes("tomorrow") || lower.includes("heta") || lower.includes("heto") || lower.includes("හෙට");
  const isToday = lower.includes("today") || lower.includes("ada") || lower.includes("අද");

  // 3. Time extraction
  let hours = 9;
  let minutes = 0;

  const time24Match = lower.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
  const time12Match = lower.match(/\b(\d{1,2})(?:[:.]([0-5]\d))?\s*(am|pm)\b/);
  const sinhalaTimeMatch =
    lower.match(/(?:ude|උදේ|hawasa|හවස|dawal|දවල්|re|රෑ)\s*(\d{1,2})(?:[:.]([0-5]\d))?(?:ට|ta)?\b/) ||
    lower.match(/\b(\d{1,2})(?:[:.]([0-5]\d))?(?:ට|ta)\b/);

  if (time12Match) {
    hours = parseInt(time12Match[1], 10);
    minutes = time12Match[2] ? parseInt(time12Match[2], 10) : 0;
    const meridian = time12Match[3].toLowerCase();
    if (meridian === "pm" && hours < 12) hours += 12;
    if (meridian === "am" && hours === 12) hours = 0;
  } else if (time24Match) {
    hours = parseInt(time24Match[1], 10);
    minutes = parseInt(time24Match[2], 10);
  } else if (sinhalaTimeMatch) {
    hours = parseInt(sinhalaTimeMatch[1], 10);
    minutes = sinhalaTimeMatch[2] ? parseInt(sinhalaTimeMatch[2], 10) : 0;
    if ((lower.includes("hawasa") || lower.includes("හවස") || lower.includes("re") || lower.includes("රෑ") || lower.includes("pm")) && hours < 12) {
      hours += 12;
    }
  }

  // Calculate target UTC MS given Asia/Colombo (UTC+5:30)
  const [y, m, d] = baseDateStr.split("-").map(Number);
  const targetUtcMs = Date.UTC(y, m - 1, d, hours, minutes) - 5.5 * 3600 * 1000;
  const targetDate = new Date(targetUtcMs);

  const displayHours = hours.toString().padStart(2, "0");
  const displayMins = minutes.toString().padStart(2, "0");
  const dayLabel = isTomorrow ? "tomorrow" : isToday ? "today" : baseDateStr;
  const displayString = `${dayLabel} at ${displayHours}:${displayMins}`;

  return {
    isoString: targetDate.toISOString(),
    displayString,
  };
}

/**
 * Parses user input for Memorae second-brain features (Reminders, Memories, Lists, Tasks)
 */
export function parseSecondBrainIntent(text: string): IntentParseResult {
  const clean = text.trim();
  const lower = clean.toLowerCase();

  // If the message appears to be a compound multi-thought brain dump (multiple actions joined by 'and', commas, or multi-clauses),
  // return UNKNOWN so OpenRouter AI Brain parses each distinct item in parallel.
  const actionWordCount = [
    /\bremind\b/i.test(lower),
    /\badd\b/i.test(lower),
    /\btask\b/i.test(lower),
    /\bremember\b/i.test(lower),
    /\bspent\b|\bpaid\b/i.test(lower),
    /\blist\b/i.test(lower),
  ].filter(Boolean).length;

  if (actionWordCount >= 2 && (lower.includes(" and ") || lower.includes(",") || clean.length > 50)) {
    return { intent: "UNKNOWN" };
  }

  // 0.1 Reminder Cancel / Delete: "cancel reminder", "delete reminder", "reminder eka ain karanna"
  if (
    lower.startsWith("cancel reminder") ||
    lower.startsWith("delete reminder") ||
    lower.startsWith("remove reminder") ||
    lower.includes("reminder cancel") ||
    lower.includes("reminder eka cancel") ||
    lower.includes("reminder eka ain") ||
    lower.includes("reminder ain") ||
    lower.includes("මතක් කිරීම cancel") ||
    lower.includes("reminder delete")
  ) {
    const title = clean
      .replace(/^(?:cancel\s+reminder|delete\s+reminder|remove\s+reminder)\s*/i, "")
      .replace(/(?:reminder\s*(?:eka)?\s*(?:cancel|delete|ain\s*karanna|ain\s*kranna)?)$/i, "")
      .trim();
    return {
      intent: "REMINDER_CANCEL",
      data: { title },
    };
  }

  // 0.2 Task Delete / Complete: "delete task", "task eka ain karanna", "remove task"
  if (
    lower.startsWith("delete task") ||
    lower.startsWith("remove task") ||
    lower.startsWith("delete last task") ||
    lower.includes("task delete") ||
    lower.includes("task eka delete") ||
    lower.includes("task eka ain") ||
    lower.includes("task ain karanna") ||
    lower.includes("task ain kranna")
  ) {
    const title = clean
      .replace(/^(?:delete\s+task|remove\s+task|delete\s+last\s+task)\s*[:\s]*/i, "")
      .replace(/(?:task\s*(?:eka)?\s*(?:delete|remove|ain\s*karanna|ain\s*kranna))$/i, "")
      .trim();
    return {
      intent: "TASK_DELETE",
      data: { title },
    };
  }

  if (
    lower.startsWith("complete task") ||
    lower.startsWith("finish task") ||
    lower.includes("task done") ||
    lower.includes("task eka done") ||
    lower.includes("task eka iwarai")
  ) {
    const title = clean
      .replace(/^(?:complete\s+task|finish\s+task)\s*[:\s]*/i, "")
      .replace(/(?:task\s*(?:eka)?\s*(?:done|iwarai))$/i, "")
      .trim();
    return {
      intent: "TASK_COMPLETE",
      data: { title },
    };
  }

  // 0.3 Expense Delete / Undo: "delete last expense", "wiyadam ain karanna", "viyadama delete karanna"
  if (
    lower.startsWith("delete last expense") ||
    lower.startsWith("remove last expense") ||
    lower.startsWith("cancel last expense") ||
    lower.startsWith("undo expense") ||
    lower.startsWith("delete expense") ||
    lower.startsWith("remove expense") ||
    lower.includes("wiyadam ain") ||
    lower.includes("wiyadama ain") ||
    lower.includes("viyadam ain") ||
    lower.includes("viyadama ain") ||
    lower.includes("viyadam delete") ||
    lower.includes("wiyadam delete") ||
    lower.includes("වියදම අයින් කරන්න") ||
    lower.includes("වියදම delete")
  ) {
    const numMatch = clean.match(/(\d[\d,.]*)/);
    const amount = numMatch ? parseFloat(numMatch[1].replace(/,/g, "")) : undefined;
    const desc = clean
      .replace(/^(?:delete\s+last\s+expense|remove\s+last\s+expense|cancel\s+last\s+expense|undo\s+expense|delete\s+expense|remove\s+expense)\s*/i, "")
      .replace(/(?:(?:viyadam|wiyadam|වියදම)\s*(?:eka)?\s*(?:ain\s*karanna|ain\s*kranna|delete|remove))$/i, "")
      .trim();
    return {
      intent: "EXPENSE_DELETE",
      data: { amount, description: desc },
    };
  }

  // 0.4 List Item Removal: "remove milk from list", "list eken diesel receipt ain karanna"
  if (
    (lower.startsWith("remove ") && (lower.includes("from list") || lower.includes("from my list"))) ||
    (lower.startsWith("delete ") && (lower.includes("from list") || lower.includes("from my list"))) ||
    lower.includes("list eken ain") ||
    lower.includes("list eken delete")
  ) {
    const item = clean
      .replace(/^(?:remove|delete)\s+/i, "")
      .replace(/\s+from\s+(?:my\s+)?list.*$/i, "")
      .replace(/\s+list\s+eken\s*(?:ain\s*karanna|delete).*$/i, "")
      .trim();
    return {
      intent: "LIST_REMOVE",
      data: { item },
    };
  }

  // 1. Reminders: "remind me friday to renew domain", "thawa winadi 2 kin pass office ekata call karanna mathak karann", "හෙට උදේ 9ට Biyagama යන්න reminder එකක් දාන්න"
  if (
    lower.startsWith("remind ") ||
    lower.includes("remind me ") ||
    lower.includes("remind") ||
    lower.includes("mathak") ||
    lower.includes("reminder") ||
    lower.includes("මතක්")
  ) {
    const isCritical = lower.includes("critical") || lower.includes("urgent") || lower.includes("important");
    let target = "ME";
    let targetName = "";

    if (lower.includes("remind dad") || lower.includes("thaththata")) {
      target = "DAD";
      targetName = "Dad";
    } else {
      const otherMatch = clean.match(/(?:remind|mathak\s*karanna|mathak\s*kranna|mathak)\s+([a-zA-Z\u0D80-\u0DFF]+)/i);
      if (otherMatch) {
        const candidate = otherMatch[1].trim();
        const candLower = candidate.toLowerCase();
        if (!["me", "mata", "mama", "today", "tomorrow", "friday", "monday", "in", "thawa", "ada", "heta"].includes(candLower)) {
          target = candidate;
          targetName = candidate.replace(/(?:ta|ට)$/, "");
        }
      }
    }

    const { isoString, displayString } = parseReminderTimeAndDate(clean);

    // Extract reminder title cleanly
    let title = clean
      .replace(/^(?:thawa\s+)?(?:winadi\s*\d+\s*(?:kin)?|\d+\s*minutes?\s*(?:in)?|විනාඩි\s*\d+\s*කින්?)\s*/i, "")
      .replace(/^(?:remind\s+(?:me|dad|driver|sarath|bandara|[a-zA-Z]+)?\s*(?:to|about|that)?\s*)/i, "")
      .replace(/(?:mathak\s*karann[a]?|mathak\s*krann[a]?|mathak\s*karapan|mathak\s*krpn|reminder\s*ekak\s*danna|මතක්\s*කරන්න)$/i, "")
      .trim();

    title = title.replace(/\b(?:tomorrow|today|friday|monday|tuesday|wednesday|thursday|saturday|sunday|at\s+\d+(?:am|pm)?|heta|heto|ada|ude|hawasa|re)\b/gi, "").trim();
    if (!title) title = clean;

    return {
      intent: "REMINDER",
      data: {
        title,
        target,
        targetName,
        dateStr: isoString,
        displayTime: displayString,
        isCritical,
      },
    };
  }

  // 2. Remember Fact: "remember we gave Nimal LKR 42,000 for BIA hire", "remember domain expires in Jan", "mathaka thiyaganna ...", "මතක තියාගන්න ..."
  if (
    lower.startsWith("remember ") ||
    lower.startsWith("note ") ||
    lower.startsWith("save note ") ||
    lower.includes("mathaka thiyaganna") ||
    lower.includes("note karaganna") ||
    lower.includes("මතක තියාගන්න") ||
    lower.includes("නෝට් කරගන්න")
  ) {
    const fact = clean
      .replace(/^(?:remember|note|save\s+note|mathaka\s*thiyaganna|note\s*karaganna|මතක\s*තියාගන්න|නෝට්\s*කරගන්න)\s*/i, "")
      .trim();
    return {
      intent: "REMEMBER",
      data: { fact: fact || clean },
    };
  }

  // 3. Recall Fact: "what price did we give Nimal?", "recall domain", "recall Nimal", "mathakada", "mokakda", "ammage phone number eka kiyapan"
  if (
    lower.startsWith("recall ") ||
    lower.startsWith("what is ") ||
    lower.startsWith("what did ") ||
    lower.startsWith("what price ") ||
    lower.startsWith("where is ") ||
    lower.startsWith("who is ") ||
    lower.includes("price did we give") ||
    lower.startsWith("mathakada") ||
    lower.startsWith("mokakda") ||
    lower.endsWith(" kiyapan") ||
    lower.endsWith(" kiyanna") ||
    lower.endsWith(" kiyapanko") ||
    lower.includes("phone number") ||
    lower.includes("phone numbr") ||
    lower.includes("nic number") ||
    lower.startsWith("මතකද") ||
    lower.startsWith("මොකක්ද")
  ) {
    const query = clean
      .replace(/^(?:recall|what\s+is|what\s+did|what\s+price|where\s+is|who\s+is|mathakada|mokakda|මතකද|මොකක්ද)\s*/i, "")
      .replace(/(?:\s+kiyapan|\s+kiyanna|\s+kiyapanko|\s+mokakda)$/i, "")
      .replace(/\?+$/, "")
      .trim();
    return {
      intent: "RECALL",
      data: { query: query || clean },
    };
  }

  // 4. Dynamic Lists: "add diesel receipt to my list", "add fuel to list", "view list", "shopping list"
  if ((lower.startsWith("add ") && lower.includes("to my list")) || lower.includes("to list") || lower.includes("list ekata danna")) {
    const item = clean
      .replace(/^add\s+/i, "")
      .replace(/\s+to\s+(?:my\s+)?list.*$/i, "")
      .replace(/\s+list\s+ekata.*$/i, "")
      .trim();
    return {
      intent: "LIST_ADD",
      data: { item },
    };
  }

  if (lower === "list" || lower === "my list" || lower === "view list" || lower === "to-do list" || lower === "list eka") {
    return {
      intent: "LIST_VIEW",
    };
  }

  // 4.5 List Item Check Off: "checked milk", "done bread", "check off diesel receipt"
  if (lower.startsWith("check ") || lower.startsWith("done ") || lower.includes("check karanna") || lower.includes("done karanna")) {
    const item = clean
      .replace(/^(?:check|done)\s+/i, "")
      .replace(/(?:\s+check\s*karanna|\s+done\s*karanna)$/i, "")
      .trim();
    if (item && item.length >= 2) {
      return {
        intent: "LIST_CHECK",
        data: { item },
      };
    }
  }

  // 4.6 List Clear: "clear list", "clear checklist", "list eka clear karanna"
  if (lower === "clear list" || lower === "clear checklist" || lower.includes("list eka clear karanna") || lower === "clear completed") {
    return { intent: "LIST_CLEAR" };
  }

  // 4.7 Meditate & Focus Mode / Box Breathing (Anti-stress / Fatigue relief)
  if (
    lower === "meditate" ||
    lower === "meditation" ||
    lower === "focus mode" ||
    lower === "box breathing" ||
    lower.includes("breathing exercise") ||
    lower.includes("nidimathai") ||
    lower.includes("mahansi bn") ||
    lower.includes("mahansi mata") ||
    lower.includes("poddak mahansi") ||
    lower.includes("stress wela") ||
    lower.includes("stress eka") ||
    lower.includes("relax wenna ona") ||
    lower.includes("relax wenna") ||
    lower.includes("මහන්සි") ||
    lower.includes("නිදිමතයි")
  ) {
    return { intent: "MEDITATE_MODE" };
  }

  // 4.8 Calendar & Meeting Scheduling: "schedule meeting with client tomorrow at 3pm", "calendar ekata danna Friday 10am call"
  if (
    lower.startsWith("schedule ") ||
    lower.startsWith("calendar ") ||
    lower.startsWith("meeting ") ||
    lower.includes("meeting ekak danna") ||
    lower.includes("calendar ekata danna") ||
    lower.includes("doctor appointment") ||
    lower.includes("appointment ekak")
  ) {
    const cleanEvent = clean
      .replace(/^(?:schedule|calendar|meeting)\s*[:\s]*/i, "")
      .replace(/(?:meeting\s*ekak\s*danna|calendar\s*ekata\s*danna|appointment\s*ekak\s*danna)$/i, "")
      .trim();
    const { isoString, displayString } = parseReminderTimeAndDate(clean);
    return {
      intent: "CALENDAR_SCHEDULE",
      data: {
        title: cleanEvent || "Scheduled Meeting",
        dateStr: isoString,
        displayTime: displayString,
      },
    };
  }

  // 4.9 Weekly Briefing (Memorae Monday Focus & Week Plan)
  if (
    lower === "weekly" ||
    lower === "weekly briefing" ||
    lower === "this week" ||
    lower === "week plan" ||
    lower.includes("sathiye briefing") ||
    lower.includes("me sathiye") ||
    lower.includes("sathiye wada")
  ) {
    return { intent: "BRIEFING_WEEK" };
  }

  // 4.10 Habit Routines: "habits", "did workout", "completed habit gym", "habit status"
  if (
    lower.startsWith("did ") ||
    lower.startsWith("completed habit") ||
    lower.startsWith("habit done") ||
    lower.includes("workout done") ||
    lower.includes("gym giya") ||
    lower.includes("beheth biwwa") ||
    lower.includes("water 2l") ||
    lower.includes("habit log")
  ) {
    const habitName = clean
      .replace(/^(?:did|completed\s+habit|habit\s+done|habit\s+log)\s*/i, "")
      .replace(/(?:\s+done|\s+giya|\s+biwwa)$/i, "")
      .trim();
    return {
      intent: "HABIT_LOG",
      data: { habitName: habitName || "Daily Habit" },
    };
  }

  if (lower === "habits" || lower === "habit" || lower === "my habits" || lower === "routines" || lower.includes("habit list")) {
    return { intent: "HABIT_VIEW" };
  }

  // 4.11 Autopilot Rules
  if (lower === "autopilot" || lower === "rules" || lower === "automations" || lower.includes("autopilot rules") || lower.includes("smart rules")) {
    return { intent: "AUTOPILOT_VIEW" };
  }

  // 5. Kanban Tasks: ONLY for explicit imperative additions (e.g. "add task: inspect lorry 8993 brakes", "task: renew permit")
  const isTaskQuestion =
    lower.endsWith("?") ||
    lower.includes("mokakda") ||
    lower.includes("monawada") ||
    lower.includes("monada") ||
    lower.includes("kiyanna") ||
    lower.includes("kiyapan") ||
    lower.includes("thiyenawada") ||
    lower.includes("thiyeda") ||
    lower.includes("what") ||
    lower.includes("how") ||
    lower.includes("puluwanda");

  const isExplicitTaskAdd =
    lower.startsWith("add task:") ||
    lower.startsWith("add task ") ||
    lower.startsWith("task:") ||
    lower.startsWith("create task:") ||
    lower.startsWith("new task:") ||
    lower.includes("task ekak danna") ||
    lower.includes("task ekak add karanna") ||
    lower.includes("to-do list ekata danna");

  if (!isTaskQuestion && isExplicitTaskAdd) {
    const taskTitle = clean
      .replace(/^(?:add\s+task|task|create\s+task|new\s+task)[:\s]+/i, "")
      .replace(/\s+(?:task\s+ekak\s+danna|task\s+ekak\s+add\s+karanna|to-do\s+list\s+ekata\s+danna).*$/i, "")
      .trim();
    if (taskTitle.length >= 2) {
      return {
        intent: "TASK_ADD",
        data: { title: taskTitle },
      };
    }
  }

  if (
    lower === "today" ||
    lower === "what is on today" ||
    lower === "what's on today" ||
    lower === "what do i have today" ||
    lower === "briefing" ||
    lower === "morning briefing" ||
    lower.includes("ada schedule") ||
    lower.includes("ada monawada") ||
    lower.includes("ada monada") ||
    lower.includes("ada thiyenne") ||
    lower.includes("අද මොනවද") ||
    lower.includes("අද මොකද") ||
    lower.includes("අද මොනවාද") ||
    lower.includes("අද තියෙන්නේ") ||
    lower.includes("අද schedule")
  ) {
    return {
      intent: "TASK_VIEW_TODAY",
    };
  }

  return { intent: "UNKNOWN" };
}

/**
 * Handles second-brain commands and returns friendly, concise Memorae-style responses
 */
export async function executeSecondBrainCommand(params: {
  userIdOrPhone: string;
  userName: string;
  isDad?: boolean;
  intent: IntentParseResult;
}): Promise<string> {
  const { userIdOrPhone, userName, isDad, intent } = params;

  // 0.1 REMINDER CANCEL
  if (intent.intent === "REMINDER_CANCEL") {
    const title = intent.data?.title;
    const cancelled = await cancelReminderByTitle(userIdOrPhone, title);
    if (cancelled) {
      return (
        `🚫 *Reminder Cancelled!*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• *Reminder:* ${cancelled.title}\n` +
        `_මතක් කිරීම (Reminder) සාර්ථකව cancel කළා._ ⏰❌`
      );
    }
    return `⚠️ Cancel කිරීමට reminder එකක් හමුවුණේ නැත (No matching active reminder found). Check with "today".`;
  }

  // 0.2 TASK DELETE
  if (intent.intent === "TASK_DELETE") {
    const title = intent.data?.title;
    const deleted = await deleteUserTaskByTitle(userIdOrPhone, title);
    if (deleted) {
      return (
        `🗑️ *Task Removed!*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• *Deleted Task:* ${deleted.title}\n` +
        `_Task එක Second Brain Action Board එකෙන් සාර්ථකව delete කරලා අයින් කළා._ ✅`
      );
    }
    return `⚠️ Delete කිරීමට task එකක් හමුවුණේ නැත (No matching task found). Reply "today" to view active tasks.`;
  }

  // 0.3 TASK COMPLETE
  if (intent.intent === "TASK_COMPLETE") {
    const title = intent.data?.title;
    const tasks = await listUserTasks(userIdOrPhone);
    const target = title ? tasks.find((t) => t.title.toLowerCase().includes(title.toLowerCase())) : tasks[0];
    if (target) {
      await updateTaskColumn(target.id, "DONE");
      return (
        `🎉 *Task Completed!*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• *Task:* ${target.title}\n` +
        `_Kanban board එකේ DONE වලට move කළා._ ✅`
      );
    }
    return `⚠️ Complete කිරීමට task එකක් හමුවුණේ නැත (No matching task found).`;
  }

  // 0.4 EXPENSE DELETE
  if (intent.intent === "EXPENSE_DELETE") {
    const deleted = await deleteLatestFamilyExpense({
      amount: intent.data?.amount,
      descriptionQuery: intent.data?.description,
    });
    if (deleted) {
      const summary = await getFamilyExpenseMonthlySummary();
      const memberLabel = formatFamilyMemberLabel(deleted.member);
      return (
        `🗑️ *Family Expense Removed!*\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `• *Item:* ${deleted.description}\n` +
        `• *For:* ${memberLabel}\n` +
        `• *Amount Removed:* RS ${deleted.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `🏠 *Updated Household Spend (${summary.monthName}):* RS ${summary.totalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
        `_වියදම සාර්ථකව delete කරලා අයින් කළා._ ✅`
      );
    }
    return `⚠️ Delete කිරීමට වියදමක් හමුවුණේ නැත (No matching expense found). Reply "expenses" to see logged expenses.`;
  }

  // 0.45 EXPENSE CLEAR ALL (direct non-WhatsApp / dashboard helper)
  if (intent.intent === "EXPENSE_CLEAR_ALL") {
    const cleared = await clearAllFamilyExpenses({
      member: intent.data?.member || "ALL",
    });
    if (cleared.deletedCount === 0) {
      return `✨ No expenses found to clear — your expense list is already empty (RS 0.00).`;
    }
    return (
      `🧹 *All Expenses Cleared!*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `• *Records Removed:* ${cleared.deletedCount}\n` +
      `• *Total Cleared:* RS ${cleared.deletedTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `ඔක්කොම වියදම් අයින් කරලා RS 0.00 ඉඳන් අලුතින් පටන් ගන්න සූදානම්! ✅`
    );
  }

  // 0.5 LIST REMOVE
  if (intent.intent === "LIST_REMOVE" && intent.data) {
    const { item } = intent.data;
    const list = await getUserOrCreateList(userIdOrPhone, "Personal Checklist");
    const found = (list.items || []).find((i) => i.item_text.toLowerCase().includes(item.toLowerCase()));
    if (found) {
      await deleteListItem(list.id, found.id);
      return `🗑️ Removed *${found.item_text}* from your checklist! ✅`;
    }
    return `I couldn't find "${item}" on your checklist. Reply "list" to view items.`;
  }

  // 1. REMINDER
  if (intent.intent === "REMINDER" && intent.data) {
    const { title, target, targetName, dateStr, displayTime, isCritical } = intent.data;

    const reminder = await createReminder({
      creator_id: userIdOrPhone,
      creator_name: userName,
      target_user_id: target === "ME" ? userIdOrPhone : null,
      target_phone: target === "ME" ? userIdOrPhone : null,
      title,
      remind_at: dateStr,
      is_critical: isCritical,
      status: "PENDING",
      escalated_to_sms: false,
    });

    const isSinhala = /[\u0D80-\u0DFF]/.test(title) || /mathak|karanna|danna|heta|ada/i.test(title);

    if (target !== "ME" && targetName) {
      return `Done. I'll remind ${targetName} ${displayTime} on your behalf. ⏰`;
    }

    if (isSinhala) {
      return `Done! මම ඔයාට ${displayTime} මතක් කරන්නම්. ⏰\n📌 *${reminder.title}*`;
    }

    return `Done. I'll remind you ${displayTime}. ⏰`;
  }

  // 2. REMEMBER
  if (intent.intent === "REMEMBER" && intent.data) {
    const { fact } = intent.data;
    await createMemory({
      owner_id: userIdOrPhone,
      source_type: "TEXT",
      content_text: fact,
      is_archived: false,
    });

    const isSinhala = /[\u0D80-\u0DFF]/.test(fact) || /mathaka|thiyaganna|karanna/i.test(fact);
    return isSinhala
      ? `Done. මම ඒක මතක තියාගත්තා! ඕනෙම වෙලාවක අහන්න. 🧠`
      : `Stored. You can ask me anytime! 🧠`;
  }

  // 3. RECALL (Memorae Natural Photographic Memory Answer)
  if (intent.intent === "RECALL" && intent.data) {
    const { query } = intent.data;
    let memories = await searchMemories(userIdOrPhone, query);

    // Deep Memory Augmentation: Check Driver Profiles if query mentions names or credentials
    try {
      const drivers = await listAirforceDriverProfiles();
      const queryLower = query.toLowerCase();
      const matchedDriver = drivers.find(
        (d) =>
          queryLower.includes(d.nickname.toLowerCase()) ||
          queryLower.includes(d.driver_name.toLowerCase()) ||
          d.nickname.toLowerCase().includes(queryLower) ||
          d.driver_name.toLowerCase().includes(queryLower)
      );
      if (matchedDriver) {
        memories = [
          {
            id: `driver-${matchedDriver.id}`,
            owner_id: userIdOrPhone,
            source_type: "TEXT",
            content_text: `Driver ${matchedDriver.driver_name} (Nickname: ${matchedDriver.nickname}): NIC ${matchedDriver.driver_id_card}, Phone ${matchedDriver.driver_phone || "Not set"}, Vehicle ${matchedDriver.default_vehicle || "Not set"}`,
            is_archived: false,
            created_at: matchedDriver.updated_at,
            updated_at: matchedDriver.updated_at,
          },
          ...memories,
        ];
      }
    } catch {}

    // Deep Memory Augmentation: Check Recent Family Expenses if query asks about spending, bills, or costs
    if (/viyadam|bill|spent|ammata|gewwe|expense|cost|charge|fees|diesel|thela/i.test(query)) {
      try {
        const expSummary = await getFamilyExpenseMonthlySummary();
        const queryLower = query.toLowerCase();
        const matchingExp = expSummary.recentExpenses.filter(
          (e) =>
            e.description.toLowerCase().includes(queryLower) ||
            e.category.toLowerCase().includes(queryLower) ||
            queryLower.includes(e.description.toLowerCase())
        );
        if (matchingExp.length > 0) {
          const expTexts = matchingExp
            .slice(0, 3)
            .map(
              (e) =>
                `Expense on ${e.expense_date}: ${e.description} (${formatFamilyMemberLabel(e.member)}) - LKR ${e.amount.toLocaleString("en-US")} (${e.category})`
            );
          memories = [
            ...expTexts.map((txt) => ({
              id: `exp-${Math.random()}`,
              owner_id: userIdOrPhone,
              source_type: "TEXT" as const,
              content_text: txt,
              is_archived: false,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            })),
            ...memories,
          ];
        }
      } catch {}
    }

    if (!memories.length) {
      return `I don't have anything stored for "${query}" yet. Tell me anytime (e.g. "Remember [fact]") and I'll keep it for you! 🧠`;
    }

    // Try Memorae AI synthesis for a crisp, conversational answer (e.g. "€4,800. You told me on Tuesday.")
    const aiAnswer = await synthesizeMemoraeRecallWithAI({
      query,
      memories: memories.map((m) => m.content_text),
      userName,
    });

    if (aiAnswer) {
      return aiAnswer;
    }

    if (memories.length === 1) {
      const m = memories[0];
      const dateStr = new Date(m.created_at).toLocaleDateString("en-GB", { weekday: "long" });
      return `${m.content_text}\n_(Saved on ${dateStr})_`;
    }

    const items = memories.slice(0, 5).map((m) => `• ${m.content_text}`).join("\n");
    return `Here is what I remember for "${query}":\n\n${items}`;
  }

  // 3.5 CALENDAR SCHEDULE (Memorae Smart Agenda)
  if (intent.intent === "CALENDAR_SCHEDULE" && intent.data) {
    const { title, dateStr, displayTime, location } = intent.data;
    await createReminder({
      creator_id: userIdOrPhone,
      creator_name: userName,
      target_user_id: userIdOrPhone,
      target_phone: userIdOrPhone,
      title: `📅 ${title}${location ? ` @ ${location}` : ""}`,
      remind_at: dateStr,
      is_critical: true,
      status: "PENDING",
      escalated_to_sms: false,
    });
    return (
      `📅 *Calendar Event Scheduled!* ✅\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `• *Event:* ${title}\n` +
      `• *When:* ${displayTime}\n` +
      (location ? `• *Location:* ${location}\n` : "") +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Added to your daily agenda! I'll notify you on WhatsApp right on time. 🚀`
    );
  }

  // 3.6 MEDITATE & FOCUS MODE (Sera Box Breathing 4-4-4-4)
  if (intent.intent === "MEDITATE_MODE") {
    return (
      `🧘 *Sera Focus & Meditate Mode* (Box Breathing)\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `මචං, මහන්සි නම් හෝ stress එකක් දැනෙනවා නම් තත්පර කීපයකට ඇස් දෙක පියාගෙන මේ 4-4-4-4 Box Breathing එක කරමු:\n\n` +
      `1. 🌬️ *Inhale (හුස්ම ගන්න)* — තත්පර 4ක්\n` +
      `2. ⏸️ *Hold (හුස්ම අල්ලන් ඉන්න)* — තත්පර 4ක්\n` +
      `3. 💨 *Exhale (හුස්ම පිටකරන්න)* — තත්පර 4ක්\n` +
      `4. ⏸️ *Pause (නැවතී ඉන්න)* — තත්පර 4ක්\n\n` +
      `මේක වට 3ක් හෝ 4ක් කරන්න. ඔයාගේ මනසයි focus එකයි සම්පූර්ණයෙන්ම reset වෙයි! ✨\n` +
      `මම මෙතන ඉන්නවා, ready වුණාම කියන්න. 💪`
    );
  }

  // 4. LIST ADD
  if (intent.intent === "LIST_ADD" && intent.data) {
    const { item } = intent.data;
    const list = await getUserOrCreateList(userIdOrPhone, "Personal Checklist");
    const listItem = await addListItem(list.id, item);

    return (
      `📝 *Added to Checklist!*\n\n` +
      `• [ ] ${listItem.item_text}\n\n` +
      `Reply _"list"_ anytime to view your complete list.`
    );
  }

  // 4.1 LIST CHECK OFF
  if (intent.intent === "LIST_CHECK" && intent.data) {
    const { item } = intent.data;
    const list = await getUserOrCreateList(userIdOrPhone, "Personal Checklist");
    const found = (list.items || []).find((i) => i.item_text.toLowerCase().includes(item.toLowerCase()));
    if (found) {
      await toggleListItem(list.id, found.id, true);
      return `✅ Marked as done: *${found.item_text}* on your checklist!`;
    }
    return `I couldn't find "${item}" on your checklist. Reply _"list"_ to see active items.`;
  }

  // 4.2 LIST CLEAR
  if (intent.intent === "LIST_CLEAR") {
    const list = await getUserOrCreateList(userIdOrPhone, "Personal Checklist");
    const count = await clearCompletedListItems(list.id);
    return `🧹 Cleared ${count} completed item(s) from your checklist!`;
  }

  // 5. LIST VIEW (checks ALL lists belonging to the user so no real items are missed!)
  if (intent.intent === "LIST_VIEW") {
    const allLists = await listAllLists(userIdOrPhone);
    const nonEmptyLists = allLists.filter((l) => (l.items || []).length > 0);

    if (!nonEmptyLists.length) {
      return `📝 *Your Checklist is Empty!*\n\nSend _"Add [item] to my list"_ to add items.`;
    }

    if (nonEmptyLists.length === 1) {
      const list = nonEmptyLists[0];
      const items = list.items || [];
      const rendered = items.map((i, idx) => `${idx + 1}. [${i.is_checked ? "x" : " "}] ${i.item_text}`).join("\n");
      return (
        `📝 *${list.title}* (${items.length} items)\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `${rendered}\n` +
        `━━━━━━━━━━━━━━━━━━━━\n` +
        `Send _"Add [item] to my list"_ to add more.`
      );
    }

    const sections = nonEmptyLists.map((list) => {
      const items = list.items || [];
      const rendered = items.map((i, idx) => `${idx + 1}. [${i.is_checked ? "x" : " "}] ${i.item_text}`).join("\n");
      return `📋 *${list.title}* (${items.length})\n${rendered}`;
    });

    return (
      `📝 *Your Saved Lists*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `${sections.join("\n\n")}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Send _"Add [item] to my list"_ to add more.`
    );
  }

  // 6. TASK ADD
  if (intent.intent === "TASK_ADD" && intent.data) {
    const { title } = intent.data;
    const board = await getUserOrCreateTaskBoard(userIdOrPhone);
    const task = await createUserTask({
      boardId: board.id,
      ownerId: userIdOrPhone,
      title,
      columnStatus: "TODAY",
      priority: "HIGH",
    });

    return (
      `📌 *Task Added to Today's Kanban Board!*\n\n` +
      `• *Title:* ${task.title}\n` +
      `• *Column:* TODAY\n` +
      `• *Priority:* ${task.priority}\n\n` +
      `Reply _"today"_ to see your active tasks.`
    );
  }

  // 7. TASK VIEW TODAY / COMPREHENSIVE DAILY BRIEFING
  if (intent.intent === "TASK_VIEW_TODAY") {
    const [tasks, reminders, list] = await Promise.all([
      listUserTasks(userIdOrPhone),
      listUserReminders(userIdOrPhone),
      getUserOrCreateList(userIdOrPhone),
    ]);

    const todayTasks = tasks.filter((t) => t.column_status === "TODAY");
    const weekTasks = tasks.filter((t) => t.column_status === "THIS_WEEK");
    const pendingReminders = reminders.filter((r) => r.status === "PENDING" || r.status === "NOTIFIED");
    const activeListItems = (list.items || []).filter((i) => !i.is_checked);

    const nowStr = new Date().toLocaleDateString("en-US", {
      weekday: "long",
      month: "short",
      day: "numeric",
    });

    let reply = `☀️ *Daily Briefing & Second Brain* (${nowStr})\n━━━━━━━━━━━━━━━━━━━━\n`;

    // A. Today's Tasks
    if (todayTasks.length) {
      reply += `🎯 *Today's Focus:*\n` + todayTasks.map((t) => `• [ ] ${t.title}`).join("\n") + "\n\n";
    }

    // B. Scheduled Reminders
    if (pendingReminders.length) {
      reply +=
        `⏰ *Upcoming Reminders:*\n` +
        pendingReminders.slice(0, 4).map((r) => `• ${r.title} (${r.remind_at.slice(0, 10)})`).join("\n") +
        "\n\n";
    }

    // C. Active Checklist
    if (activeListItems.length) {
      reply +=
        `📋 *Checklist (${activeListItems.length} items):*\n` +
        activeListItems.slice(0, 4).map((i) => `• ${i.item_text}`).join("\n") +
        (activeListItems.length > 4 ? `\n_...and ${activeListItems.length - 4} more (send "list" to view all)_` : "") +
        "\n\n";
    }

    // D. This Week
    if (weekTasks.length) {
      reply += `📅 *This Week:* ${weekTasks.map((t) => t.title).join(", ")}\n\n`;
    }

    // E. Daily Habits Status (Memorae Habit Tracker)
    try {
      const habitSummary = await getUserHabitSummary(userIdOrPhone);
      if (habitSummary.totalHabits > 0) {
        reply +=
          `🔥 *Habits Today (${habitSummary.completedTodayCount}/${habitSummary.totalHabits}):*\n` +
          habitSummary.habits.map((h) => `• [${h.doneToday ? "x" : " "}] ${h.title} (Streak: ${h.streak}d)`).join("\n") +
          "\n\n";
      }
    } catch {}

    // F. Home & Family Financial Snapshot (Daily & Monthly)
    try {
      const dailyExp = await getFamilyExpenseDailySummary();
      const expSummary = await getFamilyExpenseMonthlySummary();
      reply += `💰 *Family Finance Snapshot:*\n`;
      if (dailyExp.total > 0) {
        reply += `• Today's Spend: RS ${dailyExp.total.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n`;
      }
      if (expSummary.totalAmount > 0) {
        reply +=
          `• Month to Date: RS ${expSummary.totalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
          `  (👩 Amma: RS ${expSummary.byMember.MOM.toLocaleString("en-US")} | 🏡 Home: RS ${expSummary.byMember.HOME.toLocaleString("en-US")} | 🧑 Me: RS ${expSummary.byMember.ME.toLocaleString("en-US")})\n\n`;
      } else {
        reply += `• No expenses logged yet this month.\n\n`;
      }
    } catch {}

    if (!todayTasks.length && !pendingReminders.length && !activeListItems.length) {
      reply += `🎉 *All clear!* No pending tasks or reminders for today.\n\n`;
    }

    reply +=
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `💡 *Quick Actions:*\n` +
      `• Send a voice note anytime to dump your thoughts\n` +
      `• _"Remind me [time] to [task]"_\n` +
      `• _"Add [item] to my list"_\n` +
      `• _"Did [habit]"_ to log habits | _"Weekly"_ for week plan\n` +
      `• _"Remember [fact]"_ or _"Recall [keyword]"_`;

    return reply;
  }

  // 8. WEEKLY BRIEFING (Memorae Feature: Monday Briefing & High-Impact Strategy)
  if (intent.intent === "BRIEFING_WEEK") {
    const [tasks, reminders, habits, expSummary] = await Promise.all([
      listUserTasks(userIdOrPhone),
      listUserReminders(userIdOrPhone),
      getUserHabitSummary(userIdOrPhone),
      getFamilyExpenseMonthlySummary().catch(() => null),
    ]);

    const weekTasks = tasks.filter((t) => t.column_status === "THIS_WEEK" || t.column_status === "TODAY");
    const upcomingReminders = reminders.filter((r) => r.status === "PENDING" || r.status === "NOTIFIED").slice(0, 5);

    let reply =
      `🗓️ *Weekly Briefing & Second Brain Strategic Plan*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `🚀 *Key Priorities for This Week:*\n`;

    if (weekTasks.length > 0) {
      reply += weekTasks.map((t) => `• [ ] ${t.title} (${t.priority})`).join("\n") + "\n\n";
    } else {
      reply += `• Set 2-3 major goals for this week to stay on top of your game!\n\n`;
    }

    if (upcomingReminders.length > 0) {
      reply +=
        `⏰ *Scheduled Deadlines:*\n` +
        upcomingReminders.map((r) => `• ${r.title} — ${r.remind_at.slice(0, 10)}`).join("\n") +
        "\n\n";
    }

    if (habits.totalHabits > 0) {
      reply +=
        `🔥 *Habit Consistency Target:*\n` +
        habits.habits.map((h) => `• ${h.title}: ${h.streak} day streak (Best: ${h.streak}d)`).join("\n") +
        "\n\n";
    }

    if (expSummary && expSummary.totalAmount > 0) {
      reply +=
        `💳 *Month-to-Date Family Budget:*\n` +
        `• Current Spend: RS ${expSummary.totalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
        `• Allocation: 👩 Amma RS ${expSummary.byMember.MOM.toLocaleString("en-US")} | 🏡 Home RS ${expSummary.byMember.HOME.toLocaleString("en-US")} | 🧑 Me RS ${expSummary.byMember.ME.toLocaleString("en-US")}\n\n`;
    }

    reply +=
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `💪 Have an unstoppable, productive week! Send voice notes anytime to capture ideas on the go.`;

    return reply;
  }

  // 9. HABIT LOGGING
  if (intent.intent === "HABIT_LOG" && intent.data) {
    const habitName = intent.data.habitName || "Daily Habit";
    const logged = await logHabitCompletion({
      ownerId: userIdOrPhone,
      habitTitleOrId: habitName,
    });

    return (
      `🔥 *Habit Logged Successfully!*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `• *Habit:* ${logged.habit.title}\n` +
      `• *Current Streak:* ${logged.habit.streak_count || 0} days in a row! ⚡\n` +
      `• *Status:* ${logged.alreadyDoneToday ? "Already recorded for today" : "Marked done for today ✅"}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Keep going, consistency creates greatness! Reply _"habits"_ to view all your routines.`
    );
  }

  // 10. HABIT VIEW
  if (intent.intent === "HABIT_VIEW") {
    const summary = await getUserHabitSummary(userIdOrPhone);
    if (summary.totalHabits === 0) {
      return (
        `🌱 *No Active Habits Set Up Yet!*\n\n` +
        `Track your daily routines easily by messaging:\n` +
        `• _"Did workout"_\n` +
        `• _"Did 2L water"_\n` +
        `• _"Beheth biwwa"_\n` +
        `I will build your streaks and remind you daily! 🚀`
      );
    }

    let reply =
      `🔥 *Your Daily Habits & Routine Streaks*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Progress Today: ${summary.completedTodayCount} of ${summary.totalHabits} completed\n\n`;

    for (const h of summary.habits) {
      const statusIcon = h.doneToday ? "✅ Done" : "⏳ Pending";
      reply += `• *${h.title}*: ${statusIcon} (Streak: ${h.streak} days)\n`;
    }

    reply +=
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Tip: Say _"Did [habit]"_ (e.g. _"Did workout"_) anytime to update your streak!`;

    return reply;
  }

  // 11. AUTOPILOT RULES VIEW
  if (intent.intent === "AUTOPILOT_VIEW") {
    const rules = await listAutopilotRules(userIdOrPhone);
    let reply =
      `⚡ *Sera Autopilot Rules Engine*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n`;

    for (const r of rules) {
      const status = r.is_enabled ? "🟢 Active" : "⚪ Inactive";
      reply += `• *${r.rule_name}* (${status})\n  _${r.action_description}_\n`;
    }

    reply +=
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `Autopilot monitors your transport invoices, budget limits, daily and Monday briefings automatically 24/7!`;

    return reply;
  }

  return "Elakiri machan! Mata tharuna. Me sambandawa reminder ekak daannada nathnam note ekak save karannada? Mokakda karanna one kiyala kiyanna. 😊";
}

/**
 * Processes a multi-action personal brain dump from a single voice note or text.
 * Automatically unpacks and files reminders, tasks, list items, expenses, and notes.
 */
export async function processBrainDump(params: {
  userIdOrPhone: string;
  userName: string;
  isDad?: boolean;
  items: BrainDumpItem[];
}): Promise<string> {
  const { userIdOrPhone, userName, isDad, items } = params;
  if (!items || items.length === 0) {
    return "🧠 No specific tasks or items detected in your brain dump.";
  }

  const results: string[] = [];

  for (const item of items) {
    try {
      if (item.type === "REMINDER") {
        const dateStr = parseRelativeDate(item.dateStr || "tomorrow");
        const remindAt = new Date(`${dateStr}T09:00:00.000Z`).toISOString();
        const r = await createReminder({
          creator_id: userIdOrPhone,
          creator_name: userName,
          target_user_id: userIdOrPhone,
          target_phone: userIdOrPhone,
          title: item.title,
          remind_at: remindAt,
          is_critical: Boolean(item.isCritical),
          status: "PENDING",
          escalated_to_sms: false,
        });
        results.push(`⏰ *Reminder:* ${r.title} (${dateStr})`);
      } else if (item.type === "TASK") {
        const board = await getUserOrCreateTaskBoard(userIdOrPhone);
        const t = await createUserTask({
          boardId: board.id,
          ownerId: userIdOrPhone,
          title: item.title,
          columnStatus: "TODAY",
          priority: item.isCritical ? "URGENT" : "MEDIUM",
        });
        results.push(`📌 *Task:* ${t.title} [TODAY]`);
      } else if (item.type === "LIST") {
        const list = await getUserOrCreateList(userIdOrPhone);
        await addListItem(list.id, item.title);
        results.push(`📋 *List:* ${item.title}`);
      } else if (item.type === "EXPENSE") {
        const rawAmt = Number(item.amount) || 0;
        const text = item.title;
        const { member, category } = detectFamilyMemberAndCategory(text);
        const exp = await createFamilyExpense({
          ownerId: userIdOrPhone,
          member,
          amount: rawAmt,
          category,
          description: text,
        });
        results.push(`💸 *Expense:* ${exp.description} (RS ${exp.amount.toLocaleString("en-US")} — ${formatFamilyMemberLabel(exp.member)})`);
      } else if (item.type === "MEMORY") {
        const fullContent = item.detail ? `${item.title}: ${item.detail}` : item.title;
        await createMemory({
          owner_id: userIdOrPhone,
          source_type: "TEXT",
          content_text: fullContent,
          is_archived: false,
        });
        results.push(`🧠 *Note:* ${fullContent}`);
      } else if ((item as any).type === "HABIT") {
        const logged = await logHabitCompletion({
          ownerId: userIdOrPhone,
          habitTitleOrId: item.title,
        });
        results.push(`🔥 *Habit:* ${logged.habit.title} (${logged.habit.streak_count || 0}d streak)`);
      }
    } catch (err) {
      console.warn("[Brain Dump Item Error]", err);
    }
  }

  return (
    `⚡ *Personal Brain Dump Unpacked!* (${results.length} items)\n` +
    `━━━━━━━━━━━━━━━━━━━━\n` +
    results.join("\n") +
    `\n━━━━━━━━━━━━━━━━━━━━\n` +
    `All items organized in your personal Second Brain.\n` +
    `Reply _"today"_ to review your schedule.`
  );
}

/**
 * Synthesizes a natural, concise, photographic memory answer from stored facts (Memorae style).
 * e.g., "What price did I give Javier?" -> "€4,800. You told me on Tuesday."
 */
export async function synthesizeMemoraeRecallWithAI(params: {
  query: string;
  memories: string[];
  userName: string;
}): Promise<string | null> {
  const openRouterKey = (process.env.OPENROUTER_API_KEY || "").trim();
  const directGeminiKey = (
    process.env.GEMINI_API_KEY?.startsWith("AIzaSy")
      ? process.env.GEMINI_API_KEY
      : process.env.GOOGLE_TTS_API_KEY?.startsWith("AIzaSy")
        ? process.env.GOOGLE_TTS_API_KEY
        : process.env.GEMINI_API_KEY || process.env.GOOGLE_TTS_API_KEY || ""
  ).trim();

  const prompt =
    `You are "Sera", the personal Second Brain AI for ${params.userName} in Sri Lanka.\n` +
    `The user asked: "${params.query}".\n` +
    `Here are the ONLY stored memories/facts returned from the database:\n` +
    params.memories.map((m) => `- ${m}`).join("\n") +
    `\nSTRICT ACCURACY RULES:\n` +
    `1. ONLY state facts, numbers, prices, or items that appear verbatim in the list above.\n` +
    `2. NEVER invent, add, assume, or hallucinate any extra items, amounts, dates, or names that are NOT in the list above.\n` +
    `3. If the stored memories do NOT directly answer the question, say clearly that you don't have that exact detail saved.\n` +
    `4. Answer concisely (1-2 sentences). If asked in Sinhala or Singlish, answer accurately and naturally in matching Sinhala or Singlish.`;

  // 1. Primary Engine: OpenRouter (Fast & Resilient)
  if (openRouterKey) {
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${openRouterKey}`,
          "Content-Type": "application/json",
          "HTTP-Referer": process.env.NEXT_PUBLIC_APP_URL || "https://chithilatransport.lk",
          "X-Title": "Chithila Second Brain Recall",
        },
        body: JSON.stringify({
          model: process.env.OPENROUTER_DEFAULT_MODEL || "google/gemini-2.5-flash",
          messages: [{ role: "user", content: prompt }],
          temperature: 0.1,
          max_tokens: 500,
        }),
        signal: AbortSignal.timeout(7000),
      });

      if (res.ok) {
        const data = await res.json().catch(() => null);
        const reply = data?.choices?.[0]?.message?.content?.trim();
        if (reply) return reply;
      }
    } catch (err) {
      console.warn("[OpenRouter Memory Recall Exception]", err);
    }
  }

  // 2. Secondary Engine: Direct Google Gemini API
  if (directGeminiKey && !directGeminiKey.includes("ByWPPi")) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${directGeminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.2, maxOutputTokens: 150 },
          }),
          signal: AbortSignal.timeout(6000),
        }
      );
      if (res.ok) {
        const data = await res.json().catch(() => null);
        return data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
      }
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Executes multi-person team reminders on behalf of the user (Memorae feature: "Reminders for others").
 * e.g., "Sofía, the drawings on Monday at 10. Iván, the quote on Tuesday at 11:30. Marta, the delivery notes on Friday at 12."
 * -> "Done. I'll remind each of them at their time, on your behalf."
 */
export async function executeTeamRemindersCommand(params: {
  userIdOrPhone: string;
  userName: string;
  items: Array<{
    targetName: string;
    targetPhone?: string | null;
    task: string;
    dateStr?: string | null;
    timeStr?: string | null;
  }>;
}): Promise<string> {
  const { userIdOrPhone, userName, items } = params;
  if (!items || items.length === 0) {
    return "Done! But no team members or tasks were specified.";
  }

  // Fetch users to resolve phone numbers
  const allUsers = await listUsers().catch(() => []);
  const scheduled: string[] = [];

  for (const item of items) {
    const cleanTargetName = item.targetName.trim();
    let phone = item.targetPhone?.replace(/\D/g, "") || "";

    if (!phone) {
      // Lookup in users (drivers, staff, admins)
      const matched = allUsers.find((u) => {
        const full = (u.full_name || "").toLowerCase();
        const user = (u.username || "").toLowerCase();
        const target = cleanTargetName.toLowerCase();
        return full.includes(target) || user.includes(target) || target.includes(user);
      });
      if (matched?.phone) {
        phone = matched.phone.replace(/\D/g, "");
      }
    }

    // Default dad if mentioned
    if (!phone && (cleanTargetName.toLowerCase().includes("dad") || cleanTargetName.toLowerCase().includes("thaththa"))) {
      phone = "94775220563";
    }

    const rawTime = `${item.dateStr || "today"} ${item.timeStr || "09:00"}`.trim();
    const { isoString, displayString } = parseReminderTimeAndDate(rawTime);

    await createReminder({
      creator_id: userIdOrPhone,
      creator_name: userName,
      target_user_id: null,
      target_phone: phone || null,
      title: item.task,
      remind_at: isoString,
      is_critical: false,
      status: "PENDING",
      escalated_to_sms: false,
    });

    scheduled.push(`• *${cleanTargetName}:* ${item.task} (${displayString})`);
  }

  if (items.length === 1) {
    const parts = scheduled[0].split("(");
    const when = parts[1] ? parts[1].replace(")", "") : "soon";
    return `Done. I'll remind ${items[0].targetName} ${when} on your behalf. ⏰`;
  }

  return (
    `Done. I'll remind each of them at their time, on your behalf. ⏰\n\n` +
    scheduled.join("\n")
  );
}

/**
 * Cron / background watchdog that checks for due reminders and delivers WhatsApp nudges.
 * If a critical reminder is not acknowledged within 30 minutes, it automatically escalates via SMS.
 */
export async function runReminderWatchdog(): Promise<{ processedCount: number; escalatedCount: number }> {
  const due = await getDueReminders();
  let processedCount = 0;
  let escalatedCount = 0;

  const now = new Date();

  for (const reminder of due) {
    const targetPhone = reminder.target_phone || reminder.creator_id;
    if (!targetPhone) continue;

    // A. Initial notification (Memorae: "From Laura: you hand in the drawings today.")
    if (reminder.status === "PENDING" && !reminder.snoozed_until) {
      const isForOther = Boolean(reminder.target_phone && reminder.target_phone !== reminder.creator_id);

      const msg = isForOther
        ? `⏰ *Reminder from ${reminder.creator_name}*\n\n` +
          `📌 *Task:* ${reminder.title}\n\n` +
          `_(Delivered by Chithila Assistant on behalf of ${reminder.creator_name})_`
        : `⏰ *REMINDER NUDGE*\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `📌 *Task:* ${reminder.title}\n` +
          `👤 *From:* ${reminder.creator_name}\n` +
          `━━━━━━━━━━━━━━━━━━━━\n` +
          `Reply:\n` +
          `*1* — Acknowledge & Done\n` +
          `*2* — Snooze 1 hour`;

      await sendEvolutionWhatsApp({ to: targetPhone, message: msg });
      await updateReminderStatus(reminder.id, "NOTIFIED");
      processedCount++;
    }

    // B. Critical SMS Escalation check: if critical, notified > 30 minutes ago, and still not acknowledged
    if (
      reminder.is_critical &&
      !reminder.escalated_to_sms &&
      reminder.status === "NOTIFIED"
    ) {
      const remindAtTime = new Date(reminder.remind_at).getTime();
      const elapsedMinutes = (now.getTime() - remindAtTime) / (60 * 1000);

      if (elapsedMinutes >= 30) {
        await sendCriticalSms({
          to: targetPhone,
          message: `URGENT ACTION REQUIRED: ${reminder.title}. Please check your WhatsApp assistant.`,
          isCritical: true,
        });

        await updateReminderStatus(reminder.id, "NOTIFIED", {
          escalated_to_sms: true,
        });
        escalatedCount++;
      }
    }
  }

  return { processedCount, escalatedCount };
}
