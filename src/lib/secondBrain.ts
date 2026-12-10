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
  searchMemories,
  updateReminderStatus,
} from "./db";
import { sendCriticalSms } from "./smsGateway";
import { sendEvolutionWhatsApp } from "./evolution";
import { parseRelativeDate } from "./whatsappAssistant";
import type { KanbanColumnStatus, MemoryRecord, ReminderRecord, UserTaskRecord } from "./types";

export interface IntentParseResult {
  intent: "REMINDER" | "REMEMBER" | "RECALL" | "LIST_ADD" | "LIST_VIEW" | "TASK_ADD" | "TASK_VIEW_TODAY" | "UNKNOWN";
  data?: Record<string, any>;
}

/**
 * Parses user input for Memorae second-brain features (Reminders, Memories, Lists, Tasks)
 */
export function parseSecondBrainIntent(text: string): IntentParseResult {
  const clean = text.trim();
  const lower = clean.toLowerCase();

  // 1. Reminders: "remind me friday to renew domain", "remind dad tomorrow at 9am to check lorry"
  if (lower.startsWith("remind ") || lower.includes("remind me ") || lower.includes("mathak karanna")) {
    const isCritical = lower.includes("critical") || lower.includes("urgent") || lower.includes("important");
    let target = "ME";
    if (lower.includes("remind dad")) target = "DAD";
    if (lower.includes("remind driver") || lower.includes("remind sarath") || lower.includes("remind bandara")) target = "DRIVER";

    // Extract reminder time & title
    const dateStr = parseRelativeDate(lower);
    let title = clean.replace(/^(?:remind\s+(?:me|dad|driver|sarath|bandara)?\s*(?:to|about|that)?\s*)/i, "").trim();
    title = title.replace(/\b(?:tomorrow|today|friday|monday|tuesday|wednesday|thursday|saturday|sunday|at\s+\d+(?:am|pm)?)\b/gi, "").trim();
    if (!title) title = clean;

    return {
      intent: "REMINDER",
      data: {
        title,
        target,
        dateStr,
        isCritical,
      },
    };
  }

  // 2. Remember Fact: "remember we gave Nimal LKR 42,000 for BIA hire", "remember domain expires in Jan"
  if (lower.startsWith("remember ") || lower.startsWith("note ") || lower.startsWith("save note ")) {
    const fact = clean.replace(/^(?:remember|note|save\s+note)\s+/i, "").trim();
    return {
      intent: "REMEMBER",
      data: { fact },
    };
  }

  // 3. Recall Fact: "what price did we give Nimal?", "recall domain", "recall Nimal"
  if (lower.startsWith("recall ") || lower.startsWith("what is ") || lower.startsWith("what did ") || lower.startsWith("what price ") || lower.includes("price did we give")) {
    const query = clean.replace(/^(?:recall|what\s+is|what\s+did|what\s+price)\s+/i, "").replace(/\?+$/, "").trim();
    return {
      intent: "RECALL",
      data: { query: query || clean },
    };
  }

  // 4. Dynamic Lists: "add diesel receipt to my list", "add fuel to list", "view list", "shopping list"
  if (lower.startsWith("add ") && lower.includes("to my list") || lower.includes("to list")) {
    const item = clean.replace(/^add\s+/i, "").replace(/\s+to\s+(?:my\s+)?list.*$/i, "").trim();
    return {
      intent: "LIST_ADD",
      data: { item },
    };
  }

  if (lower === "list" || lower === "my list" || lower === "view list" || lower === "to-do list") {
    return {
      intent: "LIST_VIEW",
    };
  }

  // 5. Kanban Tasks: "add task: inspect lorry 8993 brakes", "task: renew permit", "today"
  if (lower.startsWith("add task") || lower.startsWith("task:") || lower.startsWith("task ")) {
    const taskTitle = clean.replace(/^(?:add\s+)?task[:\s]+/i, "").trim();
    return {
      intent: "TASK_ADD",
      data: { title: taskTitle },
    };
  }

  if (lower === "today" || lower === "what is on today" || lower === "briefing" || lower === "morning briefing") {
    return {
      intent: "TASK_VIEW_TODAY",
    };
  }

  return { intent: "UNKNOWN" };
}

/**
 * Handles second-brain commands and returns the formatted response
 */
export async function executeSecondBrainCommand(params: {
  userIdOrPhone: string;
  userName: string;
  isDad?: boolean;
  intent: IntentParseResult;
}): Promise<string> {
  const { userIdOrPhone, userName, isDad, intent } = params;

  // 1. REMINDER
  if (intent.intent === "REMINDER" && intent.data) {
    const { title, target, dateStr, isCritical } = intent.data;
    const remindAt = new Date(`${dateStr}T09:00:00.000Z`).toISOString();

    const reminder = await createReminder({
      creator_id: userIdOrPhone,
      creator_name: userName,
      target_user_id: target === "ME" ? userIdOrPhone : null,
      target_phone: target === "ME" ? userIdOrPhone : null,
      title,
      remind_at: remindAt,
      is_critical: isCritical,
      status: "PENDING",
      escalated_to_sms: false,
    });

    const critBadge = isCritical ? "🚨 *CRITICAL ALERT (SMS Fallback Enabled)*\n" : "";
    return (
      `⏰ *Reminder Scheduled!*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `${critBadge}` +
      `📌 *Task:* ${reminder.title}\n` +
      `📅 *Date:* ${dateStr} at 09:00 AM\n` +
      `👤 *Target:* ${target === "ME" ? "You" : target}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `You will receive a WhatsApp nudge when due. Reply *1* to acknowledge or *2* to snooze.`
    );
  }

  // 2. REMEMBER
  if (intent.intent === "REMEMBER" && intent.data) {
    const { fact } = intent.data;
    const memory = await createMemory({
      owner_id: userIdOrPhone,
      source_type: "TEXT",
      content_text: fact,
      is_archived: false,
    });

    return (
      `🧠 *Fact Saved to Memory!*\n\n` +
      `_"${memory.content_text}"_\n\n` +
      `You can recall this anytime by asking _"What did we give Nimal?"_ or _"Recall [keyword]"_.`
    );
  }

  // 3. RECALL
  if (intent.intent === "RECALL" && intent.data) {
    const { query } = intent.data;
    const memories = await searchMemories(userIdOrPhone, query);

    if (!memories.length) {
      return (
        `🔍 *No Memories Found for: "${query}"*\n\n` +
        `Send _"Remember [fact]"_ to store facts, prices, quotes, and notes.`
      );
    }

    const items = memories.slice(0, 5).map((m, idx) => `• ${m.content_text} _(${new Date(m.created_at).toLocaleDateString()})_`).join("\n");
    return (
      `🧠 *Recalled Facts for "${query}":*\n\n` +
      `${items}\n\n` +
      `Found ${memories.length} relevant record(s).`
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

  // 5. LIST VIEW
  if (intent.intent === "LIST_VIEW") {
    const list = await getUserOrCreateList(userIdOrPhone, "Personal Checklist");
    const items = list.items || [];

    if (!items.length) {
      return `📝 *Your Checklist is Empty!*\n\nSend _"Add [item] to my list"_ to add items.`;
    }

    const rendered = items.map((i, idx) => `${idx + 1}. [${i.is_checked ? "x" : " "}] ${i.item_text}`).join("\n");
    return (
      `📝 *${list.title}* (${items.length} items)\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `${rendered}\n` +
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

  // 7. TASK VIEW TODAY
  if (intent.intent === "TASK_VIEW_TODAY") {
    const tasks = await listUserTasks(userIdOrPhone);
    const todayTasks = tasks.filter((t) => t.column_status === "TODAY");
    const weekTasks = tasks.filter((t) => t.column_status === "THIS_WEEK");

    let reply = `☀️ *Morning Briefing & Action Plan*\n━━━━━━━━━━━━━━━━━━━━\n`;

    if (!todayTasks.length && !weekTasks.length) {
      reply += `No urgent tasks scheduled for today. You are all caught up! 🎉\n\n`;
    } else {
      if (todayTasks.length) {
        reply += `🎯 *Today's Focus:*\n` + todayTasks.map((t) => `• [ ] ${t.title}`).join("\n") + "\n\n";
      }
      if (weekTasks.length) {
        reply += `📅 *This Week:*\n` + weekTasks.map((t) => `• ${t.title}`).join("\n") + "\n\n";
      }
    }

    reply += `Send _"Add task: [title]"_ or _"Pass for [driver] [lorry] tomorrow"_ anytime.`;
    return reply;
  }

  return "⚠️ Command not recognized. Send _help_ to see all operational and personal commands.";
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

    // A. Initial notification
    if (reminder.status === "PENDING" && !reminder.snoozed_until) {
      const msg =
        `⏰ *REMINDER NUDGE*\n` +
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
