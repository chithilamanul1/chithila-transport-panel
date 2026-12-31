import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  addListItem,
  createMemory,
  createReminder,
  createUserTask,
  getUserOrCreateList,
  getUserOrCreateTaskBoard,
  listAllLists,
  listAllMemories,
  listUserReminders,
  listUserTasks,
  listPORequests,
  listAirforcePasses,
  listTripHires,
  toggleListItem,
  updateReminderStatus,
  updateTaskColumn,
  deleteReminder,
  deleteUserTask,
  deleteMemory,
  deleteListItem,
  listFamilyExpenses,
  getFamilyExpenseMonthlySummary,
  createFamilyExpense,
  deleteFamilyExpense,
  clearAllFamilyExpenses,
  listUserTimetables,
  saveUserTimetable,
  deleteUserTimetable,
  formatTimetableForWhatsApp,
} from "@/lib/db";
import { getEvolutionConfig, sendEvolutionWhatsApp } from "@/lib/evolution";
import { getLearningStats } from "@/lib/learningEngine";
import { canonicalSriLankaNumber } from "@/lib/notify";

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
  }

  try {
    const ownerId = user.id;
    const rawPhone = (user.phone || "").replace(/\D/g, "");
    const canonPhone = rawPhone ? canonicalSriLankaNumber(rawPhone) || rawPhone : "";
    const ownerKeys = [...new Set([ownerId, canonPhone, rawPhone].filter(Boolean))];

    const [
      reminderSets,
      memories,
      listSets,
      taskSets,
      taskBoard,
      familyExpenses,
      expenseSummary,
      timetableSets,
      pos,
      passes,
      hires,
      evoConfig,
    ] = await Promise.all([
      Promise.all(ownerKeys.map((k) => listUserReminders(k).catch(() => []))),
      listAllMemories().catch(() => []),
      Promise.all(ownerKeys.map((k) => listAllLists(k).catch(() => []))),
      Promise.all(ownerKeys.map((k) => listUserTasks(k).catch(() => []))),
      getUserOrCreateTaskBoard(ownerId),
      listFamilyExpenses({ limit: 200 }).catch(() => []),
      getFamilyExpenseMonthlySummary(),
      Promise.all([...ownerKeys, "admin"].map((k) => listUserTimetables(k).catch(() => []))),
      listPORequests({ includeDeleted: false }).catch(() => []),
      listAirforcePasses(200).catch(() => []),
      listTripHires("ALL", { includeDeleted: false }).catch(() => []),
      getEvolutionConfig().catch(() => null),
    ]);

    const reminders = dedupeById(reminderSets.flat()).sort(
      (a, b) => new Date(a.remind_at).getTime() - new Date(b.remind_at).getTime()
    );
    const lists = dedupeById(listSets.flat());
    const tasks = dedupeById(taskSets.flat());
    const timetables = dedupeById(timetableSets.flat());

    // Real fleet & invoice summary
    const openPOs = pos.filter((p) => p.status !== "SUBMITTED").length;
    const submittedPOs = pos.filter((p) => p.status === "SUBMITTED").length;
    const totalInvoiced = pos.reduce((s, p) => s + (Number(p.invoice_amount) || 0), 0);
    const paidAmount = pos
      .filter((p) => p.payment_status === "PAID")
      .reduce((s, p) => s + (Number(p.invoice_amount) || 0), 0);
    const unpaidAmount = pos
      .filter((p) => p.payment_status === "INVOICED")
      .reduce((s, p) => s + (Number(p.invoice_amount) || 0), 0);
    const activeHire = hires[0] || null;

    const learning = getLearningStats();

    return NextResponse.json({
      success: true,
      user: {
        id: user.id,
        full_name: user.full_name,
        username: user.username,
        phone: user.phone,
        role: user.role,
      },
      reminders,
      memories,
      lists,
      tasks,
      taskBoard,
      familyExpenses,
      expenseSummary,
      timetables,
      fleetSummary: {
        totalPOs: pos.length,
        openPOs,
        submittedPOs,
        totalPasses: passes.length,
        totalHires: hires.length,
        totalInvoiced,
        paidAmount,
        unpaidAmount,
        activeVehicle: activeHire?.vehicle_no || "WP PP-8993",
        activeHireStatus: activeHire
          ? `${activeHire.transport_from || "BIA"} → ${activeHire.transport_to || "Destination"}`
          : "Standby / Ready",
      },
      learningStats: {
        totalLearnedExamples: learning.totalLearnedExamples,
        ...learning.stats,
      },
      systemStatus: {
        openRouterConfigured: Boolean(process.env.OPENROUTER_API_KEY?.trim()),
        evolutionConfigured: Boolean(evoConfig?.enabled && evoConfig?.apiUrl && evoConfig?.apiKey),
        brainModel: process.env.OPENROUTER_BRAIN_MODEL?.trim() || "google/gemini-3.1-flash-lite",
        transcribeModel: process.env.OPENROUTER_TRANSCRIBE_MODEL?.trim() || "google/gemini-3.5-flash",
        audioModel:
          process.env.OPENROUTER_AUDIO_MODEL && !process.env.OPENROUTER_AUDIO_MODEL.includes("gemini-3.8-flash")
            ? process.env.OPENROUTER_AUDIO_MODEL.trim()
            : "openai/gpt-audio-mini",
      },
    });
  } catch (err) {
    console.error("GET /api/brain error:", err);
    return NextResponse.json({ error: "Failed to load Second Brain data" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
  }

  try {
    const body = await req.json();
    const { action } = body || {};
    const ownerId = user.id;

    if (action === "CREATE_REMINDER") {
      const { title, remindAt, isCritical, targetPhone } = body;
      if (!title || !remindAt) {
        return NextResponse.json({ error: "Title and remindAt are required" }, { status: 400 });
      }

      const reminder = await createReminder({
        creator_id: ownerId,
        creator_name: user.full_name || "Admin",
        target_user_id: targetPhone ? null : ownerId,
        target_phone: targetPhone || user.phone || null,
        title: title.trim(),
        remind_at: new Date(remindAt).toISOString(),
        is_critical: Boolean(isCritical),
        status: "PENDING",
        escalated_to_sms: false,
      });

      return NextResponse.json({ success: true, reminder });
    }

    if (action === "UPDATE_REMINDER") {
      const { id, status, snoozedUntil } = body;
      if (!id || !status) {
        return NextResponse.json({ error: "ID and status are required" }, { status: 400 });
      }
      await updateReminderStatus(id, status, {
        snoozed_until: snoozedUntil || null,
        acknowledged_at: status === "ACKNOWLEDGED" ? new Date().toISOString() : undefined,
      });
      return NextResponse.json({ success: true });
    }

    if (action === "CREATE_MEMORY") {
      const { text, category } = body;
      if (!text?.trim()) {
        return NextResponse.json({ error: "Memory text is required" }, { status: 400 });
      }
      const memory = await createMemory({
        owner_id: ownerId,
        source_type: "TEXT",
        content_text: text.trim(),
        summary: category ? `[${category}]` : undefined,
        is_archived: false,
      });
      return NextResponse.json({ success: true, memory });
    }

    if (action === "ADD_LIST_ITEM") {
      const { listId, itemText, listTitle } = body;
      if (!itemText?.trim()) {
        return NextResponse.json({ error: "Item text is required" }, { status: 400 });
      }
      let targetListId = listId;
      if (!targetListId) {
        const list = await getUserOrCreateList(ownerId, listTitle || "Personal Checklist");
        targetListId = list.id;
      }
      const item = await addListItem(targetListId, itemText.trim());
      return NextResponse.json({ success: true, item });
    }

    if (action === "TOGGLE_LIST_ITEM") {
      const { listId, itemId, isChecked } = body;
      if (!listId || !itemId) {
        return NextResponse.json({ error: "listId and itemId are required" }, { status: 400 });
      }
      await toggleListItem(listId, itemId, Boolean(isChecked));
      return NextResponse.json({ success: true });
    }

    if (action === "CREATE_TASK") {
      const { title, columnStatus, priority, dueDate } = body;
      if (!title?.trim()) {
        return NextResponse.json({ error: "Task title is required" }, { status: 400 });
      }
      const board = await getUserOrCreateTaskBoard(ownerId);
      const task = await createUserTask({
        boardId: board.id,
        ownerId,
        title: title.trim(),
        columnStatus: columnStatus || "QUEUE",
        priority: priority || "MEDIUM",
        dueDate: dueDate || null,
      });
      return NextResponse.json({ success: true, task });
    }

    if (action === "UPDATE_TASK_COLUMN") {
      const { taskId, columnStatus } = body;
      if (!taskId || !columnStatus) {
        return NextResponse.json({ error: "taskId and columnStatus are required" }, { status: 400 });
      }
      await updateTaskColumn(taskId, columnStatus);
      return NextResponse.json({ success: true });
    }

    if (action === "DELETE_TASK") {
      const { taskId } = body;
      if (!taskId) return NextResponse.json({ error: "taskId is required" }, { status: 400 });
      const deleted = await deleteUserTask(taskId);
      return NextResponse.json({ success: true, deleted });
    }

    if (action === "DELETE_REMINDER") {
      const { reminderId } = body;
      if (!reminderId) return NextResponse.json({ error: "reminderId is required" }, { status: 400 });
      const deleted = await deleteReminder(reminderId);
      return NextResponse.json({ success: true, deleted });
    }

    if (action === "DELETE_MEMORY") {
      const { memoryId } = body;
      if (!memoryId) return NextResponse.json({ error: "memoryId is required" }, { status: 400 });
      const success = await deleteMemory(memoryId);
      return NextResponse.json({ success });
    }

    if (action === "DELETE_LIST_ITEM") {
      const { listId, itemId } = body;
      if (!listId || !itemId) return NextResponse.json({ error: "listId and itemId are required" }, { status: 400 });
      const success = await deleteListItem(listId, itemId);
      return NextResponse.json({ success });
    }

    if (action === "CREATE_EXPENSE") {
      const { member, amount, category, description } = body;
      if (!amount || isNaN(Number(amount))) {
        return NextResponse.json({ error: "Valid amount is required" }, { status: 400 });
      }
      const record = await createFamilyExpense({
        ownerId,
        member: member || "ME",
        amount: Math.abs(Number(amount)),
        category: category || "General",
        description: description || "Expense",
      });
      return NextResponse.json({ success: true, expense: record });
    }

    if (action === "DELETE_EXPENSE") {
      const { expenseId } = body;
      if (!expenseId) return NextResponse.json({ error: "expenseId is required" }, { status: 400 });
      const deleted = await deleteFamilyExpense(expenseId);
      return NextResponse.json({ success: true, deleted });
    }

    if (action === "CLEAR_ALL_EXPENSES") {
      const { member } = body;
      const result = await clearAllFamilyExpenses({
        member: member || "ALL",
      });
      return NextResponse.json({ success: true, ...result });
    }

    if (action === "SAVE_TIMETABLE") {
      const { timetable } = body;
      if (!timetable || !timetable.person_name) {
        return NextResponse.json({ error: "timetable with person_name is required" }, { status: 400 });
      }
      const saved = await saveUserTimetable({
        ...timetable,
        owner_id: ownerId,
      });
      return NextResponse.json({ success: true, timetable: saved });
    }

    if (action === "DELETE_TIMETABLE") {
      const { timetableId } = body;
      if (!timetableId) return NextResponse.json({ error: "timetableId is required" }, { status: 400 });
      const deleted = await deleteUserTimetable(timetableId);
      return NextResponse.json({ success: true, deleted });
    }

    if (action === "SEND_TIMETABLE_WHATSAPP") {
      const { timetableId, targetPhone, plan, personName } = body;
      let formattedMessage = "";

      if (Array.isArray(plan) && plan.length > 0) {
        formattedMessage = `*🌸 ${personName || "අම්මාගේ"} දෛනික කාලසටහන (Daily Routine)*\n_සඳුදා සිට සිකුරාදා දක්වා_\n\n` +
          plan.map((b: { start?: string; end?: string; text?: string; emoji?: string }) => `⏰ *${b.start} - ${b.end}*: ${b.emoji || "🔹"} ${b.text}`).join("\n") +
          `\n\n_— ආදරණීය සේරා (Sera) ☁️💜_`;

        // Automatically persist or update the timetable in DB
        await saveUserTimetable({
          owner_id: ownerId,
          person_name: personName || "අම්මා",
          phone: targetPhone || "0774139621",
          title: "Daily Routine",
          days_range: "MON_TO_FRI",
          slots: plan.map((b: { id?: string; start?: string; end?: string; text?: string; emoji?: string }, idx: number) => ({
            id: b.id || `slot-${idx}`,
            startTime: b.start || "04:00",
            endTime: b.end || "05:00",
            timeLabel: `${b.start || "04:00"} – ${b.end || "05:00"}`,
            activity: b.text || "Daily activity",
            category: "REST" as const,
            days: ["MON", "TUE", "WED", "THU", "FRI"] as ("MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN")[],
          })),
          is_active: true,
        }).catch((e) => console.warn("Failed saving timetable during send:", e));
      } else {
        const allTimetables = await listUserTimetables(ownerId);
        const target = allTimetables.find((t) => t.id === timetableId) || allTimetables[0];
        if (!target) {
          return NextResponse.json({ error: "Timetable not found" }, { status: 404 });
        }
        formattedMessage = formatTimetableForWhatsApp(target);
      }

      const rawPhone = (targetPhone || "0774139621").replace(/\D/g, "");
      const phoneToUse = rawPhone.startsWith("0") ? "94" + rawPhone.slice(1) : (rawPhone.startsWith("94") ? rawPhone : "94" + rawPhone);

      const sent = await sendEvolutionWhatsApp({
        to: phoneToUse,
        message: formattedMessage,
      });

      return NextResponse.json({ success: true, sent, phone: phoneToUse });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    console.error("POST /api/brain error:", err);
    return NextResponse.json({ error: "Failed to process brain request" }, { status: 500 });
  }
}
