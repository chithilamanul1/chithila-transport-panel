import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  disconnectEvolutionInstance,
  getEvolutionConnectData,
  getEvolutionConnectionStatus,
  restartEvolutionInstance,
  sendEvolutionWhatsApp,
  setupEvolutionWebhook,
} from "@/lib/evolution";

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const status = await getEvolutionConnectionStatus();
    return NextResponse.json({ ok: true, ...status });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to query Evolution status" },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const body = (await request.json().catch(() => ({}))) as {
      action?: "connect" | "pairing-code" | "disconnect" | "restart" | "setup-webhook" | "test-message";
      phoneNumber?: string;
      message?: string;
      appUrl?: string;
    };

    const origin =
      body.appUrl ||
      new URL(request.url).origin ||
      process.env.NEXT_PUBLIC_APP_URL ||
      "https://chithilatransport.lk";

    const action = body.action || "connect";

    if (action === "connect" || action === "pairing-code") {
      const data = await getEvolutionConnectData({
        number: body.phoneNumber,
        appUrl: origin,
      });
      return NextResponse.json(data);
    }

    if (action === "disconnect") {
      const data = await disconnectEvolutionInstance();
      return NextResponse.json(data);
    }

    if (action === "restart") {
      const data = await restartEvolutionInstance();
      return NextResponse.json(data);
    }

    if (action === "setup-webhook") {
      const data = await setupEvolutionWebhook(origin);
      return NextResponse.json(data);
    }

    if (action === "test-message") {
      const to = (body.phoneNumber || "").trim();
      if (!to) {
        return NextResponse.json({ error: "Phone number is required for test message" }, { status: 400 });
      }

      const msg =
        body.message?.trim() ||
        `🚚 *Chithila Transport System Alert*\n\nWhatsApp Evolution API connection test successful! ✅\nTime: ${new Date().toLocaleString("en-US", { timeZone: "Asia/Colombo" })}\nInstance: Ready to receive PO notifications and queries.`;

      const res = await sendEvolutionWhatsApp({ to, message: msg });
      if (!res.ok) {
        return NextResponse.json({ error: res.error || "Failed to deliver test message" }, { status: 500 });
      }

      return NextResponse.json({ ok: true, messageId: res.messageId });
    }

    return NextResponse.json({ error: `Unknown action "${action}"` }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Evolution operation failed" },
      { status: 500 }
    );
  }
}
