/**
 * AKSH / SinoTrack ST-901 GPS TCP Gateway Server
 * -------------------------------------------------------------
 * Listens on TCP port 5013 (or PORT env) for raw H02/SinoTrack telemetry
 * from ST-901 trackers (e.g. device AK-89078 / ID: 9210089078).
 * Decodes coordinates, speed, heading, and ignition, then forwards to
 * the Chithila Transport Webhook at /api/gps/webhook.
 *
 * Run standalone: node scripts/st901-gateway.js
 * Or run via Dokploy as a Docker Compose service.
 */

const net = require("net");

const TCP_PORT = parseInt(process.env.GPS_TCP_PORT || "5013", 10);
const WEBHOOK_URL =
  process.env.GPS_WEBHOOK_URL || "https://transport.seranex.lk/api/gps/webhook";

/**
 * Converts NMEA degrees-minutes (ddmm.mmmm or dddmm.mmmm) to decimal degrees
 */
function parseCoordinate(raw, direction) {
  if (!raw) return 0;
  const num = parseFloat(raw);
  if (isNaN(num)) return 0;

  // Degrees are first 2 digits for Lat, first 3 digits for Lon
  const isLon = direction === "E" || direction === "W";
  const degDigits = isLon ? 3 : 2;
  const deg = Math.floor(num / 100);
  const min = num - deg * 100;

  let decimal = deg + min / 60;
  if (direction === "S" || direction === "W") {
    decimal = -decimal;
  }
  return parseFloat(decimal.toFixed(6));
}

/**
 * Decodes standard H02 / SinoTrack ST-901 ASCII packet:
 * Format: *HQ,9210089078,V1,121443,A,0707.8955,N,07953.3095,E,000.0,000,091226,FFFFFBFF#
 */
function parseH02Packet(raw) {
  const str = raw.trim();
  if (!str.startsWith("*HQ") && !str.startsWith("*ST")) {
    return null;
  }

  // Remove leading * and trailing #
  const cleaned = str.replace(/^\*/, "").replace(/#$/, "");
  const parts = cleaned.split(",");

  if (parts.length < 11) return null;

  const deviceId = parts[1]; // e.g. 9210089078
  const type = parts[2]; // e.g. V1
  const timeStr = parts[3]; // HHMMSS
  const validFlag = parts[4]; // A = Valid GPS, V = Invalid / LBS fallback

  const latRaw = parts[5];
  const latDir = parts[6];
  const lonRaw = parts[7];
  const lonDir = parts[8];

  const speedKnots = parseFloat(parts[9] || "0");
  const speedKmh = Math.round(speedKnots * 1.852); // Convert knots to km/h
  const heading = parseInt(parts[10] || "0", 10);
  const dateStr = parts[11]; // DDMMYY
  const statusHex = parts[12] || "";

  const latitude = parseCoordinate(latRaw, latDir);
  const longitude = parseCoordinate(lonRaw, lonDir);

  // Status word parsing: check ACC bit
  // In H02, vehicle status has ACC ON/OFF flag
  let ignition = speedKmh > 0;
  if (statusHex) {
    try {
      const statusInt = parseInt(statusHex, 16);
      // Bit 1 in status word represents ACC ignition state in ST-901
      ignition = (statusInt & 0x02) !== 0 || speedKmh > 0;
    } catch (e) {
      ignition = speedKmh > 0;
    }
  }

  return {
    deviceId,
    latitude,
    longitude,
    speed: speedKmh,
    heading,
    ignition,
    valid: validFlag === "A",
    rawTime: `${dateStr} ${timeStr}`,
  };
}

/**
 * Forwards parsed telemetry to portal HTTP webhook
 */
async function forwardToWebhook(data) {
  try {
    const payload = {
      deviceId: data.deviceId,
      latitude: data.latitude,
      longitude: data.longitude,
      speed: data.speed,
      heading: data.heading,
      ignition: data.ignition,
      source: "st901_tcp_gateway",
    };

    const res = await fetch(WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      const json = await res.json();
      console.log(`[ST-901 Gateway] Telemetry forwarded for ${data.deviceId}:`, json.status);
    } else {
      console.warn(`[ST-901 Gateway] Webhook returned status ${res.status}`);
    }
  } catch (err) {
    console.error("[ST-901 Gateway] Error forwarding to webhook:", err.message);
  }
}

// Create TCP Listener
const server = net.createServer((socket) => {
  const clientAddr = `${socket.remoteAddress}:${socket.remotePort}`;
  console.log(`[ST-901 Gateway] Device connected: ${clientAddr}`);

  socket.on("data", async (chunk) => {
    const rawText = chunk.toString("utf8");
    console.log(`[ST-901 Gateway] Raw RX (${clientAddr}):`, rawText.trim());

    const parsed = parseH02Packet(rawText);
    if (parsed) {
      console.log(
        `[ST-901 Gateway] Parsed ID: ${parsed.deviceId} | Lat: ${parsed.latitude}, Lon: ${parsed.longitude} | Speed: ${parsed.speed} km/h | Acc: ${parsed.ignition}`
      );
      await forwardToWebhook(parsed);

      // Optional response for ST-901 link confirmation
      // socket.write("*HQ,ACK#");
    }
  });

  socket.on("error", (err) => {
    console.warn(`[ST-901 Gateway] Socket error (${clientAddr}):`, err.message);
  });

  socket.on("close", () => {
    console.log(`[ST-901 Gateway] Device disconnected: ${clientAddr}`);
  });
});

server.listen(TCP_PORT, "0.0.0.0", () => {
  console.log(`=======================================================`);
  console.log(`🛰️  AKSH / SinoTrack ST-901 GPS Gateway Active`);
  console.log(`👉  Listening on TCP 0.0.0.0:${TCP_PORT}`);
  console.log(`👉  Target Webhook: ${WEBHOOK_URL}`);
  console.log(`=======================================================`);
});
