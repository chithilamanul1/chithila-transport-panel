import { handleInboundWhatsAppMessage } from "../src/lib/whatsappAssistant";
import { parseAssistantBrainIntentWithAI } from "../src/lib/ai";

async function runBrainTests() {
  console.log("=================================================");
  console.log("SERANEX & CHITHILA TRANSPORT ASSISTANT BRAIN TEST");
  console.log("=================================================\n");

  // 1. Direct OpenRouter AI Intent Parse Test
  console.log("Test 1: Parsing natural Sinhala/Singlish instruction with OpenRouter AI...");
  const naturalInput = "Bandara heta 8993 ta BIA pass ekak danna";
  const aiParsed = await parseAssistantBrainIntentWithAI({
    text: naturalInput,
    senderName: "Dad",
    isDad: true,
  });
  console.log("AI Parsed Action:", JSON.stringify(aiParsed, null, 2));

  // 2. Test conversational inquiry
  console.log("\nTest 2: Parsing conversational greeting...");
  const greetingInput = "Ayubowan! Good morning.";
  const aiGreeting = await parseAssistantBrainIntentWithAI({
    text: greetingInput,
    senderName: "Dad",
    isDad: true,
  });
  console.log("AI Greeting Reply:", JSON.stringify(aiGreeting, null, 2));

  // 3. Test through end-to-end WhatsApp Assistant message pipeline
  console.log("\nTest 3: Processing message through WhatsApp Assistant pipeline...");
  const waResult = await handleInboundWhatsAppMessage({
    messageId: `test-brain-${Date.now()}`,
    remoteJid: "94775220563@s.whatsapp.net",
    senderPhone: "94775220563",
    fromMe: false,
    body: "Remind me next Tuesday to renew lorry insurance",
  });
  console.log("WhatsApp Assistant Response:\n", waResult.replyText);

  console.log("\nAll Brain tests completed successfully!");
}

runBrainTests().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
