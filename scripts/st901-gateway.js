/**
 * AKSH / SinoTrack / GT23 / Aika168 GPS TCP Gateway Server
 * ----------------------------------------------------------------------
 * Supports both:
 * 1. GT06 / GT23 / Concox Binary Protocol (Port 8185 - used by Aika168)
 * 2. H02 / SinoTrack ASCII Protocol (*HQ,ID,V1...#)
 *
 * Handles Login ACK (0x01) and Heartbeat ACK (0x13) to keep device online.
 * Decodes coordinates, speed (km/h), heading, and ACC ignition, then
 * forwards to the Chithila Transport Webhook at /api/gps/webhook.
 */

const net = require("net");

const TCP_PORT = parseInt(process.env.GPS_TCP_PORT || "8185", 10);
const WEBHOOK_URL =
  process.env.GPS_WEBHOOK_URL || "https://transport.seranex.lk/api/gps/webhook";

/**
 * Converts BCD bytes to terminal ID string
 */
function bcdToString(buffer, start, length) {
  let str = "";
  for (let i = start; i < start + length; i++) {
    const byte = buffer[i];
    str += ((byte >> 4) & 0x0f).toString(16);
    str += (byte & 0x0f).toString(16);
  }
  return str.replace(/^0+/, ""); // strip leading zeros if any
}

/**
 * Calculates standard CRC-ITU / X.25 checksum for GT06 ACK response
 */
function crc16(buffer, start, length) {
  let crc = 0xffff;
  for (let i = start; i < start + length; i++) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j++) {
      if (crc & 0x0001) {
        crc = (crc >> 1) ^ 0x8408;
      } else {
        crc = crc >> 1;
      }
    }
  }
  return (~crc) & 0xffff;
}

/**
 * Builds GT06 ACK packet for Login (0x01) or Heartbeat (0x13)
 */
function buildGt06Ack(protocolNo, serialNo) {
  const buf = Buffer.alloc(10);
  buf[0] = 0x78;
  buf[1] = 0x78;
  buf[2] = 0x05; // Length
  buf[3] = protocolNo;
  buf[4] = (serialNo >> 8) & 0xff;
  buf[5] = serialNo & 0xff;

  const crc = crc16(buf, 2, 4);
  buf[6] = (crc >> 8) & 0xff;
  buf[7] = crc & 0xff;
  buf[8] = 0x0d;
  buf[9] = 0x0a;
  return buf;
}

/**
 * Converts NMEA degrees-minutes to decimal degrees (H02 ASCII)
 */
function parseCoordinate(raw, direction) {
  if (!raw) return 0;
  const num = parseFloat(raw);
  if (isNaN(num)) return 0;

  const isLon = direction === "E" || direction === "W";
  const deg = Math.floor(num / 100);
  const min = num - deg * 100;

  let decimal = deg + min / 60;
  if (direction === "S" || direction === "W") {
    decimal = -decimal;
  }
  return parseFloat(decimal.toFixed(6));
}

/**
 * Decodes GT06 binary packet (Aika168 standard port 8185)
 */
function parseGt06Packet(buffer, sessionState) {
  if (buffer.length < 5 || buffer[0] !== 0x78 || buffer[1] !== 0x78) {
    return null;
  }

  const length = buffer[2];
  const protocol = buffer[3];

  // 1. Login Packet (0x01)
  if (protocol === 0x01 && buffer.length >= 12) {
    const imei = bcdToString(buffer, 4, 8);
    const serialNo = buffer.readUInt16BE(12);
    sessionState.deviceId = imei;

    return {
      type: "LOGIN",
      protocol,
      serialNo,
      deviceId: imei,
    };
  }

  // 2. GPS Location Packet (0x12 or 0x22)
  if ((protocol === 0x12 || protocol === 0x22) && buffer.length >= 22) {
    const year = 2000 + buffer[4];
    const month = buffer[5];
    const day = buffer[6];
    const hour = buffer[7];
    const minute = buffer[8];
    const second = buffer[9];

    const satellites = buffer[10] & 0x0f;
    const latInt = buffer.readUInt32BE(11);
    const lonInt = buffer.readUInt32BE(15);

    let latitude = parseFloat((latInt / 1800000.0).toFixed(6));
    let longitude = parseFloat((lonInt / 1800000.0).toFixed(6));

    const speedKmh = buffer[19];
    const courseStatus = buffer.readUInt16BE(20);
    const heading = courseStatus & 0x03ff;

    // Flags: bit 10: 1=East, 0=West; bit 11: 1=North, 0=South
    if ((courseStatus & 0x0400) === 0) latitude = -latitude;
    if ((courseStatus & 0x0800) === 0) longitude = -longitude;

    // ACC status bit (bit 13 or ignition indicator)
    const ignition = (courseStatus & 0x2000) !== 0 || speedKmh > 0;

    return {
      type: "LOCATION",
      deviceId: sessionState.deviceId || "9210089849",
      latitude,
      longitude,
      speed: speedKmh,
      heading,
      ignition,
      satellites,
      timestamp: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:${String(second).padStart(2, "0")}Z`,
    };
  }

  // 3. Heartbeat / Status packet (0x13)
  if (protocol === 0x13 && buffer.length >= 10) {
    const serialNo = buffer.readUInt16BE(buffer.length - 4);
    return {
      type: "HEARTBEAT",
      protocol,
      serialNo,
      deviceId: sessionState.deviceId,
    };
  }

  return null;
}

/**
 * Decodes H02 ASCII packet (*HQ,9210089849,V1...)
 */
function parseH02Packet(raw) {
  const str = raw.trim();
  if (!str.startsWith("*HQ") && !str.startsWith("*ST")) {
    return null;
  }

  const cleaned = str.replace(/^\*/, "").replace(/#$/, "");
  const parts = cleaned.split(",");
  if (parts.length < 11) return null;

  const deviceId = parts[1];
  const timeStr = parts[3];
  const validFlag = parts[4];
  const latitude = parseCoordinate(parts[5], parts[6]);
  const longitude = parseCoordinate(parts[7], parts[8]);
  const speedKmh = Math.round(parseFloat(parts[9] || "0") * 1.852);
  const heading = parseInt(parts[10] || "0", 10);
  const dateStr = parts[11];

  let ignition = speedKmh > 0;
  if (parts[12]) {
    try {
      const statusInt = parseInt(parts[12], 16);
      ignition = (statusInt & 0x02) !== 0 || speedKmh > 0;
    } catch (e) {
      ignition = speedKmh > 0;
    }
  }

  return {
    type: "LOCATION",
    deviceId,
    latitude,
    longitude,
    speed: speedKmh,
    heading,
    ignition,
    valid: validFlag === "A",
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
      source: "aika_gt06_gateway",
    };

    const res = await fetch(WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    if (res.ok) {
      const json = await res.json();
      console.log(`[GPS Gateway] Telemetry forwarded for ${data.deviceId}:`, json.status);
    }
  } catch (err) {
    console.error("[GPS Gateway] Webhook error:", err.message);
  }
}

// TCP Server
const server = net.createServer((socket) => {
  const clientAddr = `${socket.remoteAddress}:${socket.remotePort}`;
  const sessionState = { deviceId: null };
  console.log(`[GPS Gateway] Device connected: ${clientAddr}`);

  socket.on("data", async (chunk) => {
    // 1. Check if GT06 binary packet (0x78 0x78)
    if (chunk.length >= 2 && chunk[0] === 0x78 && chunk[1] === 0x78) {
      const parsed = parseGt06Packet(chunk, sessionState);
      if (parsed) {
        if (parsed.type === "LOGIN") {
          console.log(`[GPS Gateway] GT06 Login from device ID: ${parsed.deviceId}`);
          const ack = buildGt06Ack(0x01, parsed.serialNo);
          socket.write(ack);
        } else if (parsed.type === "HEARTBEAT") {
          const ack = buildGt06Ack(0x13, parsed.serialNo);
          socket.write(ack);
        } else if (parsed.type === "LOCATION") {
          console.log(
            `[GPS Gateway] Location fix for ${parsed.deviceId} | Lat: ${parsed.latitude}, Lon: ${parsed.longitude} | Speed: ${parsed.speed} km/h`
          );
          await forwardToWebhook(parsed);
        }
      }
      return;
    }

    // 2. Check if H02 ASCII packet (*HQ...)
    const rawText = chunk.toString("utf8");
    if (rawText.startsWith("*")) {
      const parsed = parseH02Packet(rawText);
      if (parsed && parsed.latitude && parsed.longitude) {
        console.log(
          `[GPS Gateway] H02 fix for ${parsed.deviceId} | Lat: ${parsed.latitude}, Lon: ${parsed.longitude}`
        );
        await forwardToWebhook(parsed);
      }
    }
  });

  socket.on("error", (err) => {
    console.warn(`[GPS Gateway] Socket error (${clientAddr}):`, err.message);
  });

  socket.on("close", () => {
    console.log(`[GPS Gateway] Device disconnected: ${clientAddr}`);
  });
});

server.listen(TCP_PORT, "0.0.0.0", () => {
  console.log(`=======================================================`);
  console.log(`🛰️  GT23 / SinoTrack / Aika168 GPS Gateway Active`);
  console.log(`👉  Listening on TCP 0.0.0.0:${TCP_PORT}`);
  console.log(`👉  Target Webhook: ${WEBHOOK_URL}`);
  console.log(`=======================================================`);
});
