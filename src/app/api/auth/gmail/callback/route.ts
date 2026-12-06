import { google } from "googleapis";
import { NextResponse } from "next/server";
import { getLatestGmailToken, upsertGmailToken } from "@/lib/db";
import { createOAuth2Client } from "@/lib/gmail";

function resolveAppBase(request: Request, url: URL): string {
  if (process.env.NEXT_PUBLIC_APP_URL?.trim()) {
    return process.env.NEXT_PUBLIC_APP_URL.trim().replace(/\/$/, "");
  }
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") || "https";
  if (forwardedHost) {
    return `${forwardedProto}://${forwardedHost}`.replace(/\/$/, "");
  }
  return `${url.protocol}//${url.host}`.replace(/\/$/, "");
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const errorParam = url.searchParams.get("error");
  const appBase = resolveAppBase(request, url);

  if (errorParam) {
    return NextResponse.redirect(`${appBase}/settings?gmail_error=${encodeURIComponent(errorParam)}`);
  }

  if (!code) {
    return NextResponse.redirect(`${appBase}/settings?gmail_error=missing_code`);
  }

  try {
    const client = createOAuth2Client();
    const { tokens } = await client.getToken(code);
    client.setCredentials(tokens);

    const oauth2 = google.oauth2({ version: "v2", auth: client });
    const profile = await oauth2.userinfo.get();
    const email = profile.data.email || "chithilatransport01@gmail.com";
    const existing = await getLatestGmailToken().catch(() => null);

    await upsertGmailToken({
      email,
      access_token: tokens.access_token || "",
      refresh_token:
        tokens.refresh_token ||
        (existing?.email === email ? existing.refresh_token : "") ||
        "",
      scope: tokens.scope || null,
      token_type: tokens.token_type || "Bearer",
      expiry_date: tokens.expiry_date || null,
    });

    return NextResponse.redirect(
      `${appBase}/settings?gmail_connected=${encodeURIComponent(email)}`
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "OAuth callback failed";
    return NextResponse.redirect(`${appBase}/settings?gmail_error=${encodeURIComponent(message)}`);
  }
}
