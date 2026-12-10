"use client";

import React, { useState, useEffect } from "react";
import {
  Brain,
  Calendar,
  CheckCircle2,
  Clock,
  Plus,
  Search,
  Sparkles,
  AlertTriangle,
  ListTodo,
  CheckSquare,
  Square,
  ArrowRight,
  ShieldAlert,
  Send,
  RefreshCw,
  Bell,
  Trash2,
  Tag,
  Zap,
} from "lucide-react";
import type {
  KanbanColumnStatus,
  MemoryRecord,
  ReminderRecord,
  ReminderStatus,
  TaskPriority,
  UserListRecord,
  UserTaskRecord,
} from "@/lib/types";

export function SecondBrainPanel() {
  const [activeTab, setActiveTab] = useState<"KANBAN" | "REMINDERS" | "MEMORIES" | "LISTS" | "AUTOPILOT">("KANBAN");
  const [loading, setLoading] = useState(true);
  const [reminders, setReminders] = useState<ReminderRecord[]>([]);
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [lists, setLists] = useState<UserListRecord[]>([]);
  const [tasks, setTasks] = useState<UserTaskRecord[]>([]);

  // Form states
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskCol, setNewTaskCol] = useState<KanbanColumnStatus>("TODAY");
  const [newTaskPriority, setNewTaskPriority] = useState<TaskPriority>("HIGH");

  const [newReminderTitle, setNewReminderTitle] = useState("");
  const [newReminderDate, setNewReminderDate] = useState("");
  const [newReminderCritical, setNewReminderCritical] = useState(false);
  const [newReminderTarget, setNewReminderTarget] = useState("");

  const [newMemoryText, setNewMemoryText] = useState("");
  const [newMemoryCategory, setNewMemoryCategory] = useState("General");
  const [memorySearch, setMemorySearch] = useState("");

  const [selectedListId, setSelectedListId] = useState<string>("");
  const [newListItemText, setNewListItemText] = useState("");

  const [actionLoading, setActionLoading] = useState(false);

  const fetchBrainData = async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/brain");
      if (!res.ok) throw new Error("Failed to fetch brain data");
      const data = await res.json();
      setReminders(data.reminders || []);
      setMemories(data.memories || []);
      setLists(data.lists || []);
      setTasks(data.tasks || []);
      if (data.lists?.length && !selectedListId) {
        setSelectedListId(data.lists[0].id);
      }
    } catch (err) {
      console.error("Error loading brain data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchBrainData();
  }, []);

  // --- KANBAN ACTIONS ---
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    try {
      setActionLoading(true);
      const res = await fetch("/api/brain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_TASK",
          title: newTaskTitle.trim(),
          columnStatus: newTaskCol,
          priority: newTaskPriority,
        }),
      });
      if (res.ok) {
        setNewTaskTitle("");
        await fetchBrainData();
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleMoveTask = async (taskId: string, targetCol: KanbanColumnStatus) => {
    try {
      await fetch("/api/brain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_TASK_COLUMN",
          taskId,
          columnStatus: targetCol,
        }),
      });
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? { ...t, column_status: targetCol } : t))
      );
    } catch (err) {
      console.error(err);
    }
  };

  // --- REMINDER ACTIONS ---
  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReminderTitle.trim() || !newReminderDate) return;
    try {
      setActionLoading(true);
      const res = await fetch("/api/brain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_REMINDER",
          title: newReminderTitle.trim(),
          remindAt: newReminderDate,
          isCritical: newReminderCritical,
          targetPhone: newReminderTarget.trim() || undefined,
        }),
      });
      if (res.ok) {
        setNewReminderTitle("");
        setNewReminderDate("");
        setNewReminderCritical(false);
        setNewReminderTarget("");
        await fetchBrainData();
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdateReminder = async (id: string, status: ReminderStatus) => {
    try {
      await fetch("/api/brain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "UPDATE_REMINDER",
          id,
          status,
        }),
      });
      setReminders((prev) =>
        prev.map((r) => (r.id === id ? { ...r, status } : r))
      );
    } catch (err) {
      console.error(err);
    }
  };

  // --- MEMORY ACTIONS ---
  const handleCreateMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMemoryText.trim()) return;
    try {
      setActionLoading(true);
      const res = await fetch("/api/brain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CREATE_MEMORY",
          text: newMemoryText.trim(),
          category: newMemoryCategory,
        }),
      });
      if (res.ok) {
        setNewMemoryText("");
        await fetchBrainData();
      }
    } finally {
      setActionLoading(false);
    }
  };

  // --- LIST ACTIONS ---
  const handleAddListItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListItemText.trim()) return;
    try {
      setActionLoading(true);
      const res = await fetch("/api/brain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "ADD_LIST_ITEM",
          listId: selectedListId,
          itemText: newListItemText.trim(),
        }),
      });
      if (res.ok) {
        setNewListItemText("");
        await fetchBrainData();
      }
    } finally {
      setActionLoading(false);
    }
  };

  const handleToggleListItem = async (listId: string, itemId: string, current: boolean) => {
    try {
      await fetch("/api/brain", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "TOGGLE_LIST_ITEM",
          listId,
          itemId,
          isChecked: !current,
        }),
      });
      setLists((prev) =>
        prev.map((l) => {
          if (l.id !== listId) return l;
          return {
            ...l,
            items: (l.items || []).map((i) =>
              i.id === itemId ? { ...i, is_checked: !current } : i
            ),
          };
        })
      );
    } catch (err) {
      console.error(err);
    }
  };

  const filteredMemories = memories.filter((m) => {
    if (!memorySearch) return true;
    const q = memorySearch.toLowerCase();
    return (
      m.content_text.toLowerCase().includes(q) ||
      (m.summary && m.summary.toLowerCase().includes(q))
    );
  });

  const selectedList = lists.find((l) => l.id === selectedListId) || lists[0];

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-purple-950/60 via-slate-900 to-indigo-950/60 border border-purple-500/30 rounded-2xl p-6 shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 w-96 bg-[radial-gradient(circle_at_center,rgba(168,85,247,0.15),transparent_70%)] pointer-events-none" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 relative z-10">
          <div>
            <div className="flex items-center gap-2 text-purple-400 font-bold text-xs uppercase tracking-wider mb-1">
              <Brain className="w-4 h-4" />
              <span>Memorae AI Second Brain &amp; Assistant</span>
              <span className="px-2 py-0.5 rounded-full bg-purple-500/20 text-purple-300 text-[10px]">
                Active 24/7
              </span>
            </div>
            <h1 className="text-2xl font-black text-white tracking-tight">
              Personal &amp; Operational Second Brain
            </h1>
            <p className="text-slate-400 text-xs mt-1 max-w-2xl">
              Captures voice notes, facts, dynamic lists, reminders, and Kanban tasks directly from WhatsApp and syncs with your operational portal.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={fetchBrainData}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 border border-slate-700/60 transition shadow-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Sync Now
            </button>
          </div>
        </div>

        {/* Quick Stats Grid */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-6">
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3">
            <div className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
              Today Focus Tasks
            </div>
            <div className="text-xl font-bold text-white mt-1">
              {tasks.filter((t) => t.column_status === "TODAY").length}
            </div>
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3">
            <div className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              Pending Reminders
            </div>
            <div className="text-xl font-bold text-white mt-1">
              {reminders.filter((r) => r.status === "PENDING").length}
              {reminders.some((r) => r.is_critical && r.status === "PENDING") && (
                <span className="ml-2 text-xs font-semibold px-2 py-0.5 rounded-full bg-red-500/20 text-red-400">
                  🚨 Critical Active
                </span>
              )}
            </div>
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3">
            <div className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-purple-400" />
              Memories &amp; Facts
            </div>
            <div className="text-xl font-bold text-white mt-1">
              {memories.length}
            </div>
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3">
            <div className="text-[11px] font-medium text-slate-400 flex items-center gap-1.5">
              <ListTodo className="w-3.5 h-3.5 text-blue-400" />
              Checklist Items
            </div>
            <div className="text-xl font-bold text-white mt-1">
              {lists.reduce((acc, l) => acc + (l.items?.length || 0), 0)}
            </div>
          </div>
        </div>
      </div>

      {/* Tabs Switcher */}
      <div className="flex border-b border-slate-800 gap-1 overflow-x-auto pb-1">
        <button
          onClick={() => setActiveTab("KANBAN")}
          className={`px-4 py-2.5 text-xs font-bold rounded-lg flex items-center gap-2 transition ${
            activeTab === "KANBAN"
              ? "bg-purple-600 text-white shadow"
              : "text-slate-400 hover:text-white hover:bg-slate-800/60"
          }`}
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          Action Board (Kanban)
        </button>

        <button
          onClick={() => setActiveTab("REMINDERS")}
          className={`px-4 py-2.5 text-xs font-bold rounded-lg flex items-center gap-2 transition ${
            activeTab === "REMINDERS"
              ? "bg-purple-600 text-white shadow"
              : "text-slate-400 hover:text-white hover:bg-slate-800/60"
          }`}
        >
          <Clock className="w-3.5 h-3.5" />
          Smart Reminders
        </button>

        <button
          onClick={() => setActiveTab("MEMORIES")}
          className={`px-4 py-2.5 text-xs font-bold rounded-lg flex items-center gap-2 transition ${
            activeTab === "MEMORIES"
              ? "bg-purple-600 text-white shadow"
              : "text-slate-400 hover:text-white hover:bg-slate-800/60"
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          The Park (Memories)
        </button>

        <button
          onClick={() => setActiveTab("LISTS")}
          className={`px-4 py-2.5 text-xs font-bold rounded-lg flex items-center gap-2 transition ${
            activeTab === "LISTS"
              ? "bg-purple-600 text-white shadow"
              : "text-slate-400 hover:text-white hover:bg-slate-800/60"
          }`}
        >
          <ListTodo className="w-3.5 h-3.5" />
          Checklists &amp; Notes
        </button>

        <button
          onClick={() => setActiveTab("AUTOPILOT")}
          className={`px-4 py-2.5 text-xs font-bold rounded-lg flex items-center gap-2 transition ${
            activeTab === "AUTOPILOT"
              ? "bg-purple-600 text-white shadow"
              : "text-slate-400 hover:text-white hover:bg-slate-800/60"
          }`}
        >
          <Zap className="w-3.5 h-3.5 text-amber-400" />
          Autopilot &amp; Watchdogs
        </button>
      </div>

      {/* TAB 1: KANBAN ACTION BOARD */}
      {activeTab === "KANBAN" && (
        <div className="space-y-6">
          {/* Quick Add Bar */}
          <form onSubmit={handleCreateTask} className="flex flex-wrap items-center gap-2 bg-slate-900 border border-slate-800 p-3 rounded-xl">
            <input
              type="text"
              placeholder="Add a new action task (e.g. Inspect WP RRY-8993 brakes)..."
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              className="flex-1 min-w-[280px] bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
            />

            <select
              value={newTaskCol}
              onChange={(e) => setNewTaskCol(e.target.value as KanbanColumnStatus)}
              className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-purple-500"
            >
              <option value="QUEUE">Queue (Later)</option>
              <option value="THIS_WEEK">This Week</option>
              <option value="TODAY">Today (Focus)</option>
              <option value="DONE">Done</option>
            </select>

            <select
              value={newTaskPriority}
              onChange={(e) => setNewTaskPriority(e.target.value as TaskPriority)}
              className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-purple-500"
            >
              <option value="HIGH">High Priority</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>

            <button
              type="submit"
              disabled={actionLoading}
              className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 shadow"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Task
            </button>
          </form>

          {/* Kanban Columns */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {(
              [
                { id: "QUEUE", title: "Queue", color: "border-slate-800 text-slate-400" },
                { id: "THIS_WEEK", title: "This Week", color: "border-blue-500/40 text-blue-400" },
                { id: "TODAY", title: "Today's Focus", color: "border-purple-500/40 text-purple-400" },
                { id: "DONE", title: "Completed", color: "border-emerald-500/40 text-emerald-400" },
              ] as const
            ).map((col) => {
              const colTasks = tasks.filter((t) => t.column_status === col.id);
              return (
                <div key={col.id} className="bg-slate-900/80 border border-slate-800 rounded-xl p-4 flex flex-col min-h-[420px]">
                  <div className={`flex items-center justify-between pb-3 mb-3 border-b border-slate-800 ${col.color}`}>
                    <span className="font-bold text-xs uppercase tracking-wider">{col.title}</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 font-semibold text-slate-300">
                      {colTasks.length}
                    </span>
                  </div>

                  <div className="space-y-2.5 flex-1 overflow-y-auto">
                    {colTasks.length === 0 ? (
                      <div className="text-center py-12 text-slate-600 text-xs italic">
                        No tasks in {col.title.toLowerCase()}
                      </div>
                    ) : (
                      colTasks.map((task) => (
                        <div
                          key={task.id}
                          className="bg-slate-950 border border-slate-800/80 rounded-lg p-3 hover:border-slate-700 transition space-y-2 shadow-sm"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-medium text-slate-200 leading-snug">
                              {task.title}
                            </span>
                            <span
                              className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${
                                task.priority === "HIGH"
                                  ? "bg-red-500/20 text-red-400"
                                  : task.priority === "MEDIUM"
                                  ? "bg-amber-500/20 text-amber-400"
                                  : "bg-slate-800 text-slate-400"
                              }`}
                            >
                              {task.priority}
                            </span>
                          </div>

                          <div className="flex items-center justify-between pt-2 border-t border-slate-900 text-[10px] text-slate-500">
                            <span>{new Date(task.created_at).toLocaleDateString()}</span>
                            <div className="flex items-center gap-1">
                              {col.id !== "TODAY" && col.id !== "DONE" && (
                                <button
                                  onClick={() => handleMoveTask(task.id, "TODAY")}
                                  className="text-purple-400 hover:text-purple-300 px-1.5 py-0.5 rounded bg-purple-950/60 border border-purple-800/40"
                                >
                                  Today
                                </button>
                              )}
                              {col.id !== "DONE" && (
                                <button
                                  onClick={() => handleMoveTask(task.id, "DONE")}
                                  className="text-emerald-400 hover:text-emerald-300 px-1.5 py-0.5 rounded bg-emerald-950/60 border border-emerald-800/40"
                                >
                                  Done
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: SMART REMINDERS */}
      {activeTab === "REMINDERS" && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Create Reminder Form */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2 text-purple-400 font-bold text-xs uppercase tracking-wider">
              <Clock className="w-4 h-4" />
              Schedule Reminder
            </div>

            <form onSubmit={handleCreateReminder} className="space-y-3">
              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Reminder Title / Action
                </label>
                <input
                  type="text"
                  placeholder="e.g. Renew domain seranex.lk or check tyre pressure"
                  value={newReminderTitle}
                  onChange={(e) => setNewReminderTitle(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
                  required
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Remind At (Date &amp; Time)
                </label>
                <input
                  type="datetime-local"
                  value={newReminderDate}
                  onChange={(e) => setNewReminderDate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-purple-500"
                  required
                />
              </div>

              <div>
                <label className="text-[11px] font-semibold text-slate-400 block mb-1">
                  Target Phone (Optional - Remind Others)
                </label>
                <input
                  type="text"
                  placeholder="e.g. 0775220563 or leave empty for yourself"
                  value={newReminderTarget}
                  onChange={(e) => setNewReminderTarget(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
                />
              </div>

              <div className="pt-2">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={newReminderCritical}
                    onChange={(e) => setNewReminderCritical(e.target.checked)}
                    className="w-4 h-4 rounded text-red-600 bg-slate-950 border-slate-800 focus:ring-red-500"
                  />
                  <div>
                    <span className="text-xs font-bold text-red-400 flex items-center gap-1">
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Critical Alert (SMS Escalation)
                    </span>
                    <span className="text-[10px] text-slate-500 block">
                      Sends high-priority SMS if unacknowledged within 30 minutes.
                    </span>
                  </div>
                </label>
              </div>

              <button
                type="submit"
                disabled={actionLoading}
                className="w-full py-2.5 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-lg flex items-center justify-center gap-2 shadow"
              >
                <Plus className="w-3.5 h-3.5" />
                Schedule Reminder
              </button>
            </form>
          </div>

          {/* Reminders List */}
          <div className="md:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                Scheduled &amp; Active Reminders ({reminders.length})
              </span>
            </div>

            <div className="space-y-2.5">
              {reminders.length === 0 ? (
                <div className="text-center py-16 text-slate-500 text-xs italic">
                  No reminders scheduled. Use the form or send _"Remind me [date] to [task]"_ on WhatsApp.
                </div>
              ) : (
                reminders.map((r) => (
                  <div
                    key={r.id}
                    className="bg-slate-950 border border-slate-800/90 rounded-xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        {r.is_critical && (
                          <span className="px-1.5 py-0.5 rounded bg-red-500/20 text-red-400 text-[10px] font-bold flex items-center gap-1">
                            <ShieldAlert className="w-3 h-3" />
                            CRITICAL
                          </span>
                        )}
                        <span className="text-xs font-bold text-white">{r.title}</span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                        <span className="flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-500" />
                          {new Date(r.remind_at).toLocaleString()}
                        </span>
                        {r.target_phone && (
                          <span>Target: {r.target_phone}</span>
                        )}
                        <span
                          className={`font-semibold ${
                            r.status === "ACKNOWLEDGED"
                              ? "text-emerald-400"
                              : r.status === "NOTIFIED"
                              ? "text-amber-400"
                              : "text-blue-400"
                          }`}
                        >
                          Status: {r.status}
                        </span>
                        {r.escalated_to_sms && (
                          <span className="text-red-400 font-semibold">🚨 Escalated to SMS</span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-end md:self-auto">
                      {r.status !== "ACKNOWLEDGED" && (
                        <button
                          onClick={() => handleUpdateReminder(r.id, "ACKNOWLEDGED")}
                          className="px-3 py-1.5 bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-400 text-xs font-semibold rounded-lg border border-emerald-500/30 transition flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Done
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: THE PARK (MEMORIES & FACT BUBBLES) */}
      {activeTab === "MEMORIES" && (
        <div className="space-y-6">
          {/* Top Search & Add Bar */}
          <div className="flex flex-col md:flex-row items-center gap-3 bg-slate-900 border border-slate-800 p-4 rounded-xl">
            <div className="relative flex-1 w-full">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search semantic memory (e.g. Nimal, BIA rate, fuel, Advantis contact)..."
                value={memorySearch}
                onChange={(e) => setMemorySearch(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
              />
            </div>

            <form onSubmit={handleCreateMemory} className="flex items-center gap-2 w-full md:w-auto">
              <input
                type="text"
                placeholder="Save new fact..."
                value={newMemoryText}
                onChange={(e) => setNewMemoryText(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500 min-w-[220px]"
              />

              <select
                value={newMemoryCategory}
                onChange={(e) => setNewMemoryCategory(e.target.value)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-purple-500"
              >
                <option value="General">General</option>
                <option value="Rates">Rates &amp; Prices</option>
                <option value="Fleet">Fleet &amp; Lorries</option>
                <option value="Clients">Clients</option>
              </select>

              <button
                type="submit"
                disabled={actionLoading}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 shadow whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Store Fact
              </button>
            </form>
          </div>

          {/* Memory Bubbles Grid */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {filteredMemories.length === 0 ? (
              <div className="col-span-3 text-center py-20 text-slate-500 text-xs italic bg-slate-900/40 rounded-xl border border-slate-800">
                No memories or facts stored yet. Send _"Remember [fact]"_ on WhatsApp or add one above!
              </div>
            ) : (
              filteredMemories.map((m) => (
                <div
                  key={m.id}
                  className="bg-gradient-to-br from-slate-900 to-slate-950 border border-slate-800/90 hover:border-purple-500/40 rounded-xl p-4 transition shadow-sm flex flex-col justify-between space-y-3"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="px-2 py-0.5 rounded-md bg-purple-950/80 border border-purple-800/40 text-purple-300 text-[10px] font-bold flex items-center gap-1">
                        <Tag className="w-2.5 h-2.5" />
                        {m.summary || "Fact"}
                      </span>
                      <span className="text-[10px] text-slate-500">
                        {new Date(m.created_at).toLocaleDateString()}
                      </span>
                    </div>

                    <p className="text-xs text-slate-200 font-medium leading-relaxed">
                      "{m.content_text}"
                    </p>
                  </div>

                  <div className="pt-2 border-t border-slate-800/60 flex items-center justify-between text-[10px] text-slate-500">
                    <span>Source: {m.source_type}</span>
                    <button
                      onClick={() => navigator.clipboard.writeText(m.content_text)}
                      className="text-purple-400 hover:text-purple-300 transition"
                    >
                      Copy
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: CHECKLISTS */}
      {activeTab === "LISTS" && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Lists navigation */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-2">
            <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block mb-2">
              My Lists ({lists.length})
            </span>
            {lists.map((l) => (
              <button
                key={l.id}
                onClick={() => setSelectedListId(l.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg text-xs font-semibold flex items-center justify-between transition ${
                  selectedList?.id === l.id
                    ? "bg-purple-600 text-white"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <span>{l.title}</span>
                <span className="text-[10px] opacity-75">{l.items?.length || 0} items</span>
              </button>
            ))}
          </div>

          {/* List Items Editor */}
          <div className="md:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-white">
                {selectedList?.title || "Personal Checklist"}
              </span>
            </div>

            <form onSubmit={handleAddListItem} className="flex items-center gap-2">
              <input
                type="text"
                placeholder="Add item to this list (e.g. Diesel receipt, buy grease)..."
                value={newListItemText}
                onChange={(e) => setNewListItemText(e.target.value)}
                className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-purple-500"
              />
              <button
                type="submit"
                disabled={actionLoading}
                className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold rounded-lg flex items-center gap-1.5 shadow"
              >
                <Plus className="w-3.5 h-3.5" />
                Add
              </button>
            </form>

            <div className="space-y-2 pt-2">
              {(!selectedList || !selectedList.items || selectedList.items.length === 0) ? (
                <div className="text-center py-12 text-slate-500 text-xs italic">
                  This list is empty. Add items using the box above or send _"Add [item] to my list"_ on WhatsApp.
                </div>
              ) : (
                selectedList.items.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => handleToggleListItem(selectedList.id, item.id, item.is_checked)}
                    className="flex items-center gap-3 p-2.5 bg-slate-950 border border-slate-800/80 rounded-lg cursor-pointer hover:border-slate-700 transition"
                  >
                    {item.is_checked ? (
                      <CheckSquare className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-500 flex-shrink-0" />
                    )}
                    <span
                      className={`text-xs ${
                        item.is_checked ? "line-through text-slate-500" : "text-slate-200"
                      }`}
                    >
                      {item.item_text}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: AUTOPILOT & WATCHDOGS */}
      {activeTab === "AUTOPILOT" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-amber-400 font-bold text-xs uppercase tracking-wider">
                <Clock className="w-4 h-4" />
                Air Force Pass 6:00 PM Cut-off Watchdog
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Automatically checks scheduled BIA hires at 6:00 PM daily. If tomorrow's pass has not been created, sends a WhatsApp alert to Dad requesting the driver and lorry details before BIA security office closes.
              </p>
              <div className="flex items-center gap-2 text-[11px] text-emerald-400 font-semibold pt-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Running via Dokploy Cron (/api/cron/watchdog)
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-red-400 font-bold text-xs uppercase tracking-wider">
                <ShieldAlert className="w-4 h-4" />
                Critical SMS Fallback Watchdog (30 Min)
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                When a critical reminder or urgent fleet safety alert is dispatched via WhatsApp, the system monitors acknowledgement. If unacknowledged after 30 minutes, it automatically escalates via Sri Lanka SMS Gateway (Dialog / Text.lk).
              </p>
              <div className="flex items-center gap-2 text-[11px] text-emerald-400 font-semibold pt-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                Active with PDPA data sanitization
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-purple-400 font-bold text-xs uppercase tracking-wider">
                <Brain className="w-4 h-4" />
                Morning &amp; Evening Briefing Engine
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Whenever you or Dad send <em>"today"</em> on WhatsApp, the assistant compiles active focus tasks, scheduled passes, and unbilled purchase orders into a concise, formatted action plan.
              </p>
              <div className="flex items-center gap-2 text-[11px] text-purple-400 font-semibold pt-1">
                <span className="w-2 h-2 rounded-full bg-purple-500" />
                Interactive on WhatsApp &amp; Portal
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-blue-400 font-bold text-xs uppercase tracking-wider">
                <Zap className="w-4 h-4" />
                Fleet Expiry &amp; Revenue Licence Watchdog
              </div>
              <p className="text-xs text-slate-300 leading-relaxed">
                Monitors vehicle revenue licences, fitness certificates, and driver driving licences. Alerts administrative staff 3 days before any document expires to avoid operational grounding.
              </p>
              <div className="flex items-center gap-2 text-[11px] text-blue-400 font-semibold pt-1">
                <span className="w-2 h-2 rounded-full bg-blue-500" />
                Protected under Portal Role-Based Access
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
