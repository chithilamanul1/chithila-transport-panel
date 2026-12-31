import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createFamilyExpense,
  deleteLatestFamilyExpense,
  clearAllFamilyExpenses,
  listFamilyExpenses,
  createMemory,
  searchMemories,
  deleteMemory,
} from "../lib/db";
import { generateFriendlyAssistantResponse } from "../lib/whatsappAssistant";

test("Expense Reset & Accidental Expense Removal (Sinhala, Singlish, English)", async () => {
  // Clean slate first
  await clearAllFamilyExpenses();

  // Add test expenses
  await createFamilyExpense({
    ownerId: "94711770186",
    member: "MOM",
    amount: 4500,
    category: "Medical & Health",
    description: "අම්මට බෙහෙත් ගත්තා",
  });
  await createFamilyExpense({
    ownerId: "94711770186",
    member: "HOME",
    amount: 12500,
    category: "Utilities & Bills",
    description: "Current bill",
  });
  await createFamilyExpense({
    ownerId: "94711770186",
    member: "ME",
    amount: 950,
    category: "Food & Dining",
    description: "Lunch kade",
  });

  const before = await listFamilyExpenses();
  assert.ok(before.length >= 3, "Should have 3 test expenses logged");

  // 1. Delete accidentally added expense by amount
  const deletedByAmt = await deleteLatestFamilyExpense({
    ownerId: "94711770186",
    amount: 950,
  });
  assert.ok(deletedByAmt, "Should find and delete 950 expense");
  assert.equal(deletedByAmt?.amount, 950);

  // 2. Delete specific expense using Sinhala keyword
  const deletedSinhala = await deleteLatestFamilyExpense({
    ownerId: "94711770186",
    descriptionQuery: "වැරදිලා දැම්ම බෙහෙත් වියදම අයින් කරන්න",
  });
  assert.ok(deletedSinhala, "Should find and delete Sinhala medicine expense");
  assert.equal(deletedSinhala?.amount, 4500);

  // 3. Clear all remaining expenses for production reset
  const cleared = await clearAllFamilyExpenses();
  assert.ok(cleared.deletedCount >= 1, "Should clear remaining test expenses");

  const after = await listFamilyExpenses();
  assert.equal(after.length, 0, "Expense list must be completely empty after clearAllFamilyExpenses");
});

test("Sinhala Unicode Memory Search preserves Sinhala letters and vowel signs", async () => {
  const mem = await createMemory({
    owner_id: "test_sinhala_user",
    source_type: "TEXT",
    content_text: "අම්මාගේ දුරකථන අංකය 0774139621",
    is_archived: false,
  });

  try {
    const matches = await searchMemories("test_sinhala_user", "අම්මාගේ දුරකථන අංකය කියන්න");
    assert.ok(matches.length >= 1, "Sinhala Unicode query must match stored Sinhala memory");
    assert.ok(
      matches.some((m) => m.id === mem.id),
      "Exact Sinhala memory should be returned"
    );
  } finally {
    await deleteMemory(mem.id);
  }
});

test("Mom fallback never randomly dumps timetable when not requested", () => {
  const reply = generateFriendlyAssistantResponse("හරි", "Mom");
  assert.ok(
    !reply.includes("04:00"),
    "Casual message from Mom must NOT dump the entire default timetable"
  );
  assert.ok(
    !reply.toLowerCase().includes("machan"),
    "Reply to Mom must never contain slang like machan"
  );
});
