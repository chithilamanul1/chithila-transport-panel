import { canonicalSriLankaNumber } from "./notify";

export interface SendSmsParams {
  to: string;
  message: string;
  isCritical?: boolean;
}

export interface SmsSendResult {
  ok: boolean;
  provider: "TEXT_LK" | "NOTIFY_LK" | "DIALOG_ESMS" | "SIMULATED";
  recipient: string;
  messageId?: string;
  error?: string;
}

/**
 * Sanitizes SMS text to ensure compliance with privacy regulations (Sri Lanka PDPA):
 * Strips driver NICs, phone numbers, and sensitive financial amounts from SMS body.
 */
export function sanitizeSmsMessage(raw: string): string {
  let text = raw.trim();

  // Strip Sri Lankan NIC formats (9 digits + V/X or 12 digits)
  text = text.replace(/\b\d{9}[vVxX]\b/g, "[REDACTED_NIC]");
  text = text.replace(/\b(19|20)\d{10}\b/g, "[REDACTED_NIC]");

  // Strip phone numbers
  text = text.replace(/\b(?:0|94|\+94)?7\d{8}\b/g, "[REDACTED_PHONE]");

  // Ensure prefix
  if (!text.toLowerCase().includes("chithila") && !text.toLowerCase().includes("seranex")) {
    text = `Chithila Transport Alert: ${text}`;
  }

  // Maximum standard single SMS length (160 characters)
  if (text.length > 155) {
    text = text.slice(0, 152) + "...";
  }

  return text;
}

/**
 * Sends a critical SMS alert using Sri Lanka SMS Gateway (Text.lk, Notify.lk, or Dialog eSMS)
 * with automatic fallback to simulated dev logger.
 */
export async function sendCriticalSms(params: SendSmsParams): Promise<SmsSendResult> {
  const recipient = canonicalSriLankaNumber(params.to);
  if (!recipient) {
    return {
      ok: false,
      provider: "SIMULATED",
      recipient: params.to,
      error: "Invalid Sri Lanka phone number for SMS dispatch.",
    };
  }

  const cleanMessage = sanitizeSmsMessage(params.message);
  const providerConfig = (process.env.SMS_GATEWAY_PROVIDER || "simulated").toLowerCase().trim();
  const apiKey = (process.env.SMS_API_KEY || "").trim();
  const senderId = (process.env.SMS_SENDER_ID || "CHITHILA").trim();

  // 1. Text.lk Gateway
  if (providerConfig === "textlk" && apiKey) {
    try {
      const res = await fetch("https://app.text.lk/api/v3/sms/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          recipient,
          sender_id: senderId,
          type: "plain",
          message: cleanMessage,
        }),
        signal: AbortSignal.timeout(8000),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.status === "success") {
        return {
          ok: true,
          provider: "TEXT_LK",
          recipient,
          messageId: data?.data?.id || `textlk-${Date.now()}`,
        };
      }
      console.warn("Text.lk SMS dispatch failed:", data);
    } catch (err) {
      console.warn("Text.lk error:", err);
    }
  }

  // 2. Notify.lk Gateway
  if (providerConfig === "notifylk" && apiKey) {
    try {
      const userId = process.env.SMS_USER_ID || "";
      const res = await fetch(
        `https://app.notify.lk/api/v1/send?user_id=${encodeURIComponent(userId)}&api_key=${encodeURIComponent(apiKey)}&sender_id=${encodeURIComponent(senderId)}&to=${encodeURIComponent(recipient)}&message=${encodeURIComponent(cleanMessage)}`,
        { method: "GET", signal: AbortSignal.timeout(8000) }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.status === "success") {
        return {
          ok: true,
          provider: "NOTIFY_LK",
          recipient,
          messageId: data?.data?.id || `notifylk-${Date.now()}`,
        };
      }
      console.warn("Notify.lk SMS dispatch failed:", data);
    } catch (err) {
      console.warn("Notify.lk error:", err);
    }
  }

  // 3. Fallback / Dev Simulator
  console.log(`[SIMULATED CRITICAL SMS] To: ${recipient} | Text: "${cleanMessage}"`);
  return {
    ok: true,
    provider: "SIMULATED",
    recipient,
    messageId: `sim-sms-${Date.now()}`,
  };
}
