import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import makeWASocket, {
  DisconnectReason,
  downloadMediaMessage,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from "@whiskeysockets/baileys";
import pino from "pino";
import QRCode from "qrcode";

const PORT = Number(process.env.PORT || 3001);
const AUTH_DIR = process.env.WA_AUTH_DIR || "./wa-auth";
const PORTAL_INGEST_URL =
  process.env.PORTAL_INGEST_URL || "http://chithila-po-portal:3000/api/whatsapp/ingest";
const BRIDGE_SECRET = process.env.WHATSAPP_BRIDGE_SECRET || "";

let connectionState = "connecting";
let latestQrDataUrl = null;
let connectedPhone = null;
let lastError = null;
let sock = null;
let starting = false;

// Burst buffer: Dad/drivers often send 5 PDFs at 1:57 PM then "Po 6530010932" at 1:58 PM
const senderBuffers = new Map();
const BURST_WAIT_MS = 12000;

async function flushSenderBurst(jid) {
  const entry = senderBuffers.get(jid);
  if (!entry) return;
  senderBuffers.delete(jid);

  const combinedText = entry.texts.join("\n").trim();
  if (!combinedText && entry.files.length === 0) return;

  try {
    const fd = new FormData();
    fd.set("senderPhone", jid.replace(/@s\.whatsapp\.net$/, ""));
    fd.set("senderName", entry.senderName || "WhatsApp");
    fd.set("messageText", combinedText);

    for (const f of entry.files) {
      fd.append("files", new Blob([f.buffer], { type: f.mimeType }), f.fileName);
    }

    const res = await fetch(PORTAL_INGEST_URL, {
      method: "POST",
      headers: BRIDGE_SECRET ? { "x-bridge-secret": BRIDGE_SECRET } : {},
      body: fd,
    });

    const data = await res.json().catch(() => ({}));
    if (res.ok && data.matchedPo && sock) {
      await sock.sendMessage(jid, {
        text: `✅ Chithila Portal: Attached ${data.attachedCount} file(s) to PO ${data.matchedPo.po_number} (${data.matchedPo.vehicle_no}).`,
      });
    } else if (entry.files.length > 0 && sock) {
      await sock.sendMessage(jid, {
        text: `⚠️ Received ${entry.files.length} file(s), but could not match a PO number or lorry number. Reply with "Po <NUMBER>" or lorry no.`,
      });
    }
  } catch (err) {
    console.error("Failed forwarding WhatsApp burst to portal:", err);
  }
}

function queueInboundItem(jid, senderName, text, fileObj) {
  let entry = senderBuffers.get(jid);
  if (!entry) {
    entry = {
      senderName,
      texts: [],
      files: [],
      timer: null,
    };
    senderBuffers.set(jid, entry);
  }
  if (text) entry.texts.push(text);
  if (fileObj) entry.files.push(fileObj);

  if (entry.timer) clearTimeout(entry.timer);
  entry.timer = setTimeout(() => flushSenderBurst(jid), BURST_WAIT_MS);
}

async function startWhatsApp() {
  if (starting) return;
  starting = true;
  connectionState = "connecting";
  lastError = null;

  try {
    const resolvedAuthDir = path.resolve(AUTH_DIR);
    await fs.mkdir(resolvedAuthDir, { recursive: true });
    const { state, saveCreds } = await useMultiFileAuthState(resolvedAuthDir);
    const { version } = await fetchLatestBaileysVersion().catch(() => ({
      version: [2, 3000, 1015901307],
    }));

    sock = makeWASocket({
      version,
      auth: state,
      browser: ["Chithila Transport Portal", "Chrome", "124.0.0"],
      logger: pino({ level: "silent" }),
      printQRInTerminal: false,
      syncFullHistory: false,
    });

    sock.ev.on("creds.update", saveCreds);

    sock.ev.on("connection.update", async (update) => {
      const { connection, lastDisconnect, qr } = update;
      if (qr) {
        connectionState = "qr";
        latestQrDataUrl = await QRCode.toDataURL(qr, { width: 320, margin: 2 });
        lastError = null;
      }

      if (connection === "open") {
        connectionState = "connected";
        latestQrDataUrl = null;
        lastError = null;
        connectedPhone = sock.user?.id?.split(":")[0] || "connected";
        console.log("WhatsApp connected:", connectedPhone);
      }

      if (connection === "close") {
        const statusCode = lastDisconnect?.error?.output?.statusCode;
        const msg = lastDisconnect?.error?.message || "Connection closed";
        lastError = `${msg} (code: ${statusCode || "unknown"})`;
        connectedPhone = null;

        if (statusCode === DisconnectReason.loggedOut) {
          connectionState = "logged_out";
          latestQrDataUrl = null;
          await fs.rm(resolvedAuthDir, { recursive: true, force: true }).catch(() => undefined);
          setTimeout(() => startWhatsApp(), 1500);
        } else {
          connectionState = "reconnecting";
          setTimeout(() => startWhatsApp(), 3000);
        }
      }
    });

    sock.ev.on("messages.upsert", async ({ messages, type }) => {
      if (type !== "notify") return;
      for (const msg of messages) {
        if (!msg.message || msg.key.fromMe) continue;
        const jid = msg.key.remoteJid;
        if (!jid || jid.endsWith("@g.us") || jid === "status@broadcast") continue;

        const senderName = msg.pushName || jid.split("@")[0];
        const text =
          msg.message.conversation ||
          msg.message.extendedTextMessage?.text ||
          msg.message.imageMessage?.caption ||
          msg.message.documentMessage?.caption ||
          "";

        let fileObj = null;
        if (msg.message.documentMessage || msg.message.imageMessage) {
          try {
            const buffer = await downloadMediaMessage(msg, "buffer", {});
            const mimeType =
              msg.message.documentMessage?.mimetype ||
              msg.message.imageMessage?.mimetype ||
              "application/octet-stream";
            const fileName =
              msg.message.documentMessage?.fileName ||
              `WhatsApp-${Date.now()}.${mimeType.includes("png") ? "png" : "jpg"}`;
            fileObj = { buffer, mimeType, fileName };
          } catch (err) {
            console.error("Failed downloading WhatsApp media:", err);
          }
        }

        if (text || fileObj) {
          queueInboundItem(jid, senderName, text, fileObj);
        }
      }
    });
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    connectionState = "error";
    setTimeout(() => startWhatsApp(), 5000);
  } finally {
    starting = false;
  }
}

async function resetSessionAndReconnect() {
  try {
    if (sock) {
      sock.end(new Error("Resetting session"));
      sock = null;
    }
  } catch {}
  latestQrDataUrl = null;
  connectedPhone = null;
  connectionState = "connecting";
  await fs.rm(path.resolve(AUTH_DIR), { recursive: true, force: true }).catch(() => undefined);
  setTimeout(() => startWhatsApp(), 500);
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw ? JSON.parse(raw) : {};
}

function normalizeSriLankaJid(rawPhone) {
  const clean = String(rawPhone || "").trim();
  if (!clean) return null;
  if (clean.includes("@")) return clean;
  let digits = clean.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.startsWith("0") && digits.length === 10) {
    digits = `94${digits.slice(1)}`;
  } else if (digits.length === 9 && digits.startsWith("7")) {
    digits = `94${digits}`;
  }
  return `${digits}@s.whatsapp.net`;
}

const server = http.createServer(async (req, res) => {
  if (BRIDGE_SECRET && req.headers["x-bridge-secret"] !== BRIDGE_SECRET) {
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: "Unauthorized" }));
    return;
  }

  if (req.url === "/status" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(
      JSON.stringify({
        status: connectionState,
        qrDataUrl: latestQrDataUrl,
        phoneNumber: connectedPhone,
        error: lastError,
      })
    );
    return;
  }

  if (req.url === "/send" && req.method === "POST") {
    if (!sock || connectionState !== "connected") {
      res.writeHead(503, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: false,
          error: `WhatsApp bridge is not connected (state: ${connectionState}). Scan QR in Dashboard first.`,
        })
      );
      return;
    }

    try {
      const body = await readJsonBody(req);
      const message = String(body.message || body.text || "").trim();
      const rawTargets = Array.isArray(body.to)
        ? body.to
        : String(body.to || body.phone || "")
            .split(/[,;\n]+/)
            .map((s) => s.trim())
            .filter(Boolean);

      if (!message || rawTargets.length === 0) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "Both 'to' and 'message' are required." }));
        return;
      }

      const results = [];
      for (const target of rawTargets) {
        const jid = normalizeSriLankaJid(target);
        if (!jid) {
          results.push({ target, ok: false, error: "Invalid phone number" });
          continue;
        }
        try {
          const sent = await sock.sendMessage(jid, { text: message });
          results.push({ target, jid, ok: true, messageId: sent?.key?.id || null });
        } catch (sendErr) {
          results.push({
            target,
            jid,
            ok: false,
            error: sendErr instanceof Error ? sendErr.message : String(sendErr),
          });
        }
      }

      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: results.some((r) => r.ok), results }));
    } catch (err) {
      res.writeHead(500, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          ok: false,
          error: err instanceof Error ? err.message : "Failed sending WhatsApp message",
        })
      );
    }
    return;
  }

  if (req.url === "/reset" && req.method === "POST") {
    await resetSessionAndReconnect();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, status: "connecting" }));
    return;
  }

  res.writeHead(404);
  res.end("Not Found");
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Chithila WhatsApp Bridge listening on :${PORT}`);
  startWhatsApp().catch((err) => console.error("WA start error:", err));
});
