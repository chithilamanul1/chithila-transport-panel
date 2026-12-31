import { getCompanySettings, listPORequests, listTripHires } from "./db";
import { buildRefLookupBundles } from "./refMatcher";
import { buildInvoicePayloadFromRefBundle, calculateInvoiceTotalBalance } from "./invoiceDefaults";
import { canonicalSriLankaNumber, sendWhatsAppMessage } from "./notify";

export interface EvolutionSendTextParams {
  to: string;
  message: string;
}

export interface EvolutionConfig {
  apiUrl: string;
  apiKey: string;
  instance: string;
  enabled: boolean;
}

export async function getEvolutionConfig(overrides?: Partial<EvolutionConfig>): Promise<EvolutionConfig> {
  const settings = await getCompanySettings().catch(() => null);
  const apiUrl = (
    overrides?.apiUrl ||
    settings?.evolution_api_url ||
    process.env.EVOLUTION_API_URL ||
    "https://evo.chithilatransport.lk"
  ).trim().replace(/\/$/, "");

  const apiKey = (
    overrides?.apiKey ||
    settings?.evolution_api_key ||
    process.env.EVOLUTION_API_KEY ||
    "chithila_secret_key_2026"
  ).trim();

  let instance = (
    overrides?.instance ||
    process.env.EVOLUTION_INSTANCE_NAME ||
    process.env.EVOLUTION_INSTANCE ||
    (settings?.evolution_instance_name && settings.evolution_instance_name !== "chithila" ? settings.evolution_instance_name : "") ||
    "chithila-portal"
  ).trim();

  // Normalize instance name: "chithila" was legacy default, the active live instance on evo.chithilatransport.lk is "chithila-portal"
  if (instance === "chithila" || !instance) {
    instance = "chithila-portal";
  }

  // If explicitly disabled via override or env, respect it; otherwise enabled as long as apiUrl & apiKey are present
  let enabled = true;
  if (overrides?.enabled !== undefined) {
    enabled = Boolean(overrides.enabled);
  } else if (process.env.EVOLUTION_ENABLED === "false") {
    enabled = false;
  } else if (settings?.evolution_enabled === false && !apiUrl) {
    enabled = false;
  } else {
    enabled = Boolean(apiUrl && apiKey);
  }

  return { apiUrl, apiKey, instance, enabled };
}

/**
 * Downloads or extracts base64 audio/media data from an Evolution API webhook message payload
 */
export async function downloadEvolutionMediaBase64(messageData: any): Promise<{ base64: string; mimeType: string } | null> {
  if (!messageData) return null;

  const msgObj = messageData.message || messageData;
  const mediaObj = msgObj.audioMessage || msgObj.pttMessage || msgObj.imageMessage || msgObj.documentMessage || msgObj.videoMessage;
  const mimeType = mediaObj?.mimetype || msgObj.mimetype || (msgObj.imageMessage ? "image/jpeg" : "audio/ogg");

  // 1. Direct base64 if already in payload
  if (mediaObj?.base64 && typeof mediaObj.base64 === "string") {
    return { base64: mediaObj.base64, mimeType };
  }
  if (messageData.base64 && typeof messageData.base64 === "string") {
    return { base64: messageData.base64, mimeType };
  }

  // 2. Fetch base64 via Evolution API getBase64FromMediaMessage endpoint
  try {
    const { apiUrl, apiKey, instance } = await getEvolutionConfig();
    if (apiUrl && apiKey) {
      const res = await fetch(`${apiUrl}/chat/getBase64FromMediaMessage/${instance}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: apiKey,
        },
        body: JSON.stringify({
          message: messageData,
          convertToMp4: false,
        }),
        signal: AbortSignal.timeout(15000),
      });

      if (res.ok) {
        const json = await res.json().catch(() => null);
        const b64 = json?.base64 || json?.data?.base64 || (typeof json === "string" ? json : null);
        if (b64 && typeof b64 === "string") {
          return { base64: b64, mimeType };
        }
      }
    }
  } catch (err) {
    console.warn("[Evolution Media] getBase64FromMediaMessage error:", err);
  }

  // 3. Direct URL fetch if public mediaUrl provided
  const directUrl = mediaObj?.url || messageData.mediaUrl || messageData.url;
  if (directUrl && typeof directUrl === "string" && directUrl.startsWith("http")) {
    try {
      const fetchRes = await fetch(directUrl, { signal: AbortSignal.timeout(15000) });
      if (fetchRes.ok) {
        const arrayBuf = await fetchRes.arrayBuffer();
        const b64 = Buffer.from(arrayBuf).toString("base64");
        return { base64: b64, mimeType };
      }
    } catch (err) {
      console.warn("[Evolution Media] Direct URL fetch error:", err);
    }
  }

  return null;
}

export interface EvolutionConnectionStatus {
  configured: boolean;
  enabled: boolean;
  state: "open" | "connecting" | "close" | "not_created" | "offline";
  connected: boolean;
  instanceName: string;
  ownerPhone?: string | null;
  profileName?: string | null;
  profilePictureUrl?: string | null;
  apiUrl?: string;
  error?: string | null;
}

/**
 * Checks the connection state of the Evolution API instance
 */
export async function getEvolutionConnectionStatus(overrides?: Partial<EvolutionConfig>): Promise<EvolutionConnectionStatus> {
  const { apiUrl, apiKey, instance, enabled } = await getEvolutionConfig(overrides);

  if (!apiUrl || !apiKey) {
    return {
      configured: false,
      enabled,
      state: "offline",
      connected: false,
      instanceName: instance,
      apiUrl: apiUrl || undefined,
      error: "Evolution API URL and API Key must be configured in Settings.",
    };
  }

  try {
    // 1. Query connection state
    const stateRes = await fetch(`${apiUrl}/instance/connectionState/${instance}`, {
      headers: { apikey: apiKey },
      signal: AbortSignal.timeout(5000),
    });

    const stateContentType = stateRes.headers.get("content-type") || "";
    if (stateRes.status === 404 && !stateContentType.includes("application/json")) {
      return {
        configured: true,
        enabled,
        state: "offline",
        connected: false,
        instanceName: instance,
        apiUrl,
        error: `Server at ${apiUrl} returned 404 Not Found (reverse proxy not connected to Evolution API container). Check Dokploy Compose & Domains configuration.`,
      };
    }

    const stateData = await stateRes.json().catch(() => ({}));

    // If instance is not found (404), mark as not_created
    if (stateRes.status === 404 || stateData?.error === "Not Found" || stateData?.message?.includes?.("not found")) {
      return {
        configured: true,
        enabled,
        state: "not_created",
        connected: false,
        instanceName: instance,
        apiUrl,
        error: `Instance "${instance}" does not exist yet. Click Connect to create it.`,
      };
    }

    const rawState =
      stateData?.instance?.state ||
      stateData?.state ||
      stateData?.status ||
      (stateRes.ok ? "connecting" : "offline");

    const state: EvolutionConnectionStatus["state"] =
      rawState === "open" ? "open" : rawState === "connecting" ? "connecting" : rawState === "close" ? "close" : "offline";

    const connected = state === "open";

    // 2. If connected or checking details, fetch instance info (owner number & profile name)
    let ownerPhone: string | null = null;
    let profileName: string | null = null;
    let profilePictureUrl: string | null = null;

    try {
      const fetchRes = await fetch(`${apiUrl}/instance/fetchInstances?instanceName=${instance}`, {
        headers: { apikey: apiKey },
        signal: AbortSignal.timeout(4000),
      });
      if (fetchRes.ok) {
        const fetchJson = await fetchRes.json().catch(() => null);
        const instObj = Array.isArray(fetchJson)
          ? fetchJson.find((i: Record<string, unknown>) => {
              const obj = (i.instance as Record<string, unknown>) || i;
              return obj.instanceName === instance || obj.name === instance;
            }) || fetchJson[0]
          : fetchJson?.instance || fetchJson;

        const actualInst = (instObj?.instance || instObj) as Record<string, unknown> | undefined;
        if (actualInst) {
          const rawOwner = String(actualInst.owner || actualInst.ownerJid || actualInst.phoneNumber || "");
          ownerPhone = rawOwner ? rawOwner.replace(/@.*$/, "").replace(/\D/g, "") : null;
          profileName = (actualInst.profileName as string) || (actualInst.name as string) || null;
          profilePictureUrl = (actualInst.profilePictureUrl as string) || null;
        }
      }
    } catch {
      // Non-critical fetch of profile info
    }

    return {
      configured: true,
      enabled,
      state,
      connected,
      instanceName: instance,
      ownerPhone,
      profileName,
      profilePictureUrl,
      apiUrl,
    };
  } catch (err) {
    return {
      configured: true,
      enabled,
      state: "offline",
      connected: false,
      instanceName: instance,
      apiUrl,
      error: err instanceof Error ? err.message : "Unable to reach Evolution API server",
    };
  }
}

export interface EvolutionConnectResult {
  ok: boolean;
  state?: string;
  connected?: boolean;
  base64?: string | null;
  code?: string | null;
  pairingCode?: string | null;
  count?: number;
  message?: string;
  error?: string;
}

/**
 * Creates or connects to the Evolution API instance and returns the QR code or pairing code
 */
export async function getEvolutionConnectData(options?: {
  number?: string;
  appUrl?: string;
  config?: Partial<EvolutionConfig>;
}): Promise<EvolutionConnectResult> {
  const { apiUrl, apiKey, instance } = await getEvolutionConfig(options?.config);

  if (!apiUrl || !apiKey) {
    return { ok: false, error: "Evolution API URL and API Key are not configured." };
  }

  try {
    // 1. Ensure instance exists. If not, create it.
    const checkRes = await fetch(`${apiUrl}/instance/connectionState/${instance}`, {
      headers: { apikey: apiKey },
      signal: AbortSignal.timeout(5000),
    });

    const checkContentType = checkRes.headers.get("content-type") || "";
    if (checkRes.status === 404 && !checkContentType.includes("application/json")) {
      return {
        ok: false,
        error: `Evolution API server at ${apiUrl} returned 404 Not Found. Dokploy is not routing traffic to Evolution API. Please deploy the compose file and verify the Domains tab points to service "evolution-api" port 8080.`,
      };
    }

    if (checkRes.status === 404) {
      // Create the instance
      const createRes = await fetch(`${apiUrl}/instance/create`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: apiKey,
        },
        body: JSON.stringify({
          instanceName: instance,
          token: instance,
          qrcode: true,
          integration: "WHATSAPP-BAILEYS",
          reject_call: false,
          msg_call: "Calls are not accepted on this automated transport dispatch number.",
          groups_ignore: true,
          always_online: true,
          read_messages: true,
          read_status: false,
          sync_full_history: false,
        }),
        signal: AbortSignal.timeout(8000),
      });

      const createData = await createRes.json().catch(() => ({}));
      const createDataStr = JSON.stringify(createData).toLowerCase();
      const isAlreadyExists =
        createRes.status === 403 ||
        (createRes.status === 400 && (createDataStr.includes("already") || createDataStr.includes("exists"))) ||
        createDataStr.includes("already in use") ||
        createDataStr.includes("already exists");

      if (!createRes.ok && !isAlreadyExists) {
        if (createRes.status === 404) {
          return {
            ok: false,
            error: `Evolution API at ${apiUrl} returned HTTP 404 (Not Found). Please ensure Evolution API is running in Dokploy and mapped to port 8080 in Domains.`,
          };
        }
        const errMsg = Array.isArray(createData?.message)
          ? createData.message.join(", ")
          : createData?.message || `Failed to create instance "${instance}" (HTTP ${createRes.status})`;
        return {
          ok: false,
          error: errMsg,
        };
      }
    }

    // 2. Request connection / QR code or pairing code
    let connectUrl = `${apiUrl}/instance/connect/${instance}`;
    if (options?.number) {
      const cleanNumber = canonicalSriLankaNumber(options.number) || options.number.replace(/\D/g, "");
      if (cleanNumber) {
        connectUrl += `?number=${cleanNumber}`;
      }
    }

    const connRes = await fetch(connectUrl, {
      headers: { apikey: apiKey },
      signal: AbortSignal.timeout(10000),
    });

    const connData = await connRes.json().catch(() => ({}));

    // If already connected
    const state = connData?.instance?.state || connData?.state || (connData?.instance ? "open" : undefined);
    if (state === "open" || connData?.message === "Instance already connected") {
      // Also ensure webhook is set up
      await setupEvolutionWebhook(options?.appUrl).catch(() => undefined);
      return {
        ok: true,
        connected: true,
        state: "open",
        message: "WhatsApp is already connected and active!",
      };
    }

    // Extract QR code or Pairing Code
    let base64 = connData?.base64 || connData?.qrcode?.base64 || null;
    if (base64 && typeof base64 === "string" && !base64.startsWith("data:")) {
      base64 = `data:image/png;base64,${base64}`;
    }

    const code = connData?.code || connData?.qrcode?.code || null;
    const pairingCode = connData?.pairingCode || connData?.qrcode?.pairingCode || null;

    // Automatically set up webhook on the instance so inbound messages trigger our AI assistant
    setupEvolutionWebhook(options?.appUrl).catch((e) =>
      console.warn("Auto webhook setup error (non-fatal):", e)
    );

    return {
      ok: true,
      connected: false,
      state: "connecting",
      base64,
      code,
      pairingCode,
      count: connData?.count,
      message: pairingCode
        ? `Enter pairing code ${pairingCode} in WhatsApp > Linked Devices > Link with phone number`
        : "Scan the QR code in WhatsApp > Linked Devices to connect.",
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to initiate Evolution WhatsApp connection",
    };
  }
}

/**
 * Disconnects / logs out the Evolution WhatsApp instance
 */
export async function disconnectEvolutionInstance(overrides?: Partial<EvolutionConfig>): Promise<{ ok: boolean; error?: string }> {
  const { apiUrl, apiKey, instance } = await getEvolutionConfig(overrides);
  if (!apiUrl || !apiKey) {
    return { ok: false, error: "Evolution API URL and API Key are not configured." };
  }

  try {
    const res = await fetch(`${apiUrl}/instance/logout/${instance}`, {
      method: "DELETE",
      headers: { apikey: apiKey },
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok && res.status !== 404) {
      return { ok: false, error: data?.message || `Logout failed with status ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to disconnect WhatsApp instance",
    };
  }
}

/**
 * Restarts the Evolution WhatsApp instance
 */
export async function restartEvolutionInstance(overrides?: Partial<EvolutionConfig>): Promise<{ ok: boolean; error?: string }> {
  const { apiUrl, apiKey, instance } = await getEvolutionConfig(overrides);
  if (!apiUrl || !apiKey) {
    return { ok: false, error: "Evolution API URL and API Key are not configured." };
  }

  try {
    const res = await fetch(`${apiUrl}/instance/restart/${instance}`, {
      method: "POST",
      headers: { apikey: apiKey },
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.message || `Restart failed with status ${res.status}` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to restart WhatsApp instance",
    };
  }
}

/**
 * Configures Evolution API webhook to point to our portal so incoming messages trigger the AI assistant
 */
export async function setupEvolutionWebhook(
  appUrl?: string,
  overrides?: Partial<EvolutionConfig>
): Promise<{ ok: boolean; webhookUrl?: string; error?: string }> {
  const { apiUrl, apiKey, instance } = await getEvolutionConfig(overrides);
  if (!apiUrl || !apiKey) {
    return { ok: false, error: "Evolution API URL and API Key are not configured." };
  }

  const base = (
    appUrl ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "https://chithilatransport.lk"
  ).replace(/\/$/, "");

  const webhookUrl = `${base}/api/whatsapp/webhook`;

  try {
    const res = await fetch(`${apiUrl}/webhook/set/${instance}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: apiKey,
      },
      body: JSON.stringify({
        webhook: {
          enabled: true,
          url: webhookUrl,
          byEvents: false,
          base64: false,
          events: [
            "MESSAGES_UPSERT",
            "MESSAGES_UPDATE",
            "CONNECTION_UPDATE",
          ],
        },
      }),
      signal: AbortSignal.timeout(8000),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.message || `Webhook configuration returned HTTP ${res.status}` };
    }
    return { ok: true, webhookUrl };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Failed to set up Evolution webhook",
    };
  }
}

/**
 * Resolves recipient address for Evolution API, handling Sri Lankan mobile numbers,
 * international phone numbers, and WhatsApp Linked Device JIDs (@lid).
 */
export function resolveEvolutionNumber(to: string): string {
  const clean = (to || "").trim();
  if (!clean) return "";

  // If already a full JID (contains @lid or @s.whatsapp.net)
  if (clean.includes("@")) {
    return clean;
  }

  // Canonical Sri Lankan mobile number (e.g. 0711770186 -> 94711770186 for Evolution)
  const canonical = canonicalSriLankaNumber(clean);
  if (canonical) {
    return canonical.startsWith("0") ? `94${canonical.slice(1)}` : canonical;
  }

  const digits = clean.replace(/\D/g, "");
  // If it is a WhatsApp Linked Device ID (LID) which is 12+ digits without country code 94
  if (digits.length >= 12 && !digits.startsWith("94")) {
    return `${digits}@lid`;
  }

  return digits;
}

/**
 * Sends a WhatsApp text message with high reliability across Evolution v1 and v2
 */
export async function sendEvolutionWhatsApp(params: EvolutionSendTextParams): Promise<{ ok: boolean; error?: string; messageId?: string }> {
  const { apiUrl, apiKey, instance, enabled } = await getEvolutionConfig();

  const targetNumber = resolveEvolutionNumber(params.to);
  if (!targetNumber) {
    return { ok: false, error: "Invalid target number" };
  }

  // If Evolution API is configured and enabled, send via Evolution
  if (apiUrl && apiKey && enabled !== false) {
    try {
      // First try standard Evolution payload (compatible with both v1 and v2)
      const res = await fetch(`${apiUrl}/message/sendText/${instance}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: apiKey,
        },
        body: JSON.stringify({
          number: targetNumber,
          text: params.message,
          textMessage: {
            text: params.message,
          },
          options: {
            delay: 1200,
            presence: "composing",
            linkPreview: false,
          },
        }),
        signal: AbortSignal.timeout(12000),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        return { ok: true, messageId: data?.key?.id || data?.id };
      }

      // If failed, try simplified v2 plain payload
      const retryRes = await fetch(`${apiUrl}/message/sendText/${instance}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: apiKey,
        },
        body: JSON.stringify({
          number: targetNumber,
          text: params.message,
        }),
        signal: AbortSignal.timeout(12000),
      });

      const retryData = await retryRes.json().catch(() => ({}));
      if (retryRes.ok) {
        return { ok: true, messageId: retryData?.key?.id || retryData?.id };
      }

      const errMsg =
        retryData?.response?.message ||
        retryData?.message ||
        data?.response?.message ||
        data?.message ||
        data?.error ||
        JSON.stringify(retryData || data);
      console.warn(`Evolution API sendText failed to ${targetNumber} via instance "${instance}":`, errMsg);
    } catch (err) {
      console.warn("Evolution API request error:", err);
    }
  }

  // Fallback to existing WhatsApp bridge if configured
  return sendWhatsAppMessage({
    to: targetNumber,
    message: params.message,
  });
}

export interface EvolutionSendMediaParams {
  to: string;
  mediaBuffer?: Buffer;
  mediaBase64?: string;
  mediaUrl?: string;
  fileName: string;
  caption?: string;
  mimeType?: string;
}

/**
 * Sends a PDF document or image attachment via Evolution API v2
 */
export async function sendEvolutionMedia(params: EvolutionSendMediaParams): Promise<{ ok: boolean; error?: string; messageId?: string }> {
  const { apiUrl, apiKey, instance, enabled } = await getEvolutionConfig();

  let targetNumber = resolveEvolutionNumber(params.to);
  // Strip any @lid or @s.whatsapp.net JID suffix for media dispatch
  if (targetNumber.includes("@")) {
    targetNumber = targetNumber.replace(/@.*$/, "");
  }
  if (!targetNumber) {
    return { ok: false, error: "Invalid target phone number" };
  }

  const mimeType = params.mimeType || "application/pdf";
  const mediaType = mimeType.startsWith("image/") ? "image" : "document";

  let rawBase64 = params.mediaBase64 || "";
  if (!rawBase64 && params.mediaBuffer) {
    rawBase64 = params.mediaBuffer.toString("base64");
  }

  const cleanBase64 = rawBase64.replace(/^data:[^;]+;base64,/, "").trim();
  const dataUri = cleanBase64 ? `data:${mimeType};base64,${cleanBase64}` : "";
  const mediaPayload = params.mediaUrl || cleanBase64;

  if (!mediaPayload) {
    return { ok: false, error: "No media payload provided" };
  }

  if (apiUrl && apiKey && enabled !== false) {
    try {
      // 1. First attempt: Standard Evolution v2 JSON with clean base64
      const res = await fetch(`${apiUrl}/message/sendMedia/${instance}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: apiKey,
        },
        body: JSON.stringify({
          number: targetNumber,
          mediatype: mediaType,
          mimetype: mimeType,
          caption: params.caption || "",
          fileName: params.fileName,
          media: cleanBase64,
          options: {
            delay: 1200,
            presence: "composing",
          },
        }),
        signal: AbortSignal.timeout(25000),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && (data?.key?.id || data?.id || data?.status === "PENDING" || data?.status === "SUCCESS")) {
        console.log(`[Evolution Media] Sent ${params.fileName} successfully to ${targetNumber}`);
        return { ok: true, messageId: data?.key?.id || data?.id };
      }

      // 2. Second attempt: Try with Data URI
      if (dataUri) {
        const res2 = await fetch(`${apiUrl}/message/sendMedia/${instance}`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: apiKey,
          },
          body: JSON.stringify({
            number: targetNumber,
            mediatype: mediaType,
            mimetype: mimeType,
            caption: params.caption || "",
            fileName: params.fileName,
            media: dataUri,
          }),
          signal: AbortSignal.timeout(25000),
        });

        const data2 = await res2.json().catch(() => ({}));
        if (res2.ok) {
          console.log(`[Evolution Media] Sent ${params.fileName} via data URI to ${targetNumber}`);
          return { ok: true, messageId: data2?.key?.id || data2?.id };
        }
      }

      // 3. Third attempt: Try nested mediaMessage structure
      const res3 = await fetch(`${apiUrl}/message/sendMedia/${instance}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: apiKey,
        },
        body: JSON.stringify({
          number: targetNumber,
          mediaMessage: {
            mediatype: mediaType,
            mimetype: mimeType,
            caption: params.caption || "",
            fileName: params.fileName,
            media: cleanBase64,
          },
        }),
        signal: AbortSignal.timeout(25000),
      });

      const data3 = await res3.json().catch(() => ({}));
      if (res3.ok) {
        console.log(`[Evolution Media] Sent ${params.fileName} via mediaMessage to ${targetNumber}`);
        return { ok: true, messageId: data3?.key?.id || data3?.id };
      }

      const errMsg =
        data?.response?.message ||
        data?.message ||
        data?.error ||
        res.statusText ||
        `HTTP ${res.status}`;
      console.warn(`Evolution API sendMedia error to ${targetNumber} via instance "${instance}":`, errMsg);
      return { ok: false, error: errMsg };
    } catch (err) {
      console.error("Evolution API sendMedia request exception:", err);
      return { ok: false, error: err instanceof Error ? err.message : "Media dispatch failed" };
    }
  }

  console.log(`[SIMULATED MEDIA] Sending ${params.fileName} to ${targetNumber}`);
  return { ok: true, messageId: `sim-media-${Date.now()}` };
}

export interface EvolutionSendVoiceParams {
  to: string;
  audioBuffer: Buffer;
  delay?: number;
}

/**
 * Detects audio format and mime type from buffer magic numbers.
 */
export function detectAudioFormat(buf: Buffer): { mime: string; ext: string } {
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WAVE") {
    return { mime: "audio/wav", ext: "wav" };
  }
  if (buf.length >= 4 && buf.toString("ascii", 0, 4) === "OggS") {
    return { mime: "audio/ogg", ext: "ogg" };
  }
  if (
    (buf.length >= 3 && buf.toString("ascii", 0, 3) === "ID3") ||
    (buf.length >= 2 && buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
  ) {
    return { mime: "audio/mp3", ext: "mp3" };
  }
  return { mime: "audio/mp3", ext: "mp3" };
}

/**
 * Sends a native WhatsApp Voice Note (PTT) via Evolution API
 */
export async function sendEvolutionWhatsAppVoice(params: EvolutionSendVoiceParams): Promise<{ ok: boolean; error?: string; messageId?: string }> {
  const { apiUrl, apiKey, instance, enabled } = await getEvolutionConfig();

  let targetNumber = resolveEvolutionNumber(params.to);
  if (targetNumber.includes("@")) {
    targetNumber = targetNumber.replace(/@.*$/, "");
  }
  if (!targetNumber) {
    return { ok: false, error: "Invalid target phone number" };
  }

  const format = detectAudioFormat(params.audioBuffer);
  const base64Audio = params.audioBuffer.toString("base64");
  const dataUri = `data:${format.mime};base64,${base64Audio}`;

  if (apiUrl && apiKey && enabled !== false) {
    // 1. Primary: sendWhatsAppAudio endpoint with ptt / encoding option (isolated try/catch)
    try {
      const res = await fetch(`${apiUrl}/message/sendWhatsAppAudio/${instance}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: apiKey,
        },
        body: JSON.stringify({
          number: targetNumber,
          audio: dataUri,
          delay: params.delay || 800,
          encoding: true,
        }),
        signal: AbortSignal.timeout(20000),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && (data?.key?.id || data?.id || data?.status === "PENDING" || data?.status === "SUCCESS")) {
        console.log(`[Evolution Voice] Sent voice note via sendWhatsAppAudio to ${targetNumber} (${format.mime})`);
        return { ok: true, messageId: data?.key?.id || data?.id };
      }
      console.warn(`[Evolution Voice] sendWhatsAppAudio HTTP ${res.status}, trying sendMedia fallback`);
    } catch (err: any) {
      console.warn(`[Evolution Voice] sendWhatsAppAudio failed (${err?.message || err}), trying sendMedia fallback`);
    }

    // 2. Fallback: sendMedia with mediatype audio and ptt flag (isolated try/catch with generous timeout)
    try {
      const res2 = await fetch(`${apiUrl}/message/sendMedia/${instance}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: apiKey,
        },
        body: JSON.stringify({
          number: targetNumber,
          mediatype: "audio",
          mimetype: format.mime,
          media: base64Audio,
          fileName: `voice-note.${format.ext}`,
          ptt: true,
          options: {
            delay: 800,
            presence: "recording",
          },
        }),
        signal: AbortSignal.timeout(35000),
      });

      const data2 = await res2.json().catch(() => ({}));
      if (res2.ok) {
        console.log(`[Evolution Voice] Sent voice note via sendMedia to ${targetNumber} (${format.mime})`);
        return { ok: true, messageId: data2?.key?.id || data2?.id };
      }
      console.warn(`[Evolution Voice] sendMedia HTTP ${res2.status}: ${JSON.stringify(data2).slice(0, 180)}`);
      return { ok: false, error: `Evolution sendMedia HTTP ${res2.status}` };
    } catch (err: any) {
      console.warn(`[Evolution Voice] sendMedia failed: ${err?.message || err}`);
      return { ok: false, error: err?.message || "Voice dispatch failed" };
    }
  }

  return { ok: false, error: "Evolution API not reachable or disabled" };
}

/**
 * Parses user text message and returns instant assistant response
 */
export async function processWhatsAppAssistantQuery(text: string): Promise<string> {
  const q = text.trim().toLowerCase();

  // 1. Help query
  if (q === "help" || q === "hi" || q === "hello" || q === "menu" || q === "?") {
    return (
      `🤖 *Chithila Transport WhatsApp Assistant*\n\n` +
      `Here is what you can ask me on the road:\n\n` +
      `• *ref <number>* — e.g. _ref 019_ or _ref 19_\n` +
      `• *po <number>* — e.g. _po 6530010449_\n` +
      `• *unpaid* — Total unpaid money & overdue list\n` +
      `• *today* or *summary* — Today's trip & billing summary\n` +
      `• *lorry <number>* — Recent trips for lorry\n\n` +
      `Send any of these anytime to get an instant reply!`
    );
  }

  const [allPos, allHires] = await Promise.all([
    listPORequests({ includeDeleted: false }),
    listTripHires("ALL", { includeDeleted: false }),
  ]);

  // 2. Ref lookup (e.g. "ref 019", "ref19", "hfz 019", "h.f.z - 019")
  const refMatch = q.match(/(?:ref|hfz|h\.f\.z)[^\d]*(\d{1,4})/i);
  if (refMatch) {
    const numPart = refMatch[1].padStart(3, "0");
    const bundles = buildRefLookupBundles(allPos, allHires);
    const bundle = bundles.find(
      (b) =>
        b.transportRefNo.toLowerCase().includes(numPart) ||
        b.transportRefNo.toLowerCase().replace(/[^0-9]/g, "") === String(Number(numPart))
    );

    if (!bundle) {
      return `❌ No record found for Ref *${refMatch[0].toUpperCase()}* in the system.`;
    }

    const inv = buildInvoicePayloadFromRefBundle(bundle);
    const totalAmount = calculateInvoiceTotalBalance(inv);
    const firstPo = bundle.pos[0];
    const payStatus = bundle.pos.some((p) => p.payment_status === "PAID")
      ? "PAID ✅"
      : bundle.pos.some((p) => p.payment_status === "INVOICED")
        ? "INVOICED / UNPAID ⏳"
        : "UNBILLED 📝";

    const receivedAmt = Number(firstPo?.received_amount || bundle.hire?.received_amount || 0);
    const balance = Math.max(0, totalAmount - receivedAmt);

    return (
      `🚚 *Ref ${bundle.transportRefNo} Details:*\n` +
      `📅 *Date:* ${inv.invoice_date || bundle.hire?.trip_date || "-"}\n` +
      `🚛 *Vehicle:* ${inv.vehicle_no || "-"}\n` +
      `📍 *Route:* ${inv.transport_from || "Free Zone"} ➔ ${inv.transport_to || inv.shipper || "-"}\n` +
      `📦 *Cusdec:* ${inv.cusdec_no || "-"}\n` +
      `📋 *PO(s):* ${inv.po_numbers || "None"}\n` +
      `💰 *Total Billed:* RS ${totalAmount.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
      `💳 *Payment:* ${payStatus}` +
      (receivedAmt > 0 ? ` (Recv: RS ${receivedAmt.toLocaleString("en-US")}, Bal: RS ${balance.toLocaleString("en-US")})` : "") +
      `\n📁 *Files:* ${(bundle.hire?.staged_docs?.length || 0) + bundle.pos.reduce((s, p) => s + (p.documents?.length || 0), 0)} attached`
    );
  }

  // 3. PO lookup (e.g. "po 6530010449", "po# 6530010449", or standalone 10-digit PO number)
  let poNum: string | null = null;
  let isExplicitPo = false;
  const explicitPoMatch = q.match(/\b(?:po|po\s*#|p\.o\.?|purchase\s*order)\s*[:=\-#]?\s*([0-9]{6,12})\b/i);
  if (explicitPoMatch) {
    poNum = explicitPoMatch[1];
    isExplicitPo = true;
  } else {
    const rawTrim = q.trim();
    // Standalone 8-12 digit number that is NOT a Sri Lankan phone number (07x, 011x, 94x) or NIC
    if (/^[0-9]{8,12}$/.test(rawTrim) && !rawTrim.startsWith("07") && !rawTrim.startsWith("011") && !rawTrim.startsWith("94") && !rawTrim.startsWith("0")) {
      poNum = rawTrim;
    }
  }

  // Strict Phone Number & Non-PO Guard: Sri Lankan numbers are NEVER POs!
  if (poNum && (poNum.startsWith("07") || poNum.startsWith("011") || poNum.startsWith("94") || (poNum.length === 10 && poNum.startsWith("0")))) {
    poNum = null;
  }

  if (
    poNum &&
    !poNum.startsWith("07") &&
    !poNum.startsWith("011") &&
    !poNum.startsWith("94") &&
    !(poNum.length === 10 && poNum.startsWith("0")) &&
    !q.includes("phone") &&
    !q.includes("number") &&
    !q.includes("numbr") &&
    !q.includes("amma") &&
    !q.includes("recall") &&
    !q.includes("save") &&
    !q.includes("dapan") &&
    !q.includes("kiyapan") &&
    !q.includes("deepan") &&
    !q.includes("balapan") &&
    !q.includes("mokakda") &&
    !q.includes("nic")
  ) {
    const po = allPos.find((p) => p.po_number === poNum || p.po_number.includes(poNum));

    if (po) {
      const amt = Number(po.invoice_amount) || 0;
      const recv = Number(po.received_amount) || 0;
      const bal = Math.max(0, amt - recv);

      return (
        `📋 *PO #${po.po_number} Details:*\n` +
        `🔖 *Ref No:* ${po.ref_no || po.transport_ref_no || "-"}\n` +
        `📅 *Date:* ${po.cusdec_close_on || po.created_at.slice(0, 10)}\n` +
        `🚛 *Vehicle:* ${po.vehicle_no || "-"}\n` +
        `📦 *Cusdec:* ${po.cusdec_no || "-"}\n` +
        `🔄 *Status:* ${po.status}\n` +
        `💰 *Billed Amount:* RS ${amt.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
        `💳 *Payment:* ${po.payment_status || "UNBILLED"}` +
        (recv > 0 ? ` (Recv: RS ${recv.toLocaleString("en-US")}, Bal: RS ${bal.toLocaleString("en-US")})` : "") +
        `\n📁 *Docs Attached:* ${po.documents?.length || 0}`
      );
    } else {
      const isStrictPoQuery = /^(?:check\s+|view\s+|find\s+|show\s+|get\s+)?(?:po|p\.o\.|purchase\s*order)\s*#?\s*[:=\-#]?\s*\d+$/i.test(q.trim());
      if (isStrictPoQuery) {
        return `❌ No PO found for *${poNum}*.`;
      }
    }
  }

  // 4. Unpaid / Due / Pending query
  if (q.includes("unpaid") || q.includes("due") || q.includes("pending") || q.includes("salli")) {
    let totalUnpaid = 0;
    let unpaidCount = 0;
    const overdueList: Array<{ ref: string; po: string; bal: number; days: number }> = [];
    const now = Date.now();

    for (const po of allPos) {
      if (po.payment_status === "PAID") continue;
      const billed = Number(po.invoice_amount) || 0;
      const received = Number(po.received_amount) || 0;
      const due = Math.max(0, billed - received);
      if (billed > 0 && due <= 0) continue;

      const effectiveDue = due > 0 ? due : billed;
      totalUnpaid += effectiveDue;
      unpaidCount++;

      const dateStr = po.cusdec_close_on || po.created_at.slice(0, 10);
      const days = dateStr ? Math.max(0, Math.floor((now - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24))) : 0;

      overdueList.push({
        ref: po.ref_no || "-",
        po: po.po_number,
        bal: effectiveDue,
        days,
      });
    }

    overdueList.sort((a, b) => b.days - a.days);
    const topOldest = overdueList.slice(0, 5);

    const breakdown = topOldest
      .map(
        (item, i) =>
          `${i + 1}. *${item.ref}* (PO ${item.po}): RS ${item.bal.toLocaleString("en-US")} (${item.days}d ago)`
      )
      .join("\n");

    return (
      `💰 *Unpaid / Pending Balances Summary:*\n\n` +
      `• *Total Pending:* RS ${totalUnpaid.toLocaleString("en-US", { minimumFractionDigits: 2 })}\n` +
      `• *Pending Invoices:* ${unpaidCount} items\n\n` +
      `*Oldest Outstanding Items:*\n${breakdown || "No items overdue!"}\n\n` +
      `_Tip: Reply with 'ref <num>' for details of any trip._`
    );
  }

  // 5. Today / Summary query
  if (q.includes("today") || q.includes("summary") || q.includes("report")) {
    const todayIso = new Date().toISOString().slice(0, 10);
    const todayPos = allPos.filter((p) => (p.created_at || "").slice(0, 10) === todayIso);
    const todayHires = allHires.filter((h) => (h.trip_date || h.created_at || "").slice(0, 10) === todayIso);

    const submittedToday = todayPos.filter((p) => p.status === "SUBMITTED").length;
    const totalUnpaid = allPos
      .filter((p) => p.payment_status !== "PAID")
      .reduce((s, p) => s + (Number(p.invoice_amount) || 0) - (Number(p.received_amount) || 0), 0);

    return (
      `📊 *Chithila Transport Daily Summary (${todayIso})*\n\n` +
      `• 🚛 *Trips Recorded Today:* ${todayHires.length}\n` +
      `• 📋 *POs Created Today:* ${todayPos.length}\n` +
      `• 📤 *POs Submitted to Hayleys:* ${submittedToday}\n` +
      `• 💰 *Overall Unpaid Total:* RS ${totalUnpaid.toLocaleString("en-US")}\n\n` +
      `All systems operational. Type *help* for more commands.`
    );
  }

  return (
    `❓ I didn't recognize that command.\n\n` +
    `Try replying with:\n` +
    `• *ref 019*\n` +
    `• *po 6530010449*\n` +
    `• *unpaid*\n` +
    `• *today*`
  );
}
