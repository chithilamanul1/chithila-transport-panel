export async function sendDiscordAlert(params: {
  title: string;
  description: string;
  color?: number;
  fields?: Array<{ name: string; value: string; inline?: boolean }>;
}): Promise<void> {
  const webhookUrl = process.env.DISCORD_WEBHOOK_URL?.trim();
  if (!webhookUrl) return;

  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        username: "Chithila PO Portal",
        embeds: [
          {
            title: params.title,
            description: params.description,
            color: params.color ?? 0x2563eb,
            fields: params.fields || [],
            footer: { text: "Chithila Transport PO Dispatch System • chithilatransport.lk" },
            timestamp: new Date().toISOString(),
          },
        ],
      }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    console.warn("Discord webhook notification failed:", err);
  }
}
