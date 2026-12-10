async function main() {
  const apiKey = process.env.OPENROUTER_API_KEY?.trim();
  const model = process.env.OPENROUTER_MODEL?.trim() || "google/gemini-2.5-flash-lite";
  console.log("Testing OpenRouter API with model:", model);
  console.log("Key prefix:", apiKey ? apiKey.slice(0, 14) + "..." : "NONE");

  if (!apiKey) {
    console.error("No OPENROUTER_API_KEY set.");
    process.exit(1);
  }

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      "HTTP-Referer": "https://chithilatransport.lk",
      "X-Title": "Chithila Transport Assistant",
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: [
        {
          role: "system",
          content: "You are the AI brain for the Chithila Transport WhatsApp Assistant. Return JSON: {\"status\": \"READY\", \"greeting\": \"Ayubowan! Chithila Transport Assistant is online.\"}",
        },
        {
          role: "user",
          content: "Hello",
        },
      ],
    }),
  });

  if (!res.ok) {
    console.error("OpenRouter Error:", res.status, await res.text());
    process.exit(1);
  }

  const data = await res.json();
  console.log("Success! OpenRouter reply:");
  console.log(data.choices?.[0]?.message?.content);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
