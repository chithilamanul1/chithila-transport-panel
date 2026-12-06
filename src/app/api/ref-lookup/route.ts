import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { ensureBookEntriesSeededOnce } from "@/lib/bookSeed";
import {
  getNextTransportRefSuggestion,
  lookupByReferenceNumber,
} from "@/lib/db";

export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    await ensureBookEntriesSeededOnce().catch(() => undefined);
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") || "").trim();

    const [suggestion, matches] = await Promise.all([
      getNextTransportRefSuggestion(),
      lookupByReferenceNumber(q),
    ]);

    return NextResponse.json({
      ok: true,
      query: q,
      nextRefNo: suggestion.refNo,
      nextSeq: suggestion.seq,
      matches: matches.slice(0, 40),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed looking up reference number" },
      { status: 500 }
    );
  }
}
