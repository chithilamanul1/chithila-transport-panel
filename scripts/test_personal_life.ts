import { handleInboundWhatsAppMessage } from "../src/lib/whatsappAssistant";
import { parseAssistantBrainIntentWithAI } from "../src/lib/ai";

async function testPersonalLifeFeatures() {
  console.log("=================================================");
  console.log("MEMORAE SECOND BRAIN - PERSONAL LIFE SUITE TEST");
  console.log("=================================================\n");

  const personalPhone = "94711770186"; // User's personal number

  // 1. Multi-Item Brain Dump Test
  console.log("Test 1: Processing multi-thought personal voice dump...");
  const voiceDumpText =
    "Remind me Friday at 8am to take vitamins, add buy fresh milk and oats to my list, add task: Prepare Seranex proposal pitch, spent 2400 on lunch, and remember that my Colombo apartment gate code is 8842.";

  const aiResult = await parseAssistantBrainIntentWithAI({
    text: voiceDumpText,
    senderName: "Chithila",
    isDad: false,
  });

  console.log("AI Parsed Action:", aiResult?.action);
  console.log("Parsed Items Count:", aiResult?.items?.length);
  console.log("Items:", JSON.stringify(aiResult?.items, null, 2));

  // 2. End-to-End WhatsApp Assistant Processing
  console.log("\nTest 2: Executing brain dump through WhatsApp pipeline...");
  const res1 = await handleInboundWhatsAppMessage({
    messageId: `personal-dump-${Date.now()}`,
    remoteJid: `${personalPhone}@s.whatsapp.net`,
    senderPhone: personalPhone,
    fromMe: false,
    body: voiceDumpText,
  });
  console.log("Assistant Response to Voice Dump:\n", res1.replyText);

  // 3. Daily Briefing Test ("today")
  console.log("\nTest 3: Requesting comprehensive daily life briefing...");
  const res2 = await handleInboundWhatsAppMessage({
    messageId: `personal-today-${Date.now()}`,
    remoteJid: `${personalPhone}@s.whatsapp.net`,
    senderPhone: personalPhone,
    fromMe: false,
    body: "today",
  });
  console.log("Daily Briefing Response:\n", res2.replyText);

  // 4. Memory Recall Test
  console.log("\nTest 4: Recalling personal memory...");
  const res3 = await handleInboundWhatsAppMessage({
    messageId: `personal-recall-${Date.now()}`,
    remoteJid: `${personalPhone}@s.whatsapp.net`,
    senderPhone: personalPhone,
    fromMe: false,
    body: "What is my Colombo apartment gate code?",
  });
  console.log("Recall Response:\n", res3.replyText);

  // 5. Single Expense Log Test
  console.log("\nTest 5: Logging a single day-to-day expense...");
  const res4 = await handleInboundWhatsAppMessage({
    messageId: `personal-expense-${Date.now()}`,
    remoteJid: `${personalPhone}@s.whatsapp.net`,
    senderPhone: personalPhone,
    fromMe: false,
    body: "spent 1200 on iced coffee and snack",
  });
  console.log("Expense Log Response:\n", res4.replyText);

  // 6. View Checklist
  console.log("\nTest 6: Viewing active personal checklist...");
  const res5 = await handleInboundWhatsAppMessage({
    messageId: `personal-list-${Date.now()}`,
    remoteJid: `${personalPhone}@s.whatsapp.net`,
    senderPhone: personalPhone,
    fromMe: false,
    body: "list",
  });
  console.log("Checklist Response:\n", res5.replyText);

  console.log("\nAll Personal Life tests completed successfully!");
}

testPersonalLifeFeatures().catch((err) => {
  console.error("Test error:", err);
  process.exit(1);
});
