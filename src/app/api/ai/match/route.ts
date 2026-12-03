import { NextResponse } from "next/server";
import { z } from "zod";
import { analyzeMessageWithAI } from "@/lib/ai";
import { getSessionUser } from "@/lib/auth";
import { getCompanySettings, listPORequests } from "@/lib/db";

const matchSchema = z.object({
  text: z.string().min(1, "Enter a message or lorry/PO text to analyze"),
  fileNames: z.array(z.string()).optional(),
});

export async function POST(request: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = matchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid input" },
      { status: 400 }
    );
  }

  const [openPOs, settings] = await Promise.all([
    listPORequests({ status: "OPEN" }),
    getCompanySettings(),
  ]);

  const result = await analyzeMessageWithAI({
    text: parsed.data.text,
    fileNames: parsed.data.fileNames || [],
    openPOs,
    model: settings.openrouter_model,
    aiEnabled: settings.ai_enabled,
  });

  const matchedPo = result.matchedPoNumber
    ? openPOs.find((p) => p.po_number === result.matchedPoNumber) || null
    : null;

  return NextResponse.json({ ok: true, result, matchedPo });
}
