import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getGmailAuthUrl, isGmailOAuthConfigured } from "@/lib/gmail";

export async function GET() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  if (!isGmailOAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          "Google OAuth credentials (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI) are not configured yet.",
      },
      { status: 400 }
    );
  }

  const authUrl = getGmailAuthUrl();
  return NextResponse.redirect(authUrl);
}
