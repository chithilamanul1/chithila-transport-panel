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
  toggleListItem,
  updateReminderStatus,
  updateTaskColumn,
} from "@/lib/db";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized. Please log in." }, { status: 401 });
  }

  try {
    const ownerId = user.id;
    const phone = user.phone || "";

    const [reminders, memories, lists, tasks, taskBoard] = await Promise.all([
      listUserReminders(ownerId).then((res) => {
        if (!res.length && phone) return listUserReminders(phone);
        return res;
      }),
      listAllMemories(),
      listAllLists(ownerId),
      listUserTasks(ownerId),
      getUserOrCreateTaskBoard(ownerId),
    ]);

    return NextResponse.json({
      success: true,
      reminders,
      memories,
      lists,
      tasks,
      taskBoard,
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

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (err) {
    console.error("POST /api/brain error:", err);
    return NextResponse.json({ error: "Failed to process brain request" }, { status: 500 });
  }
}
