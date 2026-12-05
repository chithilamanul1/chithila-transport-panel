import crypto from "node:crypto";
import { cookies } from "next/headers";
import { findUserById, findUserByUsername, verifyPinHash } from "./db";
import { toPublicUser, type PublicPortalUser, type UserRole } from "./types";

export const SESSION_COOKIE_NAME = "chithila_session";

interface SessionPayload {
  sub: string;
  username: string;
  fullName: string;
  role: UserRole;
  assignedVehicle: string | null;
  exp: number;
}

function getAuthSecret(): string {
  return process.env.AUTH_SECRET || "dev-only-chithila-secret-change-in-production";
}

function signToken(payload: SessionPayload): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getAuthSecret())
    .update(body)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as SessionPayload;
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function authenticateUser(
  username: string,
  pin: string
): Promise<PublicPortalUser | null> {
  const cleanUser = username.trim().toLowerCase();
  const cleanPin = pin.trim();

  // Check environment-configured Admin account first
  const envAdminUser = (process.env.ADMIN_USERNAME || "admin").trim().toLowerCase();
  const envAdminPin = (process.env.ADMIN_PIN || "0000").trim();

  if (cleanUser === envAdminUser && cleanPin === envAdminPin) {
    return {
      id: "env-admin",
      username: envAdminUser,
      full_name: "Chithila Transport Admin",
      phone: null,
      role: "ADMIN",
      assigned_vehicle: null,
      is_active: true,
      created_at: new Date(0).toISOString(),
      updated_at: new Date(0).toISOString(),
    };
  }

  // Otherwise check DB (for separate Driver accounts & DB admins)
  const dbUser = await findUserByUsername(cleanUser);
  if (!dbUser || !dbUser.is_active) return null;
  if (!verifyPinHash(cleanPin, dbUser.pin_hash)) return null;

  return toPublicUser(dbUser);
}

export function createSessionCookieValue(user: PublicPortalUser): string {
  const payload: SessionPayload = {
    sub: user.id,
    username: user.username,
    fullName: user.full_name,
    role: user.role,
    assignedVehicle: user.assigned_vehicle,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 14, // 14 days
  };
  return signToken(payload);
}

export async function getSessionUser(): Promise<PublicPortalUser | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;

  const payload = verifyToken(raw);
  if (!payload) return null;

  if (payload.sub === "env-admin") {
    return {
      id: "env-admin",
      username: payload.username,
      full_name: payload.fullName,
      phone: null,
      role: "ADMIN",
      assigned_vehicle: null,
      is_active: true,
      created_at: new Date(0).toISOString(),
      updated_at: new Date(0).toISOString(),
    };
  }

  const dbUser = await findUserById(payload.sub);
  if (!dbUser || !dbUser.is_active) return null;
  return toPublicUser(dbUser);
}
