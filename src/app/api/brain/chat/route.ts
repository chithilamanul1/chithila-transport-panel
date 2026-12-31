import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { parseAssistantBrainIntentWithAI } from "@/lib/ai";
import {
  clearAllFamilyExpenses,
  createFamilyExpense,
  deleteLatestFamilyExpense,
  deleteUserTaskByTitle,
  cancelReminderByTitle,
  getFamilyExpenseMonthlySummary,
  getAmmiDefaultTimetable,
  getChithilaDefaultTimetable,
  formatTimetableForWhatsApp,
  saveUserTimetable,
} from "@/lib/db";
import {
  executeSecondBrainCommand,
  parseReminderTimeAndDate,
  parseSecondBrainIntent,
  processBrainDump,
} from "@/lib/secondBrain";
import {
  detectFamilyMemberAndCategory,
  formatFamilyExpenseLoggedReply,
  formatFamilyExpenseSummaryReply,
  formatFamilyMemberLabel,
  generateFriendlyAssistantResponse,
  processGeneralTransportQuery,
} from "@/lib/whatsappAssistant";
import type { FamilyMember } from "@/lib/types";

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
  }

  try {
    const body = await req.json();
    const text = String(body?.message || body?.query || "").trim();
    if (!text) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    const ownerId = user.id;
    const senderName = user.full_name || user.username || "Chithila";
    const isMom = senderName.toLowerCase().includes("mom") || senderName.toLowerCase().includes("amma");
    const isDad = senderName.toLowerCase().includes("dad") || senderName.toLowerCase().includes("thaththa");

    // 1. Primary AI brain (gemini-3.1-flash-lite + self-learning + zero-credit fast-path)
    const aiResult = await parseAssistantBrainIntentWithAI({
      text,
      senderName,
      isMom,
      isDad,
    });

    const action = aiResult?.action || "UNKNOWN";
    const params = aiResult?.params || {};
    let reply = "";
    let mutated = false;
    let navigateTo: string | null = null;

    if (action === "EXPENSE_CLEAR_ALL") {
      const member = (params.expenseMember || "ALL") as FamilyMember | "ALL";
      const cleared = await clearAllFamilyExpenses({ member });
      reply =
        cleared.deletedCount === 0
          ? "Your expense list is already empty (RS 0.00)."
          : `Cleared ${cleared.deletedCount} expense(s) totaling RS ${cleared.deletedTotal.toLocaleString("en-US", { minimumFractionDigits: 2 })}. Ready to start fresh from RS 0.00!`;
      mutated = true;
      navigateTo = "/expenses";
    } else if (action === "EXPENSE_DELETE") {
      const amount = params.expenseAmount ? Math.abs(Number(params.expenseAmount)) : undefined;
      const member =
        params.expenseMember && params.expenseMember !== "ALL"
          ? (params.expenseMember as FamilyMember)
          : undefined;
      const deleted = await deleteLatestFamilyExpense({
        ownerId,
        member,
        amount,
        descriptionQuery: params.expenseTitle || text,
      });
      if (deleted) {
        const summary = await getFamilyExpenseMonthlySummary();
        reply = `Removed "${deleted.description}" (RS ${deleted.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })}). Updated monthly total: RS ${summary.totalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}.`;
        mutated = true;
        navigateTo = "/expenses";
      } else {
        reply = "No matching expense found to delete.";
      }
    } else if (action === "EXPENSE_LOG") {
      const auto = detectFamilyMemberAndCategory(text);
      const amount = Math.abs(Number(params.expenseAmount) || auto.amount || 0);
      if (amount > 0) {
        const record = await createFamilyExpense({
          ownerId,
          member: (params.expenseMember || auto.member) as FamilyMember,
          amount,
          category: params.expenseCategory || auto.category || "General",
          description: params.expenseTitle || auto.description || text,
        });
        const summary = await getFamilyExpenseMonthlySummary();
        reply = await formatFamilyExpenseLoggedReply(record, summary);
        mutated = true;
        navigateTo = "/expenses";
      } else {
        reply = "Please include the amount (e.g. \"Kade giya 3500\").";
      }
    } else if (action === "EXPENSE_SUMMARY") {
      const memberFilter = (params.expenseMember || "ALL") as FamilyMember | "ALL";
      const period = (params.expensePeriod || "THIS_MONTH") as "TODAY" | "THIS_MONTH" | "LAST_MONTH";
      reply = await formatFamilyExpenseSummaryReply(memberFilter, period);
      navigateTo = "/expenses";
    } else if (action === "REMINDER") {
      const { isoString, displayString } = parseReminderTimeAndDate(
        `${params.reminderDateStr || ""} ${text}`
      );
      reply = await executeSecondBrainCommand({
        userIdOrPhone: ownerId,
        userName: senderName,
        isDad,
        intent: {
          intent: "REMINDER",
          data: {
            title: params.reminderTitle || text,
            target: "ME",
            dateStr: isoString,
            displayTime: displayString,
            isCritical: Boolean(params.isCritical),
          },
        },
      });
      mutated = true;
      navigateTo = "/reminders";
    } else if (action === "REMINDER_CANCEL") {
      const cancelled = await cancelReminderByTitle(ownerId, params.reminderTitle || undefined);
      reply = cancelled
        ? `Cancelled reminder: "${cancelled.title}".`
        : "No matching active reminder found to cancel.";
      mutated = Boolean(cancelled);
    } else if (action === "REMEMBER") {
      reply = await executeSecondBrainCommand({
        userIdOrPhone: ownerId,
        userName: senderName,
        isDad,
        intent: { intent: "REMEMBER", data: { fact: params.fact || text } },
      });
      mutated = true;
      navigateTo = "/memory";
    } else if (action === "RECALL") {
      reply = await executeSecondBrainCommand({
        userIdOrPhone: ownerId,
        userName: senderName,
        isDad,
        intent: { intent: "RECALL", data: { query: params.recallQuery || text } },
      });
      navigateTo = "/memory";
    } else if (action === "LIST_ADD") {
      reply = await executeSecondBrainCommand({
        userIdOrPhone: ownerId,
        userName: senderName,
        isDad,
        intent: { intent: "LIST_ADD", data: { item: params.listItem || text } },
      });
      mutated = true;
      navigateTo = "/lists";
    } else if (action === "LIST_VIEW") {
      reply = await executeSecondBrainCommand({
        userIdOrPhone: ownerId,
        userName: senderName,
        isDad,
        intent: { intent: "LIST_VIEW" },
      });
      navigateTo = "/lists";
    } else if (action === "LIST_CHECK") {
      reply = await executeSecondBrainCommand({
        userIdOrPhone: ownerId,
        userName: senderName,
        isDad,
        intent: { intent: "LIST_CHECK", data: { item: params.listItem || text } },
      });
      mutated = true;
    } else if (action === "LIST_CLEAR") {
      reply = await executeSecondBrainCommand({
        userIdOrPhone: ownerId,
        userName: senderName,
        isDad,
        intent: { intent: "LIST_CLEAR" },
      });
      mutated = true;
    } else if (action === "TASK_ADD") {
      reply = await executeSecondBrainCommand({
        userIdOrPhone: ownerId,
        userName: senderName,
        isDad,
        intent: { intent: "TASK_ADD", data: { title: params.taskTitle || text } },
      });
      mutated = true;
      navigateTo = "/tasks";
    } else if (action === "TASK_DELETE") {
      const deleted = await deleteUserTaskByTitle(ownerId, params.taskTitle || undefined);
      reply = deleted ? `Deleted task: "${deleted.title}".` : "No matching task found.";
      mutated = Boolean(deleted);
    } else if (action === "BRIEFING_TODAY") {
      reply = await executeSecondBrainCommand({
        userIdOrPhone: ownerId,
        userName: senderName,
        isDad,
        intent: { intent: "TASK_VIEW_TODAY" },
      });
    } else if (action === "BRIEFING_WEEK") {
      reply = await executeSecondBrainCommand({
        userIdOrPhone: ownerId,
        userName: senderName,
        isDad,
        intent: { intent: "BRIEFING_WEEK" },
      });
    } else if (action === "BRAIN_DUMP" && aiResult?.items?.length) {
      reply = await processBrainDump({
        userIdOrPhone: ownerId,
        userName: senderName,
        items: aiResult.items,
      });
      mutated = true;
    } else if (action === "TIMETABLE_GENERATE") {
      const isAmma = isMom || /amma|අම්මා|interval|redi|washing/i.test(text);
      const tt = isAmma ? getAmmiDefaultTimetable(ownerId) : getChithilaDefaultTimetable(ownerId);
      await saveUserTimetable(tt).catch(() => {});
      reply = params.replyText || formatTimetableForWhatsApp(tt);
      mutated = true;
      navigateTo = "/timetable";
    } else if (action === "CONVERSATIONAL_REPLY" && params.replyText) {
      reply = params.replyText;
    } else {
      // Deterministic fallbacks for transport queries & explicit Second Brain commands
      const transport = await processGeneralTransportQuery(text);
      if (transport) {
        reply = transport;
      } else {
        const sb = parseSecondBrainIntent(text);
        if (sb.intent !== "UNKNOWN") {
          reply = await executeSecondBrainCommand({
            userIdOrPhone: ownerId,
            userName: senderName,
            isDad,
            intent: sb,
          });
          mutated = true;
        } else {
          reply = generateFriendlyAssistantResponse(text, senderName);
        }
      }
    }

    return NextResponse.json({
      ok: true,
      action,
      reply: reply || "Done!",
      mutated,
      navigateTo,
    });
  } catch (err) {
    console.error("POST /api/brain/chat error:", err);
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to process command" },
      { status: 500 }
    );
  }
}
