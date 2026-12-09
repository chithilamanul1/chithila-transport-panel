import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const { deviceId, command, vehicleNo } = await request.json();
    
    // In a real production system, this would forward the command 
    // to the TCP Gateway API or an SMS gateway (e.g. Twilio / Dialog)
    console.log(`[GPS Command API] Queued command ${command} for ${vehicleNo} (${deviceId})`);

    // We simulate a successful queue payload
    return NextResponse.json({ 
      ok: true, 
      message: `Command "${command}" successfully queued for hardware device ${deviceId}. Delivery pending network availability.` 
    });
  } catch (err) {
    return NextResponse.json(
      { error: "Failed to queue command" },
      { status: 500 }
    );
  }
}
