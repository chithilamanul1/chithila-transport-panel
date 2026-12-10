import { handleInboundWhatsAppMessage } from "../src/lib/whatsappAssistant";
import { getActivePendingAction, getPORequestByNumber, updatePendingActionStatus } from "../src/lib/db";
import { runReminderWatchdog } from "../src/lib/secondBrain";

async function main() {
  console.log("==========================================================");
  console.log("🚀 STARTING FULL ASSISTANT & SECOND BRAIN SIMULATION TEST");
  console.log("==========================================================\n");

  const DAD_PHONE = "94775220563"; // Dad's allowlisted phone number
  let msgSeq = 1;

  // Clear any leftover pending actions for test isolation
  const existingPending = await getActivePendingAction(DAD_PHONE);
  if (existingPending) {
    await updatePendingActionStatus(existingPending.id, "CANCELLED");
  }

  async function sendMsg(text: string) {
    console.log(`\n💬 [INBOUND] Dad: "${text}"`);
    const res = await handleInboundWhatsAppMessage({
      messageId: `sim-msg-${Date.now()}-${msgSeq++}`,
      remoteJid: `${DAD_PHONE}@s.whatsapp.net`,
      senderPhone: DAD_PHONE,
      fromMe: false,
      body: text,
    });
    console.log(`🤖 [BOT REPLY]:\n${res.replyText}\n`);
    return res;
  }

  const testPoNum = `TEST${Math.floor(1000 + Math.random() * 9000)}`;

  // 1. ADD PO FLOW
  console.log("--- TEST 1: ADD PO FLOW ---");
  const poAddRes = await sendMsg(`Add PO ${testPoNum} for Advantis`);
  if (!poAddRes.replyText?.includes("Confirm & Save PO")) {
    throw new Error("Add PO failed to trigger confirmation prompt!");
  }

  const poConfirmRes = await sendMsg("1");
  if (!poConfirmRes.replyText?.includes("Purchase Order Saved")) {
    throw new Error("Confirmation failed to save PO!");
  }

  const savedPo = await getPORequestByNumber(testPoNum);
  if (!savedPo) {
    throw new Error(`Saved PO ${testPoNum} not found in database!`);
  }
  console.log("✅ Verified: PO successfully saved in database:", savedPo.po_number, savedPo.vendor);

  // 2. CREATE INVOICE FLOW
  console.log("\n--- TEST 2: CREATE INVOICE FLOW ---");
  const invReqRes = await sendMsg(`Invoice PO ${testPoNum}`);
  if (!invReqRes.replyText?.includes("Confirm & Generate Invoice PDF")) {
    throw new Error("Invoice request failed to trigger confirmation prompt!");
  }

  const invConfirmRes = await sendMsg("1");
  if (!invConfirmRes.replyText?.includes("Invoice Generated & Saved")) {
    throw new Error("Invoice confirmation failed to generate invoice!");
  }
  console.log(`✅ Verified: Invoice generated and saved for PO ${testPoNum}`);

  // 3. SECOND BRAIN: REMINDERS
  console.log("\n--- TEST 3: SECOND BRAIN REMINDER ---");
  const remRes = await sendMsg("Remind me tomorrow to renew domain seranex.lk");
  if (!remRes.replyText?.includes("Reminder Scheduled")) {
    throw new Error("Reminder intent failed!");
  }
  console.log("✅ Verified: Reminder scheduled successfully");

  // 4. SECOND BRAIN: MEMORY & RECALL
  console.log("\n--- TEST 4: MEMORY STORE & RECALL ---");
  const memRes = await sendMsg("Remember we gave Nimal LKR 42,000 for BIA hire");
  if (!memRes.replyText?.includes("Fact Saved to Memory")) {
    throw new Error("Memory store intent failed!");
  }

  const recallRes = await sendMsg("What price did we give Nimal?");
  if (!recallRes.replyText?.includes("42,000") || !recallRes.replyText?.includes("Recalled Facts")) {
    throw new Error("Recall intent failed to find stored fact!");
  }
  console.log("✅ Verified: Fact stored and recalled accurately");

  // 5. SECOND BRAIN: DYNAMIC CHECKLIST
  console.log("\n--- TEST 5: DYNAMIC CHECKLIST ---");
  const listAddRes = await sendMsg("Add diesel receipt to my list");
  if (!listAddRes.replyText?.includes("Added to Checklist")) {
    throw new Error("Add to checklist failed!");
  }

  const listViewRes = await sendMsg("view list");
  if (!listViewRes.replyText?.includes("diesel receipt")) {
    throw new Error("List view did not include added item!");
  }
  console.log("✅ Verified: Checklist item added and displayed");

  // 6. SECOND BRAIN: KANBAN TASKS
  console.log("\n--- TEST 6: KANBAN TASKS ---");
  const taskRes = await sendMsg("task Check lorry 8993 tyre pressure");
  if (!taskRes.replyText?.includes("Task Added to Today's Kanban Board")) {
    throw new Error("Task creation failed!");
  }
  console.log("✅ Verified: Task created on Kanban board");

  // 7. SECOND BRAIN: MORNING BRIEFING
  console.log("\n--- TEST 7: MORNING BRIEFING (today) ---");
  const briefingRes = await sendMsg("today");
  if (!briefingRes.replyText?.includes("Morning Briefing & Action Plan") || !briefingRes.replyText?.includes("tyre pressure")) {
    throw new Error("Morning briefing did not contain expected focus task!");
  }
  console.log("✅ Verified: Morning briefing generated with active tasks");

  // 8. WATCHDOG TEST
  console.log("\n--- TEST 8: REMINDER WATCHDOG EXECUTION ---");
  const watchdogRes = await runReminderWatchdog();
  console.log("✅ Verified: Reminder watchdog executed cleanly:", watchdogRes);

  console.log("\n==========================================================");
  console.log("🎉 ALL TESTS PASSED SUCCESSFULLY (100% OPERATIONAL & BRAIN)!");
  console.log("==========================================================");
}

main().catch((err) => {
  console.error("❌ Test failed with error:", err);
  process.exit(1);
});
