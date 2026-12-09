import { NextResponse } from "next/server";
import { processAksGpsPayload } from "@/lib/gps";

export const dynamic = "force-dynamic";

/**
 * Inbound webhook for AKS / Concox / GT06 / GPS110 / Aika tracker forwarders and HTTP push.
 * Handles both POST (JSON / form-encoded) and GET (query string pings).
 */
export async function POST(req: Request) {
  try {
    let payload: Record<string, any> = {};
    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("application/json")) {
      payload = await req.json().catch(() => ({}));
    } else if (contentType.includes("application/x-www-form-urlencoded")) {
      const text = await req.text();
      const params = new URLSearchParams(text);
      for (const [key, val] of params.entries()) {
        payload[key] = val;
      }
    } else {
      // Try JSON first, fallback to text
      const raw = await req.text();
      try {
        payload = JSON.parse(raw);
      } catch {
        payload = { raw };
      }
    }

    // Build query params
    const queryObj: Record<string, string> = {};
    const { searchParams } = new URL(req.url);
    for (const [key, val] of searchParams.entries()) {
      queryObj[key] = val;
    }

    const result = await processAksGpsPayload(payload, queryObj);

    if (result.ok && result.vehicle) {
      return NextResponse.json({
        ok: true,
        status: "ACK",
        vehicle: result.vehicle,
        processed: result.processed,
      });
    }

    return NextResponse.json({
      ok: true,
      status: "IGNORED",
      message: result.error || "Payload received but could not resolve vehicle coordinates or identifier",
      received: payload,
    });
  } catch (error: any) {
    console.error("GPS Webhook POST error:", error);
    return NextResponse.json(
      { ok: false, error: error?.message || "Internal GPS webhook processing error" },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const payload: Record<string, any> = {};
    for (const [key, val] of searchParams.entries()) {
      payload[key] = val;
    }

    // Ping / test handshake
    if (Object.keys(payload).length === 0 || searchParams.has("test")) {
      return NextResponse.json({
        ok: true,
        endpoint: "/api/gps/webhook",
        status: "ONLINE",
        message: "Chithila Transport GPS Webhook Receiver is active and ready to accept device telemetry",
        timestamp: new Date().toISOString(),
      });
    }

    const result = await processAksGpsPayload(null, payload);

    if (result.ok && result.vehicle) {
      return NextResponse.json({
        ok: true,
        status: "ACK",
        vehicle: result.vehicle,
        processed: result.processed,
      });
    }

    return NextResponse.json({
      ok: true,
      status: "IGNORED",
      message: result.error || "Query parameters received but could not resolve coordinates or vehicle identifier",
      params: payload,
    });
  } catch (error: any) {
    console.error("GPS Webhook GET error:", error);
    return NextResponse.json(
      { ok: false, error: error?.message || "Internal GPS webhook processing error" },
      { status: 500 }
    );
  }
}
