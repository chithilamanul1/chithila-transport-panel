import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { getMongoDb } from "./mongo";
import { getPgPool, markPgUnavailable } from "./pg";
import { getSupabaseAdmin } from "./supabase";
import type {
  AirforceDriverProfile,
  AirforcePassRecord,
  AuditChannel,
  AuditLogRecord,
  ClientProfile,
  CompanySettings,
  DocType,
  DriverBattaRecord,
  DriverDailyUploadRecord,
  GmailTokenRecord,
  HireStagedDoc,
  InvoicePayload,
  MailProvider,
  PODocumentRecord,
  PORequestRecord,
  POStatus,
  PaymentStatus,
  PendingActionRecord,
  PendingActionStatus,
  PortalUser,
  RefLookupBundle,
  SubmissionLogRecord,
  TripHireRecord,
  UserRole,
  WaMessageRecord,
  WhatsAppMessageLog,
  ReminderRecord,
  ReminderStatus,
  MemoryRecord,
  MemorySourceType,
  UserListRecord,
  UserListItemRecord,
  TaskBoardRecord,
  UserTaskRecord,
  KanbanColumnStatus,
  TaskPriority,
  FamilyMember,
  FamilyExpenseRecord,
  FamilyExpenseMonthlySummary,
  UserHabitRecord,
  HabitLogRecord,
  AutopilotRuleRecord,
  AutopilotTriggerType,
  UserTimetableRecord,
  TimetableSlot,
  TimetableCategory,
} from "./types";

interface LocalStore {
  users: PortalUser[];
  gmail_tokens: GmailTokenRecord[];
  po_requests: PORequestRecord[];
  po_documents: PODocumentRecord[];
  driver_daily_uploads: DriverDailyUploadRecord[];
  trip_hires: TripHireRecord[];
  company_settings: CompanySettings;
  whatsapp_messages: WhatsAppMessageLog[];
  submission_logs: SubmissionLogRecord[];
  client_profiles?: ClientProfile[];
  driver_batta_logs?: DriverBattaRecord[];
  airforce_passes?: AirforcePassRecord[];
  airforce_driver_profiles?: AirforceDriverProfile[];
  audit_logs?: AuditLogRecord[];
  wa_messages?: WaMessageRecord[];
  pending_actions?: PendingActionRecord[];
  reminders?: ReminderRecord[];
  memory_bubbles?: any[];
  memories?: MemoryRecord[];
  user_lists?: UserListRecord[];
  user_tasks?: UserTaskRecord[];
  task_boards?: TaskBoardRecord[];
  family_expenses?: FamilyExpenseRecord[];
  user_habits?: UserHabitRecord[];
  habit_logs?: HabitLogRecord[];
  autopilot_rules?: AutopilotRuleRecord[];
  user_timetables?: UserTimetableRecord[];
}

export const DEFAULT_CLIENT_PROFILES: ClientProfile[] = [
  {
    id: "advantis-fz",
    name: "Advantis Free Zone",
    bill_to: "ADVANTIS FREE ZONE\nIPZ\nKATUNAYAKE",
    ref_prefix: "H.F.Z",
    default_from: "ADVANTIS FREE ZONE",
    default_to: "KATUNAYAKE",
    contact_email: "advantis@hayleysfreezone.com",
    is_default: true,
    created_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "green-space",
    name: "Green Space Logistics",
    bill_to: "GREEN SPACE LOGISTICS (PVT) LTD\nCOLOMBO 15",
    ref_prefix: "G.S",
    default_from: "GREEN SPACE",
    default_to: "COLOMBO",
    contact_email: "ops@greenspace.lk",
    is_default: false,
    created_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "scanwell",
    name: "Scanwell Logistics",
    bill_to: "SCANWELL LOGISTICS (COLOMBO) (PVT) LTD\n67/1, HUDSON ROAD, COLOMBO 03",
    ref_prefix: "SCN",
    default_from: "COLOMBO",
    default_to: "BIA KATUNAYAKE",
    contact_email: "info@scanwell.com",
    is_default: false,
    created_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "elsteel",
    name: "Elsteel",
    bill_to: "ELSTEEL (PVT) LTD\nSPUR ROAD 2, E.P.Z\nKATUNAYAKE",
    ref_prefix: "ELS",
    default_from: "KATUNAYAKE EPZ",
    default_to: "COLOMBO PORT",
    contact_email: "logistics@elsteel.com",
    is_default: false,
    created_at: "2026-01-01T00:00:00.000Z",
  },
  {
    id: "cristal-malwatta",
    name: "Cristal Malwatta",
    bill_to: "CRISTAL LOGISTICS\nMALWATTA",
    ref_prefix: "CRS",
    default_from: "MALWATTA",
    default_to: "KATUNAYAKE",
    contact_email: "",
    is_default: false,
    created_at: "2026-01-01T00:00:00.000Z",
  },
];

export const DEFAULT_SETTINGS: CompanySettings = {
  id: "default",
  company_name: "CHITHILA TRANSPORT SERVICE",
  signatory_name: "Chithila Manul",
  signatory_title: "Owner",
  phone_primary: "011 225 4016 | 077 522 0563 (WhatsApp) | 078 522 0563",
  phone_secondary: "077 413 9621 | 072 413 9621 | 072 838 2638",
  company_email: "chithilatransport01@gmail.com",
  titan_email: process.env.TITAN_EMAIL || "",
  website_url: "https://chithilatransport.lk",
  office_address: "No. 20/A, Amuna Road, Seeduwa",
  logo_url: "/images/chithila-logo.png",
  accent_color: "#1d4ed8",
  include_doc_list_in_email: true,
  ai_enabled: true,
  openrouter_model: process.env.OPENROUTER_MODEL || "google/gemini-2.5-flash-lite",
  whatsapp_notify_numbers: "0775220563",
  invoice_cheque_payee: "V.H.L. Gunasekara",
  next_transport_ref_seq: 19,
  book_001_018_imported: false,
  evolution_api_url: process.env.EVOLUTION_API_URL || "https://evo.chithilatransport.lk",
  evolution_api_key: process.env.EVOLUTION_API_KEY || "chithila_secret_key_2026",
  evolution_instance_name: process.env.EVOLUTION_INSTANCE_NAME || "chithila-portal",
  evolution_enabled: process.env.EVOLUTION_ENABLED !== "false",
  weekly_backup_enabled: true,
  weekly_backup_email: "",
  aks_gps_enabled: false,
  aks_gps_api_url: "",
  aks_gps_api_key: "",
  aks_gps_account: "",
  aks_gps_device_mappings: "[]",
  gps_simulation_enabled: true,
  google_maps_api_key: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "AIzaSyBkdTDIPoj0FFmir_Aw3Vm16ZMbzZ5vwXw",
  discord_webhook_url: process.env.DISCORD_WEBHOOK_URL || "",
  discord_notifications_enabled: true,
  device_failure_alerts_enabled: true,
  updated_at: new Date().toISOString(),
};

export const MIN_TRANSPORT_REF_SEQ = 19;

export function hashPin(pin: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(pin, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPinHash(pin: string, storedHash: string): boolean {
  const [salt, key] = storedHash.split(":");
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(pin, salt, 64);
  const keyBuf = Buffer.from(key, "hex");
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function getDbFilePath(): string {
  const dataDir = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.DATA_DIR || "./data");
  return path.join(/*turbopackIgnore: true*/ dataDir, "portal-db.json");
}

let writeQueue = Promise.resolve();

async function readLocalStore(): Promise<LocalStore> {
  const filePath = getDbFilePath();
  try {
    const raw = await fs.readFile(filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<LocalStore>;
    return {
      users: parsed.users || [],
      gmail_tokens: parsed.gmail_tokens || [],
      po_requests: parsed.po_requests || [],
      po_documents: parsed.po_documents || [],
      driver_daily_uploads: parsed.driver_daily_uploads || [],
      trip_hires: parsed.trip_hires || [],
      company_settings: { ...DEFAULT_SETTINGS, ...(parsed.company_settings || {}) },
      whatsapp_messages: parsed.whatsapp_messages || [],
      submission_logs: parsed.submission_logs || [],
      client_profiles:
        parsed.client_profiles && parsed.client_profiles.length
          ? parsed.client_profiles
          : DEFAULT_CLIENT_PROFILES,
      driver_batta_logs: parsed.driver_batta_logs || [],
      airforce_passes: parsed.airforce_passes || [],
      airforce_driver_profiles: parsed.airforce_driver_profiles || [],
      audit_logs: parsed.audit_logs || [],
      wa_messages: parsed.wa_messages || [],
      pending_actions: parsed.pending_actions || [],
      reminders: parsed.reminders || [],
      memory_bubbles: parsed.memory_bubbles || [],
      memories: parsed.memories || [],
      user_lists: parsed.user_lists || [],
      user_tasks: parsed.user_tasks || [],
      task_boards: parsed.task_boards || [],
      family_expenses: parsed.family_expenses || [],
    };
  } catch {
    return {
      users: [],
      gmail_tokens: [],
      po_requests: [],
      po_documents: [],
      driver_daily_uploads: [],
      trip_hires: [],
      company_settings: { ...DEFAULT_SETTINGS },
      whatsapp_messages: [],
      submission_logs: [],
      client_profiles: DEFAULT_CLIENT_PROFILES,
      driver_batta_logs: [],
      airforce_passes: [],
      airforce_driver_profiles: [],
      audit_logs: [],
      wa_messages: [],
      pending_actions: [],
      reminders: [],
      memory_bubbles: [],
      memories: [],
      user_lists: [],
      user_tasks: [],
      task_boards: [],
      family_expenses: [],
    };
  }
}

async function mutateLocalStore<T>(fn: (store: LocalStore) => T | Promise<T>): Promise<T> {
  let result!: T;
  const task = writeQueue.then(async () => {
    const store = await readLocalStore();
    result = await fn(store);
    const filePath = getDbFilePath();
    await fs.mkdir(path.dirname(filePath), { recursive: true });
    await fs.writeFile(filePath, JSON.stringify(store, null, 2), "utf8");
  });
  writeQueue = task.catch(() => undefined);
  await task;
  return result;
}

async function writeLocalStore(store: LocalStore): Promise<void> {
  const filePath = getDbFilePath();
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  await fs.writeFile(filePath, JSON.stringify(store, null, 2), "utf8");
}

export function normalizeSearchQuery(raw: string): string {
  return raw
    .trim()
    .replace(/^po[\s:\-#]*/i, "")
    .trim()
    .toLowerCase();
}

export function normalizeTransportRefKey(raw?: string | null): string {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export function extractTransportRefNumber(raw?: string | null): number | null {
  const m = String(raw || "").trim().match(/(\d+)$/);
  if (!m) return null;
  const num = Number(m[1]);
  return Number.isFinite(num) && num > 0 && num < 100000 ? num : null;
}

export function doesTransportRefMatch(
  candidate: string | null | undefined,
  query: string
): boolean {
  const qRaw = query.trim();
  if (!qRaw || !candidate) return false;
  const qNorm = normalizeTransportRefKey(qRaw);
  const cNorm = normalizeTransportRefKey(candidate);
  if (!qNorm || !cNorm) return false;
  if (cNorm === qNorm) return true;

  // Numeric shorthand lookup e.g. "16" or "016" matches "H.F.Z - 016"
  if (/^\d{1,5}$/.test(qRaw)) {
    const qNum = Number(qRaw);
    const cNum = extractTransportRefNumber(candidate);
    if (cNum !== null && cNum === qNum) return true;
  }

  // Matches trailing prefix+digits ignoring dots/dashes e.g. "hfz 16" -> "HFZ016"
  const qAlphaNumMatch = qRaw.toUpperCase().replace(/[^A-Z0-9]/g, "").match(/^([A-Z]+)(\d+)$/);
  const cAlphaNumMatch = cNorm.match(/^([A-Z]+)(\d+)$/);
  if (
    qAlphaNumMatch &&
    cAlphaNumMatch &&
    qAlphaNumMatch[1] === cAlphaNumMatch[1] &&
    Number(qAlphaNumMatch[2]) === Number(cAlphaNumMatch[2])
  ) {
    return true;
  }

  return qNorm.length >= 3 && cNorm.includes(qNorm);
}

function normalizePgDate(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  return String(val ?? "");
}

function mapPgPoRow(row: Record<string, unknown>, docs: PODocumentRecord[] = []): PORequestRecord {
  return {
    ...(row as unknown as PORequestRecord),
    email_received_at: normalizePgDate(row.email_received_at),
    submitted_at: row.submitted_at ? normalizePgDate(row.submitted_at) : null,
    paid_at: row.paid_at ? normalizePgDate(row.paid_at) : null,
    invoice_amount:
      row.invoice_amount !== null && row.invoice_amount !== undefined
        ? Number(row.invoice_amount)
        : null,
    received_amount:
      row.received_amount !== null && row.received_amount !== undefined
        ? Number(row.received_amount)
        : null,
    deduction_notes: (row.deduction_notes as string) || null,
    payment_slip_no: (row.payment_slip_no as string) || null,
    client_name: (row.client_name as string) || null,
    client_profile_id: (row.client_profile_id as string) || null,
    deleted_at: row.deleted_at ? normalizePgDate(row.deleted_at) : null,
    payment_status:
      (row.payment_status as PORequestRecord["payment_status"]) || "UNBILLED",
    created_at: normalizePgDate(row.created_at),
    updated_at: normalizePgDate(row.updated_at),
    to_emails: Array.isArray(row.to_emails) ? (row.to_emails as string[]) : [],
    cc_emails: Array.isArray(row.cc_emails) ? (row.cc_emails as string[]) : [],
    documents: docs,
  };
}

// ============================================================================
// USERS / DRIVERS
// ============================================================================

export async function listUsers(role?: UserRole): Promise<PortalUser[]> {
  const mongo = await getMongoDb();
  if (mongo) {
    return mongo
      .collection<PortalUser>("users")
      .find(role ? { role } : {}, { projection: { _id: 0 } })
      .sort({ created_at: -1 })
      .toArray();
  }

  const pg = getPgPool();
  if (pg) {
    try {
      const res = role
        ? await pg.query("SELECT * FROM users WHERE role = $1 ORDER BY created_at DESC", [role])
        : await pg.query("SELECT * FROM users ORDER BY created_at DESC");
      return res.rows as PortalUser[];
    } catch (err) {
      console.warn("[Postgres] listUsers query failed, falling back to local store:", err);
    }
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    let query = supabase.from("users").select("*").order("created_at", { ascending: false });
    if (role) query = query.eq("role", role);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return (data || []) as PortalUser[];
  }

  const store = await readLocalStore();
  return store.users
    .filter((u) => (!role ? true : u.role === role))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

export async function findUserByUsername(username: string): Promise<PortalUser | null> {
  const clean = username.trim().toLowerCase();
  const mongo = await getMongoDb();
  if (mongo) {
    return (
      (await mongo
        .collection<PortalUser>("users")
        .findOne({ username: clean }, { projection: { _id: 0 } })) || null
    );
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query("SELECT * FROM users WHERE LOWER(username) = $1 LIMIT 1", [clean]);
    return (res.rows[0] as PortalUser) || null;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data } = await supabase
      .from("users")
      .select("*")
      .ilike("username", clean)
      .maybeSingle();
    return (data as PortalUser | null) || null;
  }

  const store = await readLocalStore();
  return store.users.find((u) => u.username.toLowerCase() === clean) || null;
}

export async function findUserById(id: string): Promise<PortalUser | null> {
  const mongo = await getMongoDb();
  if (mongo) {
    return (
      (await mongo
        .collection<PortalUser>("users")
        .findOne({ id }, { projection: { _id: 0 } })) || null
    );
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query("SELECT * FROM users WHERE id = $1 LIMIT 1", [id]);
    return (res.rows[0] as PortalUser) || null;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data } = await supabase.from("users").select("*").eq("id", id).maybeSingle();
    return (data as PortalUser | null) || null;
  }

  const store = await readLocalStore();
  return store.users.find((u) => u.id === id) || null;
}

export async function createDriverAccount(input: {
  username: string;
  full_name: string;
  phone?: string;
  assigned_vehicle?: string;
  pin: string;
}): Promise<PortalUser> {
  const now = new Date().toISOString();
  const record: PortalUser = {
    id: crypto.randomUUID(),
    username: input.username.trim().toLowerCase(),
    full_name: input.full_name.trim(),
    phone: input.phone?.trim() || null,
    role: "DRIVER",
    assigned_vehicle: input.assigned_vehicle?.trim().toUpperCase() || null,
    pin_hash: hashPin(input.pin),
    is_active: true,
    created_at: now,
    updated_at: now,
  };

  const mongo = await getMongoDb();
  if (mongo) {
    const exists = await mongo
      .collection<PortalUser>("users")
      .findOne({ username: record.username });
    if (exists) {
      throw new Error(`Driver username "${record.username}" already exists.`);
    }
    await mongo.collection<PortalUser>("users").insertOne({ ...record });
    return record;
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query(
      `INSERT INTO users (id, username, full_name, phone, role, assigned_vehicle, pin_hash, is_active, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
      [
        record.id,
        record.username,
        record.full_name,
        record.phone,
        record.role,
        record.assigned_vehicle,
        record.pin_hash,
        record.is_active,
        record.created_at,
        record.updated_at,
      ]
    );
    return res.rows[0] as PortalUser;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase.from("users").insert(record).select("*").single();
    if (error) throw new Error(error.message);
    return data as PortalUser;
  }

  return mutateLocalStore((store) => {
    if (store.users.some((u) => u.username.toLowerCase() === record.username)) {
      throw new Error(`Driver username "${record.username}" already exists.`);
    }
    store.users.push(record);
    return record;
  });
}

export async function updateDriverAccount(
  id: string,
  patch: {
    full_name?: string;
    phone?: string | null;
    assigned_vehicle?: string | null;
    is_active?: boolean;
    pin?: string;
  }
): Promise<PortalUser | null> {
  const now = new Date().toISOString();
  const existing = await findUserById(id);
  if (!existing) return null;

  const updatedFields = {
    full_name: patch.full_name !== undefined ? patch.full_name.trim() : existing.full_name,
    phone: patch.phone !== undefined ? patch.phone?.trim() || null : existing.phone,
    assigned_vehicle:
      patch.assigned_vehicle !== undefined
        ? patch.assigned_vehicle?.trim().toUpperCase() || null
        : existing.assigned_vehicle,
    is_active: patch.is_active !== undefined ? patch.is_active : existing.is_active,
    pin_hash: patch.pin ? hashPin(patch.pin) : existing.pin_hash,
    updated_at: now,
  };

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection<PortalUser>("users").updateOne({ id }, { $set: updatedFields });
    return (
      (await mongo
        .collection<PortalUser>("users")
        .findOne({ id }, { projection: { _id: 0 } })) || null
    );
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query(
      `UPDATE users SET full_name=$1, phone=$2, assigned_vehicle=$3, is_active=$4, pin_hash=$5, updated_at=$6
       WHERE id=$7 RETURNING *`,
      [
        updatedFields.full_name,
        updatedFields.phone,
        updatedFields.assigned_vehicle,
        updatedFields.is_active,
        updatedFields.pin_hash,
        updatedFields.updated_at,
        id,
      ]
    );
    return (res.rows[0] as PortalUser) || null;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("users")
      .update(updatedFields)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as PortalUser | null) || null;
  }

  return mutateLocalStore((store) => {
    const idx = store.users.findIndex((u) => u.id === id);
    if (idx === -1) return null;
    store.users[idx] = { ...store.users[idx], ...updatedFields };
    return store.users[idx];
  });
}

export async function deleteDriverAccount(id: string): Promise<boolean> {
  const mongo = await getMongoDb();
  if (mongo) {
    const res = await mongo.collection("users").deleteOne({ id, role: "DRIVER" });
    return res.deletedCount > 0;
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query("DELETE FROM users WHERE id=$1 AND role='DRIVER'", [id]);
    return (res.rowCount || 0) > 0;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { error } = await supabase.from("users").delete().eq("id", id).eq("role", "DRIVER");
    if (error) throw new Error(error.message);
    return true;
  }

  return mutateLocalStore((store) => {
    const before = store.users.length;
    store.users = store.users.filter((u) => !(u.id === id && u.role === "DRIVER"));
    return store.users.length < before;
  });
}

// ============================================================================
// GMAIL TOKENS
// ============================================================================

export async function getLatestGmailToken(): Promise<GmailTokenRecord | null> {
  const mongo = await getMongoDb();
  if (mongo) {
    return (
      (await mongo
        .collection<GmailTokenRecord>("gmail_tokens")
        .find({}, { projection: { _id: 0 } })
        .sort({ updated_at: -1 })
        .limit(1)
        .next()) || null
    );
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query("SELECT * FROM gmail_tokens ORDER BY updated_at DESC LIMIT 1");
    return (res.rows[0] as GmailTokenRecord) || null;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data } = await supabase
      .from("gmail_tokens")
      .select("*")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    return (data as GmailTokenRecord | null) || null;
  }

  const store = await readLocalStore();
  return (
    store.gmail_tokens.sort((a, b) => b.updated_at.localeCompare(a.updated_at))[0] || null
  );
}

export async function upsertGmailToken(token: {
  email: string;
  access_token: string;
  refresh_token: string;
  scope?: string | null;
  token_type?: string;
  expiry_date?: number | null;
}): Promise<GmailTokenRecord> {
  const now = new Date().toISOString();

  const mongo = await getMongoDb();
  if (mongo) {
    const existing = await mongo
      .collection<GmailTokenRecord>("gmail_tokens")
      .findOne({ email: token.email }, { projection: { _id: 0 } });
    const record: GmailTokenRecord = {
      id: existing?.id || crypto.randomUUID(),
      email: token.email,
      access_token: token.access_token,
      refresh_token: token.refresh_token || existing?.refresh_token || "",
      scope: token.scope ?? null,
      token_type: token.token_type || "Bearer",
      expiry_date: token.expiry_date ?? null,
      created_at: existing?.created_at || now,
      updated_at: now,
    };
    await mongo
      .collection<GmailTokenRecord>("gmail_tokens")
      .updateOne({ email: token.email }, { $set: record }, { upsert: true });
    return record;
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query(
      `INSERT INTO gmail_tokens (email, access_token, refresh_token, scope, token_type, expiry_date, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (email) DO UPDATE SET
         access_token = EXCLUDED.access_token,
         refresh_token = COALESCE(NULLIF(EXCLUDED.refresh_token, ''), gmail_tokens.refresh_token),
         scope = EXCLUDED.scope,
         token_type = EXCLUDED.token_type,
         expiry_date = EXCLUDED.expiry_date,
         updated_at = EXCLUDED.updated_at
       RETURNING *`,
      [
        token.email,
        token.access_token,
        token.refresh_token,
        token.scope ?? null,
        token.token_type || "Bearer",
        token.expiry_date ?? null,
        now,
      ]
    );
    return res.rows[0] as GmailTokenRecord;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("gmail_tokens")
      .upsert(
        {
          email: token.email,
          access_token: token.access_token,
          refresh_token: token.refresh_token,
          scope: token.scope ?? null,
          token_type: token.token_type || "Bearer",
          expiry_date: token.expiry_date ?? null,
          updated_at: now,
        },
        { onConflict: "email" }
      )
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data as GmailTokenRecord;
  }

  return mutateLocalStore((store) => {
    const existingIdx = store.gmail_tokens.findIndex((t) => t.email === token.email);
    const record: GmailTokenRecord = {
      id: existingIdx >= 0 ? store.gmail_tokens[existingIdx].id : crypto.randomUUID(),
      email: token.email,
      access_token: token.access_token,
      refresh_token:
        token.refresh_token ||
        (existingIdx >= 0 ? store.gmail_tokens[existingIdx].refresh_token : ""),
      scope: token.scope ?? null,
      token_type: token.token_type || "Bearer",
      expiry_date: token.expiry_date ?? null,
      created_at: existingIdx >= 0 ? store.gmail_tokens[existingIdx].created_at : now,
      updated_at: now,
    };
    if (existingIdx >= 0) store.gmail_tokens[existingIdx] = record;
    else store.gmail_tokens.push(record);
    return record;
  });
}

// ============================================================================
// PO REQUESTS & DOCUMENTS
// ============================================================================

export async function listPORequests(params?: {
  status?: POStatus | "OPEN" | "ALL";
  search?: string;
  vehicle?: string;
  includeDeleted?: boolean;
  onlyDeleted?: boolean;
}): Promise<PORequestRecord[]> {
  let items: PORequestRecord[] = [];
  const mongo = await getMongoDb();

  if (mongo) {
    const [pos, docs] = await Promise.all([
      mongo
        .collection<PORequestRecord>("po_requests")
        .find({}, { projection: { _id: 0 } })
        .sort({ reminder_count: -1, email_received_at: -1 })
        .toArray(),
      mongo
        .collection<PODocumentRecord>("po_documents")
        .find({}, { projection: { _id: 0 } })
        .sort({ created_at: 1 })
        .toArray(),
    ]);
    const docsByPo = new Map<string, PODocumentRecord[]>();
    for (const d of docs) {
      const list = docsByPo.get(d.po_request_id) || [];
      list.push(d);
      docsByPo.set(d.po_request_id, list);
    }
    items = pos.map((po) => ({ ...po, documents: docsByPo.get(po.id) || [] }));
  } else {
    const pg = getPgPool();
    if (pg) {
      try {
        const [posRes, docsRes] = await Promise.all([
          pg.query(
            "SELECT * FROM po_requests ORDER BY reminder_count DESC, email_received_at DESC"
          ),
          pg.query("SELECT * FROM po_documents ORDER BY created_at ASC"),
        ]);
        const docsByPo = new Map<string, PODocumentRecord[]>();
        for (const d of docsRes.rows as PODocumentRecord[]) {
          const list = docsByPo.get(d.po_request_id) || [];
          list.push(d);
          docsByPo.set(d.po_request_id, list);
        }
        items = posRes.rows.map((r) => mapPgPoRow(r, docsByPo.get(String(r.id)) || []));
      } catch (err) {
        console.warn("[Postgres] listPORequests error, falling back to local store:", (err as Error)?.message);
      }
    } else {
      const supabase = getSupabaseAdmin();
      if (supabase) {
        const { data: pos, error } = await supabase
          .from("po_requests")
          .select("*")
          .order("reminder_count", { ascending: false })
          .order("email_received_at", { ascending: false });
        if (error) throw new Error(error.message);

        const { data: docs } = await supabase
          .from("po_documents")
          .select("*")
          .order("created_at", { ascending: true });

        const docsByPo = new Map<string, PODocumentRecord[]>();
        for (const doc of (docs || []) as PODocumentRecord[]) {
          const list = docsByPo.get(doc.po_request_id) || [];
          list.push(doc);
          docsByPo.set(doc.po_request_id, list);
        }

        items = ((pos || []) as PORequestRecord[]).map((po) => ({
          ...po,
          documents: docsByPo.get(po.id) || [],
        }));
      } else {
        const store = await readLocalStore();
        items = store.po_requests
          .map((po) => ({
            ...po,
            documents: store.po_documents.filter((d) => d.po_request_id === po.id),
          }))
          .sort((a, b) => {
            if (b.reminder_count !== a.reminder_count) {
              return b.reminder_count - a.reminder_count;
            }
            return b.email_received_at.localeCompare(a.email_received_at);
          });
      }
    }
  }

  if (params?.onlyDeleted) {
    items = items.filter((p) => Boolean(p.deleted_at));
  } else if (!params?.includeDeleted) {
    items = items.filter((p) => !p.deleted_at);
  }

  if (params?.status && params.status !== "ALL") {
    if (params.status === "OPEN") {
      items = items.filter((p) => p.status !== "SUBMITTED");
    } else {
      items = items.filter((p) => p.status === params.status);
    }
  }

  if (params?.vehicle?.trim()) {
    const v = params.vehicle.trim().toLowerCase();
    items = items.filter((p) => p.vehicle_no.toLowerCase().includes(v));
  }

  if (params?.search?.trim()) {
    const rawSearch = params.search.trim();
    const q = normalizeSearchQuery(rawSearch);
    if (q) {
      items = items.filter(
        (p) =>
          p.po_number.toLowerCase().includes(q) ||
          p.vehicle_no.toLowerCase().includes(q) ||
          p.ref_no.toLowerCase().includes(q) ||
          p.cusdec_no.toLowerCase().includes(q) ||
          p.seal_no.toLowerCase().includes(q) ||
          (p.invoice_number || "").toLowerCase().includes(q) ||
          doesTransportRefMatch(p.transport_ref_no, rawSearch) ||
          doesTransportRefMatch(p.invoice_data?.transport_ref_no, rawSearch)
      );
    }
  }

  return items;
}

export async function getPORequestById(id: string): Promise<PORequestRecord | null> {
  const mongo = await getMongoDb();
  if (mongo) {
    const po = await mongo
      .collection<PORequestRecord>("po_requests")
      .findOne({ id }, { projection: { _id: 0 } });
    if (!po) return null;
    const docs = await mongo
      .collection<PODocumentRecord>("po_documents")
      .find({ po_request_id: id }, { projection: { _id: 0 } })
      .sort({ created_at: 1 })
      .toArray();
    return { ...po, documents: docs };
  }

  const pg = getPgPool();
  if (pg) {
    const [poRes, docsRes] = await Promise.all([
      pg.query("SELECT * FROM po_requests WHERE id=$1 LIMIT 1", [id]),
      pg.query("SELECT * FROM po_documents WHERE po_request_id=$1 ORDER BY created_at ASC", [
        id,
      ]),
    ]);
    if (!poRes.rows[0]) return null;
    return mapPgPoRow(poRes.rows[0], docsRes.rows as PODocumentRecord[]);
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data: po } = await supabase.from("po_requests").select("*").eq("id", id).maybeSingle();
    if (!po) return null;
    const { data: docs } = await supabase
      .from("po_documents")
      .select("*")
      .eq("po_request_id", id)
      .order("created_at", { ascending: true });
    return {
      ...(po as PORequestRecord),
      documents: (docs || []) as PODocumentRecord[],
    };
  }

  const store = await readLocalStore();
  const po = store.po_requests.find((p) => p.id === id);
  if (!po) return null;
  return {
    ...po,
    documents: store.po_documents.filter((d) => d.po_request_id === id),
  };
}

export async function getPORequestByNumber(poNumber: string): Promise<PORequestRecord | null> {
  const clean = poNumber.trim();
  const mongo = await getMongoDb();
  if (mongo) {
    const po = await mongo
      .collection<PORequestRecord>("po_requests")
      .findOne({ po_number: clean }, { projection: { _id: 0 } });
    if (!po) return null;
    const docs = await mongo
      .collection<PODocumentRecord>("po_documents")
      .find({ po_request_id: po.id }, { projection: { _id: 0 } })
      .sort({ created_at: 1 })
      .toArray();
    return { ...po, documents: docs };
  }

  const pg = getPgPool();
  if (pg) {
    try {
      const poRes = await pg.query("SELECT * FROM po_requests WHERE po_number=$1 LIMIT 1", [clean]);
      if (poRes.rows[0]) {
        const docsRes = await pg.query(
          "SELECT * FROM po_documents WHERE po_request_id=$1 ORDER BY created_at ASC",
          [poRes.rows[0].id]
        );
        return mapPgPoRow(poRes.rows[0], docsRes.rows as PODocumentRecord[]);
      }
    } catch (err) {
      console.warn("[Postgres] getPORequestByNumber error, falling back to local store:", (err as Error)?.message);
    }
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data: po } = await supabase
      .from("po_requests")
      .select("*")
      .eq("po_number", clean)
      .maybeSingle();
    if (!po) return null;
    const { data: docs } = await supabase
      .from("po_documents")
      .select("*")
      .eq("po_request_id", po.id)
      .order("created_at", { ascending: true });
    return {
      ...(po as PORequestRecord),
      documents: (docs || []) as PODocumentRecord[],
    };
  }

  const store = await readLocalStore();
  const po = store.po_requests.find((p) => p.po_number === clean);
  if (!po) return null;
  return {
    ...po,
    documents: store.po_documents.filter((d) => d.po_request_id === po.id),
  };
}

export interface UpsertPOInput {
  po_number: string;
  vendor: string;
  ref_no: string;
  cusdec_no: string;
  cusdec_close_on: string;
  vehicle_no: string;
  container_no: string;
  vehicle_size: string;
  seal_no: string;
  mail_provider: MailProvider;
  gmail_message_id: string | null;
  gmail_thread_id: string | null;
  rfc_message_id: string | null;
  email_subject: string;
  from_email: string;
  to_emails: string[];
  cc_emails: string[];
  email_received_at: string;
  is_reminder?: boolean;
}

export async function upsertPORequestFromEmail(input: UpsertPOInput): Promise<{
  record: PORequestRecord;
  action: "inserted" | "updated_reminder" | "skipped";
}> {
  const existing = await getPORequestByNumber(input.po_number);
  const now = new Date().toISOString();

  if (existing) {
    const isNewerEmail =
      new Date(input.email_received_at).getTime() >
      new Date(existing.email_received_at).getTime();

    const sameMessage =
      (input.gmail_message_id && input.gmail_message_id === existing.gmail_message_id) ||
      (input.rfc_message_id && input.rfc_message_id === existing.rfc_message_id);

    const needsEmailEnrichment =
      !existing.from_email &&
      !existing.gmail_message_id &&
      Boolean(input.from_email || input.gmail_message_id || input.rfc_message_id);

    if (sameMessage || (!isNewerEmail && !input.is_reminder && !needsEmailEnrichment)) {
      return { record: existing, action: "skipped" };
    }

    const reminderBump =
      !needsEmailEnrichment && (input.is_reminder || isNewerEmail)
        ? existing.reminder_count + 1
        : input.is_reminder
          ? Math.max(1, existing.reminder_count)
          : existing.reminder_count;
    const patch = {
      vendor: existing.vendor || input.vendor || "CHITHILA TRANSPORT",
      ref_no: existing.ref_no || input.ref_no || "",
      cusdec_no: existing.cusdec_no || input.cusdec_no || "",
      cusdec_close_on: existing.cusdec_close_on || input.cusdec_close_on || "",
      vehicle_no: existing.vehicle_no || input.vehicle_no || "",
      container_no: existing.container_no || input.container_no || "",
      vehicle_size: existing.vehicle_size || input.vehicle_size || "",
      seal_no: existing.seal_no || input.seal_no || "",
      mail_provider: input.mail_provider,
      gmail_message_id: input.gmail_message_id || existing.gmail_message_id,
      gmail_thread_id: input.gmail_thread_id || existing.gmail_thread_id,
      rfc_message_id: input.rfc_message_id || existing.rfc_message_id,
      email_subject:
        !existing.email_subject || existing.email_subject.startsWith("Manual PO")
          ? input.email_subject || existing.email_subject
          : existing.email_subject,
      from_email: input.from_email || existing.from_email,
      to_emails: input.to_emails.length ? input.to_emails : existing.to_emails,
      cc_emails: input.cc_emails.length ? input.cc_emails : existing.cc_emails,
      email_received_at:
        needsEmailEnrichment || isNewerEmail ? input.email_received_at : existing.email_received_at,
      reminder_count: reminderBump,
      updated_at: now,
    };

    const mongo = await getMongoDb();
    if (mongo) {
      await mongo
        .collection<PORequestRecord>("po_requests")
        .updateOne({ id: existing.id }, { $set: patch });
      const updated = (await getPORequestById(existing.id))!;
      return { record: updated, action: needsEmailEnrichment ? "inserted" : "updated_reminder" };
    }

    const pg = getPgPool();
    if (pg) {
      await pg.query(
        `UPDATE po_requests SET vendor=$1, ref_no=$2, cusdec_no=$3, cusdec_close_on=$4, vehicle_no=$5,
         container_no=$6, vehicle_size=$7, seal_no=$8, mail_provider=$9, gmail_message_id=$10,
         gmail_thread_id=$11, rfc_message_id=$12, email_subject=$13, from_email=$14, to_emails=$15::jsonb,
         cc_emails=$16::jsonb, email_received_at=$17, reminder_count=$18, updated_at=$19 WHERE id=$20`,
        [
          patch.vendor,
          patch.ref_no,
          patch.cusdec_no,
          patch.cusdec_close_on,
          patch.vehicle_no,
          patch.container_no,
          patch.vehicle_size,
          patch.seal_no,
          patch.mail_provider,
          patch.gmail_message_id,
          patch.gmail_thread_id,
          patch.rfc_message_id,
          patch.email_subject,
          patch.from_email,
          JSON.stringify(patch.to_emails),
          JSON.stringify(patch.cc_emails),
          patch.email_received_at,
          patch.reminder_count,
          patch.updated_at,
          existing.id,
        ]
      );
      const updated = (await getPORequestById(existing.id))!;
      return { record: updated, action: needsEmailEnrichment ? "inserted" : "updated_reminder" };
    }

    const supabase = getSupabaseAdmin();
    if (supabase) {
      const { error } = await supabase
        .from("po_requests")
        .update(patch)
        .eq("id", existing.id);
      if (error) throw new Error(error.message);
      const updated = (await getPORequestById(existing.id))!;
      return { record: updated, action: needsEmailEnrichment ? "inserted" : "updated_reminder" };
    }

    const updated = await mutateLocalStore((store) => {
      const idx = store.po_requests.findIndex((p) => p.id === existing.id);
      store.po_requests[idx] = { ...store.po_requests[idx], ...patch };
      return {
        ...store.po_requests[idx],
        documents: store.po_documents.filter((d) => d.po_request_id === existing.id),
      };
    });
    return { record: updated, action: needsEmailEnrichment ? "inserted" : "updated_reminder" };
  }

  const record: PORequestRecord = {
    id: crypto.randomUUID(),
    po_number: input.po_number.trim(),
    vendor: input.vendor || "CHITHILA TRANSPORT",
    ref_no: input.ref_no || "",
    cusdec_no: input.cusdec_no || "",
    cusdec_close_on: input.cusdec_close_on || "",
    vehicle_no: input.vehicle_no || "",
    container_no: input.container_no || "",
    vehicle_size: input.vehicle_size || "",
    seal_no: input.seal_no || "",
    mail_provider: input.mail_provider,
    gmail_message_id: input.gmail_message_id,
    gmail_thread_id: input.gmail_thread_id,
    rfc_message_id: input.rfc_message_id,
    email_subject: input.email_subject,
    from_email: input.from_email,
    to_emails: input.to_emails,
    cc_emails: input.cc_emails,
    email_received_at: input.email_received_at,
    reminder_count: input.is_reminder ? 1 : 0,
    status: "PENDING",
    zip_url: null,
    zip_filename: null,
    submitted_at: null,
    submitted_by: null,
    notes: null,
    created_at: now,
    updated_at: now,
  };

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection<PORequestRecord>("po_requests").insertOne({ ...record });
    return { record, action: "inserted" };
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query(
      `INSERT INTO po_requests (id, po_number, vendor, ref_no, cusdec_no, cusdec_close_on, vehicle_no, container_no,
        vehicle_size, seal_no, mail_provider, gmail_message_id, gmail_thread_id, rfc_message_id, email_subject,
        from_email, to_emails, cc_emails, email_received_at, reminder_count, status, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18::jsonb,$19,$20,$21,$22,$23)
       RETURNING *`,
      [
        record.id,
        record.po_number,
        record.vendor,
        record.ref_no,
        record.cusdec_no,
        record.cusdec_close_on,
        record.vehicle_no,
        record.container_no,
        record.vehicle_size,
        record.seal_no,
        record.mail_provider,
        record.gmail_message_id,
        record.gmail_thread_id,
        record.rfc_message_id,
        record.email_subject,
        record.from_email,
        JSON.stringify(record.to_emails),
        JSON.stringify(record.cc_emails),
        record.email_received_at,
        record.reminder_count,
        record.status,
        record.created_at,
        record.updated_at,
      ]
    );
    return { record: mapPgPoRow(res.rows[0]), action: "inserted" };
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase.from("po_requests").insert(record).select("*").single();
    if (error) throw new Error(error.message);
    return { record: data as PORequestRecord, action: "inserted" };
  }

  await mutateLocalStore((store) => {
    store.po_requests.push(record);
  });
  return { record, action: "inserted" };
}

export async function addPODocument(input: {
  po_request_id: string;
  doc_type: DocType;
  custom_label?: string | null;
  file_name: string;
  mime_type: string;
  file_size: number;
  storage_path: string;
  file_url: string;
  source: "DRIVER_PORTAL" | "ADMIN_PORTAL" | "WHATSAPP";
  uploaded_by_id?: string | null;
  uploaded_by_name: string;
  notes?: string;
}): Promise<PODocumentRecord> {
  const now = new Date().toISOString();
  const doc: PODocumentRecord = {
    id: crypto.randomUUID(),
    po_request_id: input.po_request_id,
    doc_type: input.doc_type,
    custom_label: input.custom_label || null,
    file_name: input.file_name,
    mime_type: input.mime_type,
    file_size: input.file_size,
    storage_path: input.storage_path,
    file_url: input.file_url,
    source: input.source,
    uploaded_by_id: input.uploaded_by_id || null,
    uploaded_by_name: input.uploaded_by_name,
    created_at: now,
  };

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection<PODocumentRecord>("po_documents").insertOne({ ...doc });
    const po = await mongo
      .collection<PORequestRecord>("po_requests")
      .findOne({ id: input.po_request_id });
    if (po) {
      const updatePatch: Partial<PORequestRecord> = { updated_at: now };
      if (po.status === "PENDING") updatePatch.status = "DOCS_STAGED";
      if (input.notes?.trim()) updatePatch.notes = input.notes.trim();
      await mongo
        .collection<PORequestRecord>("po_requests")
        .updateOne({ id: input.po_request_id }, { $set: updatePatch });
    }
    return doc;
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query(
      `INSERT INTO po_documents (id, po_request_id, doc_type, custom_label, file_name, mime_type, file_size,
        storage_path, file_url, source, uploaded_by_id, uploaded_by_name, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [
        doc.id,
        doc.po_request_id,
        doc.doc_type,
        doc.custom_label,
        doc.file_name,
        doc.mime_type,
        doc.file_size,
        doc.storage_path,
        doc.file_url,
        doc.source,
        doc.uploaded_by_id,
        doc.uploaded_by_name,
        doc.created_at,
      ]
    );

    await pg.query(
      `UPDATE po_requests
       SET status = CASE WHEN status = 'PENDING' THEN 'DOCS_STAGED' ELSE status END,
           notes = COALESCE(NULLIF($1, ''), notes),
           updated_at = $2
       WHERE id = $3`,
      [input.notes?.trim() || "", now, input.po_request_id]
    );
    return res.rows[0] as PODocumentRecord;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase.from("po_documents").insert(doc).select("*").single();
    if (error) throw new Error(error.message);

    const { data: currentPo } = await supabase
      .from("po_requests")
      .select("status, notes")
      .eq("id", input.po_request_id)
      .single();

    if (currentPo && currentPo.status === "PENDING") {
      await supabase
        .from("po_requests")
        .update({
          status: "DOCS_STAGED",
          notes: input.notes?.trim() || currentPo.notes,
          updated_at: now,
        })
        .eq("id", input.po_request_id);
    } else if (input.notes?.trim()) {
      await supabase
        .from("po_requests")
        .update({ notes: input.notes.trim(), updated_at: now })
        .eq("id", input.po_request_id);
    }

    return data as PODocumentRecord;
  }

  return mutateLocalStore((store) => {
    store.po_documents.push(doc);
    const idx = store.po_requests.findIndex((p) => p.id === input.po_request_id);
    if (idx >= 0) {
      if (store.po_requests[idx].status === "PENDING") {
        store.po_requests[idx].status = "DOCS_STAGED";
      }
      if (input.notes?.trim()) {
        store.po_requests[idx].notes = input.notes.trim();
      }
      store.po_requests[idx].updated_at = now;
    }
    return doc;
  });
}

export async function removePODocument(docId: string): Promise<PODocumentRecord | null> {
  const mongo = await getMongoDb();
  if (mongo) {
    const doc = await mongo
      .collection<PODocumentRecord>("po_documents")
      .findOne({ id: docId }, { projection: { _id: 0 } });
    if (!doc) return null;
    await mongo.collection("po_documents").deleteOne({ id: docId });
    const count = await mongo
      .collection("po_documents")
      .countDocuments({ po_request_id: doc.po_request_id });
    if (count === 0) {
      await mongo
        .collection("po_requests")
        .updateOne(
          { id: doc.po_request_id, status: "DOCS_STAGED" },
          { $set: { status: "PENDING", updated_at: new Date().toISOString() } }
        );
    }
    return doc;
  }

  const pg = getPgPool();
  if (pg) {
    const existing = await pg.query("SELECT * FROM po_documents WHERE id=$1 LIMIT 1", [docId]);
    if (!existing.rows[0]) return null;
    const doc = existing.rows[0] as PODocumentRecord;
    await pg.query("DELETE FROM po_documents WHERE id=$1", [docId]);
    const countRes = await pg.query(
      "SELECT COUNT(*)::int AS cnt FROM po_documents WHERE po_request_id=$1",
      [doc.po_request_id]
    );
    if ((countRes.rows[0]?.cnt || 0) === 0) {
      await pg.query(
        "UPDATE po_requests SET status='PENDING', updated_at=$1 WHERE id=$2 AND status='DOCS_STAGED'",
        [new Date().toISOString(), doc.po_request_id]
      );
    }
    return doc;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data: doc } = await supabase
      .from("po_documents")
      .select("*")
      .eq("id", docId)
      .maybeSingle();
    if (!doc) return null;
    await supabase.from("po_documents").delete().eq("id", docId);

    const { count } = await supabase
      .from("po_documents")
      .select("*", { count: "exact", head: true })
      .eq("po_request_id", doc.po_request_id);

    if ((count || 0) === 0) {
      await supabase
        .from("po_requests")
        .update({ status: "PENDING", updated_at: new Date().toISOString() })
        .eq("id", doc.po_request_id)
        .eq("status", "DOCS_STAGED");
    }
    return doc as PODocumentRecord;
  }

  return mutateLocalStore((store) => {
    const idx = store.po_documents.findIndex((d) => d.id === docId);
    if (idx === -1) return null;
    const [removed] = store.po_documents.splice(idx, 1);
    const remaining = store.po_documents.filter(
      (d) => d.po_request_id === removed.po_request_id
    );
    if (remaining.length === 0) {
      const poIdx = store.po_requests.findIndex((p) => p.id === removed.po_request_id);
      if (poIdx >= 0 && store.po_requests[poIdx].status === "DOCS_STAGED") {
        store.po_requests[poIdx].status = "PENDING";
        store.po_requests[poIdx].updated_at = new Date().toISOString();
      }
    }
    return removed;
  });
}

export async function updatePOStatus(
  poId: string,
  patch: {
    status: POStatus;
    zip_url?: string | null;
    zip_filename?: string | null;
    submitted_at?: string | null;
    submitted_by?: string | null;
    notes?: string | null;
  }
): Promise<PORequestRecord | null> {
  const now = new Date().toISOString();

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo
      .collection("po_requests")
      .updateOne({ id: poId }, { $set: { ...patch, updated_at: now } });
    return getPORequestById(poId);
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query(
      `UPDATE po_requests SET status=$1, zip_url=COALESCE($2, zip_url), zip_filename=COALESCE($3, zip_filename),
       submitted_at=COALESCE($4, submitted_at), submitted_by=COALESCE($5, submitted_by), notes=COALESCE($6, notes),
       updated_at=$7 WHERE id=$8 RETURNING id`,
      [
        patch.status,
        patch.zip_url ?? null,
        patch.zip_filename ?? null,
        patch.submitted_at ?? null,
        patch.submitted_by ?? null,
        patch.notes ?? null,
        now,
        poId,
      ]
    );
    return res.rows[0] ? getPORequestById(poId) : null;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("po_requests")
      .update({ ...patch, updated_at: now })
      .eq("id", poId)
      .select("id")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? getPORequestById(poId) : null;
  }

  return mutateLocalStore((store) => {
    const idx = store.po_requests.findIndex((p) => p.id === poId);
    if (idx === -1) return null;
    store.po_requests[idx] = {
      ...store.po_requests[idx],
      ...patch,
      updated_at: now,
    };
    return {
      ...store.po_requests[idx],
      documents: store.po_documents.filter((d) => d.po_request_id === poId),
    };
  });
}

export interface CreateManualPOInput {
  po_number: string;
  vendor?: string;
  ref_no?: string;
  cusdec_no?: string;
  cusdec_close_on?: string;
  vehicle_no?: string;
  container_no?: string;
  vehicle_size?: string;
  seal_no?: string;
  notes?: string | null;
  from_email?: string;
  to_emails?: string[];
  cc_emails?: string[];
  email_subject?: string;
  invoice_number?: string | null;
  invoice_amount?: number | null;
  payment_status?: "UNBILLED" | "INVOICED" | "PAID";
  transport_ref_no?: string | null;
}

export async function createManualPORequest(
  input: CreateManualPOInput
): Promise<PORequestRecord> {
  const cleanPo = input.po_number.trim().replace(/^po[\s.:#-]*/i, "").trim();
  if (!cleanPo) {
    throw new Error("PO number is required.");
  }

  const existing = await getPORequestByNumber(cleanPo);
  if (existing) {
    throw new Error(`PO ${cleanPo} already exists.`);
  }

  const now = new Date().toISOString();
  const paymentStatus: PORequestRecord["payment_status"] =
    input.payment_status ||
    (input.invoice_number?.trim() || (input.invoice_amount ?? 0) > 0 ? "INVOICED" : "UNBILLED");

  const record: PORequestRecord = {
    id: crypto.randomUUID(),
    po_number: cleanPo,
    vendor: input.vendor?.trim() || "CHITHILA TRANSPORT",
    ref_no: input.ref_no?.trim() || "",
    cusdec_no: input.cusdec_no?.trim() || "",
    cusdec_close_on: input.cusdec_close_on?.trim() || "",
    vehicle_no: input.vehicle_no?.trim().toUpperCase() || "",
    container_no: input.container_no?.trim() || "",
    vehicle_size: input.vehicle_size?.trim() || "",
    seal_no: input.seal_no?.trim() || "",
    mail_provider: "manual",
    gmail_message_id: null,
    gmail_thread_id: null,
    rfc_message_id: null,
    email_subject: input.email_subject?.trim() || `Manual PO Entry - PO ${cleanPo}`,
    from_email: input.from_email?.trim() || "",
    to_emails: input.to_emails || [],
    cc_emails: input.cc_emails || [],
    email_received_at: now,
    reminder_count: 0,
    status: "PENDING",
    zip_url: null,
    zip_filename: null,
    submitted_at: null,
    submitted_by: null,
    notes: input.notes?.trim() || null,
    invoice_number: input.invoice_number?.trim() || null,
    invoice_amount:
      input.invoice_amount !== undefined && input.invoice_amount !== null && !Number.isNaN(input.invoice_amount)
        ? Number(input.invoice_amount)
        : null,
    payment_status: paymentStatus,
    paid_at: paymentStatus === "PAID" ? now : null,
    transport_ref_no: input.transport_ref_no?.trim() || null,
    created_at: now,
    updated_at: now,
  };

  if (record.transport_ref_no) {
    await advanceTransportRefIfUsed(record.transport_ref_no).catch(() => undefined);
  }

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection<PORequestRecord>("po_requests").insertOne({ ...record });
    return { ...record, documents: [] };
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query(
      `INSERT INTO po_requests (id, po_number, vendor, ref_no, cusdec_no, cusdec_close_on, vehicle_no, container_no,
        vehicle_size, seal_no, mail_provider, gmail_message_id, gmail_thread_id, rfc_message_id, email_subject,
        from_email, to_emails, cc_emails, email_received_at, reminder_count, status, notes,
        invoice_number, invoice_amount, payment_status, paid_at, transport_ref_no, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18::jsonb,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29)
       RETURNING *`,
      [
        record.id,
        record.po_number,
        record.vendor,
        record.ref_no,
        record.cusdec_no,
        record.cusdec_close_on,
        record.vehicle_no,
        record.container_no,
        record.vehicle_size,
        record.seal_no,
        record.mail_provider,
        record.gmail_message_id,
        record.gmail_thread_id,
        record.rfc_message_id,
        record.email_subject,
        record.from_email,
        JSON.stringify(record.to_emails),
        JSON.stringify(record.cc_emails),
        record.email_received_at,
        record.reminder_count,
        record.status,
        record.notes,
        record.invoice_number,
        record.invoice_amount,
        record.payment_status,
        record.paid_at,
        record.transport_ref_no ?? null,
        record.created_at,
        record.updated_at,
      ]
    );
    return mapPgPoRow(res.rows[0], []);
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase.from("po_requests").insert(record).select("*").single();
    if (error) throw new Error(error.message);
    return { ...(data as PORequestRecord), documents: [] };
  }

  await mutateLocalStore((store) => {
    store.po_requests.push(record);
  });
  return { ...record, documents: [] };
}

export async function updatePORequestDetails(
  poId: string,
  patch: Partial<
    Pick<
      PORequestRecord,
      | "vehicle_no"
      | "ref_no"
      | "cusdec_no"
      | "cusdec_close_on"
      | "container_no"
      | "vehicle_size"
      | "seal_no"
      | "vendor"
      | "notes"
      | "from_email"
      | "invoice_number"
      | "invoice_amount"
      | "payment_status"
      | "paid_at"
      | "transport_ref_no"
      | "invoice_data"
    >
  >
): Promise<PORequestRecord | null> {
  const existing = await getPORequestById(poId);
  if (!existing) return null;

  const now = new Date().toISOString();
  const nextPaymentStatus =
    patch.payment_status !== undefined ? patch.payment_status : existing.payment_status || "UNBILLED";
  const nextPaidAt =
    patch.paid_at !== undefined
      ? patch.paid_at
      : nextPaymentStatus === "PAID"
        ? existing.paid_at || now
        : patch.payment_status !== undefined
          ? null
          : existing.paid_at ?? null;

  const updateFields = {
    ...(patch.vendor !== undefined ? { vendor: patch.vendor.trim() || existing.vendor } : {}),
    ...(patch.vehicle_no !== undefined ? { vehicle_no: patch.vehicle_no.trim().toUpperCase() } : {}),
    ...(patch.ref_no !== undefined ? { ref_no: patch.ref_no.trim() } : {}),
    ...(patch.cusdec_no !== undefined ? { cusdec_no: patch.cusdec_no.trim() } : {}),
    ...(patch.cusdec_close_on !== undefined ? { cusdec_close_on: patch.cusdec_close_on.trim() } : {}),
    ...(patch.container_no !== undefined ? { container_no: patch.container_no.trim() } : {}),
    ...(patch.vehicle_size !== undefined ? { vehicle_size: patch.vehicle_size.trim() } : {}),
    ...(patch.seal_no !== undefined ? { seal_no: patch.seal_no.trim() } : {}),
    ...(patch.notes !== undefined ? { notes: patch.notes?.trim() || null } : {}),
    ...(patch.from_email !== undefined ? { from_email: patch.from_email.trim() } : {}),
    ...(patch.invoice_number !== undefined
      ? { invoice_number: patch.invoice_number?.trim() || null }
      : {}),
    ...(patch.invoice_amount !== undefined
      ? {
          invoice_amount:
            patch.invoice_amount !== null && !Number.isNaN(Number(patch.invoice_amount))
              ? Number(patch.invoice_amount)
              : null,
        }
      : {}),
    ...(patch.payment_status !== undefined
      ? { payment_status: nextPaymentStatus, paid_at: nextPaidAt }
      : {}),
    ...(patch.transport_ref_no !== undefined
      ? { transport_ref_no: patch.transport_ref_no?.trim() || null }
      : {}),
    ...(patch.invoice_data !== undefined ? { invoice_data: patch.invoice_data } : {}),
    updated_at: now,
  };

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection("po_requests").updateOne({ id: poId }, { $set: updateFields });
    return getPORequestById(poId);
  }

  const pg = getPgPool();
  if (pg) {
    await pg.query(
      `UPDATE po_requests SET vendor=$1, vehicle_no=$2, ref_no=$3, cusdec_no=$4, cusdec_close_on=$5,
       container_no=$6, vehicle_size=$7, seal_no=$8, notes=$9, from_email=$10,
       invoice_number=$11, invoice_amount=$12, payment_status=$13, paid_at=$14,
       transport_ref_no=$15, invoice_data=$16::jsonb, updated_at=$17 WHERE id=$18`,
      [
        updateFields.vendor ?? existing.vendor,
        updateFields.vehicle_no ?? existing.vehicle_no,
        updateFields.ref_no ?? existing.ref_no,
        updateFields.cusdec_no ?? existing.cusdec_no,
        updateFields.cusdec_close_on ?? existing.cusdec_close_on,
        updateFields.container_no ?? existing.container_no,
        updateFields.vehicle_size ?? existing.vehicle_size,
        updateFields.seal_no ?? existing.seal_no,
        updateFields.notes !== undefined ? updateFields.notes : existing.notes,
        updateFields.from_email ?? existing.from_email,
        updateFields.invoice_number !== undefined
          ? updateFields.invoice_number
          : existing.invoice_number ?? null,
        updateFields.invoice_amount !== undefined
          ? updateFields.invoice_amount
          : existing.invoice_amount ?? null,
        updateFields.payment_status ?? existing.payment_status ?? "UNBILLED",
        updateFields.paid_at !== undefined ? updateFields.paid_at : existing.paid_at ?? null,
        updateFields.transport_ref_no !== undefined
          ? updateFields.transport_ref_no
          : existing.transport_ref_no ?? null,
        JSON.stringify(
          updateFields.invoice_data !== undefined
            ? updateFields.invoice_data
            : existing.invoice_data ?? null
        ),
        now,
        poId,
      ]
    );
    return getPORequestById(poId);
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { error } = await supabase.from("po_requests").update(updateFields).eq("id", poId);
    if (error) throw new Error(error.message);
    return getPORequestById(poId);
  }

  return mutateLocalStore((store) => {
    const idx = store.po_requests.findIndex((p) => p.id === poId);
    if (idx === -1) return null;
    store.po_requests[idx] = { ...store.po_requests[idx], ...updateFields };
    return {
      ...store.po_requests[idx],
      documents: store.po_documents.filter((d) => d.po_request_id === poId),
    };
  });
}

export async function deletePORequest(poId: string, hard = false): Promise<PORequestRecord | null> {
  const existing = await getPORequestById(poId);
  if (!existing) return null;

  if (!hard) {
    const now = new Date().toISOString();
    const mongo = await getMongoDb();
    if (mongo) {
      await mongo.collection("po_requests").updateOne({ id: poId }, { $set: { deleted_at: now } });
      return { ...existing, deleted_at: now };
    }
    const pg = getPgPool();
    if (pg) {
      await pg.query("UPDATE po_requests SET deleted_at = NOW() WHERE id = $1", [poId]);
      return { ...existing, deleted_at: now };
    }
    const supabase = getSupabaseAdmin();
    if (supabase) {
      await supabase.from("po_requests").update({ deleted_at: now }).eq("id", poId);
      return { ...existing, deleted_at: now };
    }
    return mutateLocalStore((store) => {
      const idx = store.po_requests.findIndex((p) => p.id === poId);
      if (idx !== -1) {
        store.po_requests[idx].deleted_at = now;
      }
      return { ...existing, deleted_at: now };
    });
  }

  const mongo = await getMongoDb();
  if (mongo) {
    await Promise.all([
      mongo.collection("po_documents").deleteMany({ po_request_id: poId }),
      mongo.collection("submission_logs").deleteMany({ po_request_id: poId }),
      mongo
        .collection("driver_daily_uploads")
        .updateMany(
          { matched_po_id: poId },
          {
            $set: {
              matched_po_id: null,
              matched_po_number: null,
              match_reason: null,
              status: "UNMATCHED",
            },
          }
        ),
      mongo.collection("po_requests").deleteOne({ id: poId }),
    ]);
    return existing;
  }

  const pg = getPgPool();
  if (pg) {
    await pg.query("DELETE FROM po_requests WHERE id=$1", [poId]);
    return existing;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { error } = await supabase.from("po_requests").delete().eq("id", poId);
    if (error) throw new Error(error.message);
    return existing;
  }

  return mutateLocalStore((store) => {
    store.po_requests = store.po_requests.filter((p) => p.id !== poId);
    store.po_documents = store.po_documents.filter((d) => d.po_request_id !== poId);
    store.submission_logs = store.submission_logs.filter((l) => l.po_request_id !== poId);
    store.driver_daily_uploads = store.driver_daily_uploads.map((u) =>
      u.matched_po_id === poId
        ? {
            ...u,
            matched_po_id: null,
            matched_po_number: null,
            match_reason: null,
            status: "UNMATCHED",
          }
        : u
    );
    return existing;
  });
}

export async function restorePORequest(poId: string): Promise<PORequestRecord | null> {
  const existing = await getPORequestById(poId);
  if (!existing) return null;

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection("po_requests").updateOne({ id: poId }, { $set: { deleted_at: null } });
    return { ...existing, deleted_at: null };
  }

  const pg = getPgPool();
  if (pg) {
    await pg.query("UPDATE po_requests SET deleted_at = NULL WHERE id = $1", [poId]);
    return { ...existing, deleted_at: null };
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase.from("po_requests").update({ deleted_at: null }).eq("id", poId);
    return { ...existing, deleted_at: null };
  }

  return mutateLocalStore((store) => {
    const idx = store.po_requests.findIndex((p) => p.id === poId);
    if (idx !== -1) {
      store.po_requests[idx].deleted_at = null;
    }
    return { ...existing, deleted_at: null };
  });
}

// ============================================================================
// COMPANY SETTINGS
// ============================================================================

export async function getCompanySettings(): Promise<CompanySettings> {
  const mongo = await getMongoDb();
  if (mongo) {
    const doc = await mongo
      .collection<CompanySettings>("company_settings")
      .findOne({ id: "default" }, { projection: { _id: 0 } });
    if (doc) return { ...DEFAULT_SETTINGS, ...doc };
    return { ...DEFAULT_SETTINGS };
  }

  const pg = getPgPool();
  if (pg) {
    try {
      const res = await pg.query("SELECT * FROM company_settings WHERE id='default' LIMIT 1");
      if (res.rows[0]) return { ...DEFAULT_SETTINGS, ...res.rows[0] } as CompanySettings;
    } catch (err) {
      console.warn("[Postgres] getCompanySettings query failed, falling back to local store:", err);
    }
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data } = await supabase
      .from("company_settings")
      .select("*")
      .eq("id", "default")
      .maybeSingle();
    if (data) return { ...DEFAULT_SETTINGS, ...data } as CompanySettings;
  }

  const store = await readLocalStore();
  return { ...DEFAULT_SETTINGS, ...store.company_settings };
}

export async function updateCompanySettings(
  patch: Partial<Omit<CompanySettings, "id" | "updated_at">>
): Promise<CompanySettings> {
  const now = new Date().toISOString();
  const current = await getCompanySettings();
  const merged = { ...current, ...patch, id: "default", updated_at: now };

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo
      .collection<CompanySettings>("company_settings")
      .updateOne({ id: "default" }, { $set: merged }, { upsert: true });
    return merged;
  }

  const pg = getPgPool();
  if (pg) {
    // Ensure all columns exist before upserting (self-healing migration)
    await pg.query(`
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS whatsapp_notify_numbers TEXT DEFAULT '0775220563';
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS invoice_cheque_payee TEXT DEFAULT 'V.H.L. Gunasekara';
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS next_transport_ref_seq INTEGER DEFAULT 19;
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS book_001_018_imported BOOLEAN DEFAULT FALSE;
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS evolution_api_url TEXT DEFAULT '';
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS evolution_api_key TEXT DEFAULT '';
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS evolution_instance_name TEXT DEFAULT 'chithila';
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS evolution_enabled BOOLEAN DEFAULT FALSE;
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS weekly_backup_enabled BOOLEAN DEFAULT TRUE;
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS weekly_backup_email TEXT DEFAULT '';
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS aks_gps_enabled BOOLEAN DEFAULT FALSE;
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS aks_gps_api_url TEXT DEFAULT '';
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS aks_gps_api_key TEXT DEFAULT '';
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS aks_gps_account TEXT DEFAULT '';
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS aks_gps_device_mappings TEXT DEFAULT '[]';
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS gps_simulation_enabled BOOLEAN DEFAULT TRUE;
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS google_maps_api_key TEXT DEFAULT 'AIzaSyBkdTDIPoj0FFmir_Aw3Vm16ZMbzZ5vwXw';
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS discord_webhook_url TEXT DEFAULT '';
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS discord_notifications_enabled BOOLEAN DEFAULT TRUE;
      ALTER TABLE company_settings ADD COLUMN IF NOT EXISTS device_failure_alerts_enabled BOOLEAN DEFAULT TRUE;
    `).catch((err) => {
      console.warn("Self-healing ALTER TABLE company_settings warning:", err instanceof Error ? err.message : err);
    });

    const res = await pg.query(
      `INSERT INTO company_settings (id, company_name, signatory_name, signatory_title, phone_primary, phone_secondary,
        company_email, titan_email, website_url, office_address, logo_url, accent_color, include_doc_list_in_email,
        ai_enabled, openrouter_model, whatsapp_notify_numbers, invoice_cheque_payee, next_transport_ref_seq, book_001_018_imported,
        evolution_api_url, evolution_api_key, evolution_instance_name, evolution_enabled, weekly_backup_enabled, weekly_backup_email,
        aks_gps_enabled, aks_gps_api_url, aks_gps_api_key, aks_gps_account, aks_gps_device_mappings, gps_simulation_enabled,
        google_maps_api_key, discord_webhook_url, discord_notifications_enabled, device_failure_alerts_enabled,
        updated_at)
       VALUES ('default',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35)
       ON CONFLICT (id) DO UPDATE SET
         company_name=EXCLUDED.company_name, signatory_name=EXCLUDED.signatory_name, signatory_title=EXCLUDED.signatory_title,
         phone_primary=EXCLUDED.phone_primary, phone_secondary=EXCLUDED.phone_secondary, company_email=EXCLUDED.company_email,
         titan_email=EXCLUDED.titan_email, website_url=EXCLUDED.website_url, office_address=EXCLUDED.office_address,
         logo_url=EXCLUDED.logo_url, accent_color=EXCLUDED.accent_color, include_doc_list_in_email=EXCLUDED.include_doc_list_in_email,
         ai_enabled=EXCLUDED.ai_enabled, openrouter_model=EXCLUDED.openrouter_model,
         whatsapp_notify_numbers=EXCLUDED.whatsapp_notify_numbers,
         invoice_cheque_payee=EXCLUDED.invoice_cheque_payee,
         next_transport_ref_seq=EXCLUDED.next_transport_ref_seq,
         book_001_018_imported=EXCLUDED.book_001_018_imported,
         evolution_api_url=EXCLUDED.evolution_api_url,
         evolution_api_key=EXCLUDED.evolution_api_key,
         evolution_instance_name=EXCLUDED.evolution_instance_name,
         evolution_enabled=EXCLUDED.evolution_enabled,
         weekly_backup_enabled=EXCLUDED.weekly_backup_enabled,
         weekly_backup_email=EXCLUDED.weekly_backup_email,
         aks_gps_enabled=EXCLUDED.aks_gps_enabled,
         aks_gps_api_url=EXCLUDED.aks_gps_api_url,
         aks_gps_api_key=EXCLUDED.aks_gps_api_key,
         aks_gps_account=EXCLUDED.aks_gps_account,
         aks_gps_device_mappings=EXCLUDED.aks_gps_device_mappings,
         gps_simulation_enabled=EXCLUDED.gps_simulation_enabled,
         google_maps_api_key=EXCLUDED.google_maps_api_key,
         discord_webhook_url=EXCLUDED.discord_webhook_url,
         discord_notifications_enabled=EXCLUDED.discord_notifications_enabled,
         device_failure_alerts_enabled=EXCLUDED.device_failure_alerts_enabled,
         updated_at=EXCLUDED.updated_at
       RETURNING *`,
      [
        merged.company_name,
        merged.signatory_name,
        merged.signatory_title,
        merged.phone_primary,
        merged.phone_secondary,
        merged.company_email,
        merged.titan_email,
        merged.website_url,
        merged.office_address,
        merged.logo_url,
        merged.accent_color,
        merged.include_doc_list_in_email,
        merged.ai_enabled,
        merged.openrouter_model,
        merged.whatsapp_notify_numbers || "0775220563",
        merged.invoice_cheque_payee || "V.H.L. Gunasekara",
        Number(merged.next_transport_ref_seq || 19),
        Boolean(merged.book_001_018_imported),
        merged.evolution_api_url || "",
        merged.evolution_api_key || "",
        merged.evolution_instance_name || "chithila",
        Boolean(merged.evolution_enabled),
        merged.weekly_backup_enabled !== false,
        merged.weekly_backup_email || "",
        Boolean(merged.aks_gps_enabled),
        merged.aks_gps_api_url || "",
        merged.aks_gps_api_key || "",
        merged.aks_gps_account || "",
        merged.aks_gps_device_mappings || "[]",
        merged.gps_simulation_enabled !== false,
        merged.google_maps_api_key || "AIzaSyBkdTDIPoj0FFmir_Aw3Vm16ZMbzZ5vwXw",
        merged.discord_webhook_url || "",
        merged.discord_notifications_enabled !== false,
        merged.device_failure_alerts_enabled !== false,
        merged.updated_at,
      ]
    );
    return (res.rows[0] ? { ...DEFAULT_SETTINGS, ...res.rows[0] } : merged) as CompanySettings;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("company_settings")
      .upsert(merged, { onConflict: "id" })
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return (data ? { ...DEFAULT_SETTINGS, ...data } : merged) as CompanySettings;
  }

  return mutateLocalStore((store) => {
    store.company_settings = merged;
    return store.company_settings;
  });
}

// ============================================================================
// LOGS (SUBMISSION & WHATSAPP)
// ============================================================================

export async function addSubmissionLog(
  input: Omit<SubmissionLogRecord, "id" | "created_at">
): Promise<SubmissionLogRecord> {
  const record: SubmissionLogRecord = {
    ...input,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
  };

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection<SubmissionLogRecord>("submission_logs").insertOne({ ...record });
    return record;
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query(
      `INSERT INTO submission_logs (id, po_request_id, po_number, mail_provider, zip_filename, file_count, file_names,
        to_recipients, cc_recipients, sent_message_id, status, error_message, created_by, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9::jsonb,$10,$11,$12,$13,$14) RETURNING *`,
      [
        record.id,
        record.po_request_id,
        record.po_number,
        record.mail_provider,
        record.zip_filename,
        record.file_count,
        JSON.stringify(record.file_names),
        JSON.stringify(record.to_recipients),
        JSON.stringify(record.cc_recipients),
        record.sent_message_id,
        record.status,
        record.error_message,
        record.created_by,
        record.created_at,
      ]
    );
    return res.rows[0] as SubmissionLogRecord;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("submission_logs")
      .insert(record)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data as SubmissionLogRecord;
  }

  return mutateLocalStore((store) => {
    store.submission_logs.unshift(record);
    return record;
  });
}

export async function listSubmissionLogs(limit = 50): Promise<SubmissionLogRecord[]> {
  const mongo = await getMongoDb();
  if (mongo) {
    return mongo
      .collection<SubmissionLogRecord>("submission_logs")
      .find({}, { projection: { _id: 0 } })
      .sort({ created_at: -1 })
      .limit(limit)
      .toArray();
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query("SELECT * FROM submission_logs ORDER BY created_at DESC LIMIT $1", [
      limit,
    ]);
    return res.rows as SubmissionLogRecord[];
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data } = await supabase
      .from("submission_logs")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    return (data || []) as SubmissionLogRecord[];
  }

  const store = await readLocalStore();
  return store.submission_logs.slice(0, limit);
}

export async function addWhatsAppLog(
  input: Omit<WhatsAppMessageLog, "id" | "created_at">
): Promise<WhatsAppMessageLog> {
  const record: WhatsAppMessageLog = {
    ...input,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
  };

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection<WhatsAppMessageLog>("whatsapp_messages").insertOne({ ...record });
    return record;
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query(
      `INSERT INTO whatsapp_messages (id, sender_phone, sender_name, message_text, media_count, matched_po_id,
        matched_po_number, ai_confidence, ai_summary, status, created_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
      [
        record.id,
        record.sender_phone,
        record.sender_name,
        record.message_text,
        record.media_count,
        record.matched_po_id,
        record.matched_po_number,
        record.ai_confidence,
        record.ai_summary,
        record.status,
        record.created_at,
      ]
    );
    return res.rows[0] as WhatsAppMessageLog;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("whatsapp_messages")
      .insert(record)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data as WhatsAppMessageLog;
  }

  return mutateLocalStore((store) => {
    store.whatsapp_messages.unshift(record);
    return record;
  });
}

export async function listWhatsAppLogs(limit = 30): Promise<WhatsAppMessageLog[]> {
  const mongo = await getMongoDb();
  if (mongo) {
    return mongo
      .collection<WhatsAppMessageLog>("whatsapp_messages")
      .find({}, { projection: { _id: 0 } })
      .sort({ created_at: -1 })
      .limit(limit)
      .toArray();
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query(
      "SELECT * FROM whatsapp_messages ORDER BY created_at DESC LIMIT $1",
      [limit]
    );
    return res.rows as WhatsAppMessageLog[];
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data } = await supabase
      .from("whatsapp_messages")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);
    return (data || []) as WhatsAppMessageLog[];
  }

  const store = await readLocalStore();
  return store.whatsapp_messages.slice(0, limit);
}

// ============================================================================
// DRIVER DAILY UPLOADS (By Trip Date + Driver + Lorry)
// ============================================================================

export async function listDriverDailyUploads(params?: {
  month?: string; // YYYY-MM
  driverId?: string;
  status?: "UNMATCHED" | "MATCHED" | "SUBMITTED" | "ALL";
}): Promise<DriverDailyUploadRecord[]> {
  let rows: DriverDailyUploadRecord[] = [];
  const mongo = await getMongoDb();

  if (mongo) {
    rows = await mongo
      .collection<DriverDailyUploadRecord>("driver_daily_uploads")
      .find({}, { projection: { _id: 0 } })
      .sort({ trip_date: -1, created_at: -1 })
      .toArray();
  } else {
    const pg = getPgPool();
    if (pg) {
      const res = await pg.query(
        "SELECT * FROM driver_daily_uploads ORDER BY trip_date DESC, created_at DESC"
      );
      rows = res.rows as DriverDailyUploadRecord[];
    } else {
      const supabase = getSupabaseAdmin();
      if (supabase) {
        const { data, error } = await supabase
          .from("driver_daily_uploads")
          .select("*")
          .order("trip_date", { ascending: false })
          .order("created_at", { ascending: false });
        if (error) throw new Error(error.message);
        rows = (data || []) as DriverDailyUploadRecord[];
      } else {
        const store = await readLocalStore();
        rows = [...store.driver_daily_uploads].sort((a, b) => {
          if (b.trip_date !== a.trip_date) return b.trip_date.localeCompare(a.trip_date);
          return b.created_at.localeCompare(a.created_at);
        });
      }
    }
  }

  if (params?.month?.trim()) {
    rows = rows.filter((r) => r.trip_date.startsWith(params.month!.trim()));
  }
  if (params?.driverId?.trim()) {
    rows = rows.filter((r) => r.driver_id === params.driverId);
  }

  if (params?.status && params.status !== "ALL") {
    rows = rows.filter((r) => r.status === params.status);
  }

  return rows;
}

export async function createDriverDailyUpload(input: {
  trip_date: string;
  driver_id: string | null;
  driver_name: string;
  vehicle_no: string;
  doc_type: DocType;
  custom_label?: string | null;
  file_name: string;
  mime_type: string;
  file_size: number;
  storage_path: string;
  file_url: string;
  notes?: string | null;
  trip_started_at?: string | null;
  trip_finished_at?: string | null;
  waiting_hours?: number | null;
  batta_amount?: number | null;
  advance_amount?: number | null;
}): Promise<DriverDailyUploadRecord> {
  const now = new Date().toISOString();
  const record: DriverDailyUploadRecord = {
    id: crypto.randomUUID(),
    trip_date: input.trip_date,
    driver_id: input.driver_id,
    driver_name: input.driver_name,
    vehicle_no: input.vehicle_no.trim().toUpperCase(),
    doc_type: input.doc_type,
    custom_label: input.custom_label || null,
    file_name: input.file_name,
    mime_type: input.mime_type,
    file_size: input.file_size,
    storage_path: input.storage_path,
    file_url: input.file_url,
    notes: input.notes?.trim() || null,
    trip_started_at: input.trip_started_at || null,
    trip_finished_at: input.trip_finished_at || null,
    waiting_hours: input.waiting_hours || null,
    batta_amount: input.batta_amount || null,
    advance_amount: input.advance_amount || null,
    matched_po_id: null,
    matched_po_number: null,
    match_reason: null,
    status: "UNMATCHED",
    created_at: now,
    updated_at: now,
  };

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection<DriverDailyUploadRecord>("driver_daily_uploads").insertOne({ ...record });
    return record;
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query(
      `INSERT INTO driver_daily_uploads (id, trip_date, driver_id, driver_name, vehicle_no, doc_type, custom_label,
        file_name, mime_type, file_size, storage_path, file_url, notes, status, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
      [
        record.id,
        record.trip_date,
        record.driver_id,
        record.driver_name,
        record.vehicle_no,
        record.doc_type,
        record.custom_label,
        record.file_name,
        record.mime_type,
        record.file_size,
        record.storage_path,
        record.file_url,
        record.notes,
        record.status,
        record.created_at,
        record.updated_at,
      ]
    );
    return res.rows[0] as DriverDailyUploadRecord;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("driver_daily_uploads")
      .insert(record)
      .select("*")
      .single();
    if (error) throw new Error(error.message);
    return data as DriverDailyUploadRecord;
  }

  return mutateLocalStore((store) => {
    store.driver_daily_uploads.unshift(record);
    return record;
  });
}

export async function markDriverDailyUploadMatched(
  uploadId: string,
  patch: {
    matched_po_id: string;
    matched_po_number: string;
    match_reason: string;
    status?: "MATCHED" | "SUBMITTED";
  }
): Promise<DriverDailyUploadRecord | null> {
  const now = new Date().toISOString();
  const status = patch.status || "MATCHED";

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection("driver_daily_uploads").updateOne(
      { id: uploadId },
      {
        $set: {
          matched_po_id: patch.matched_po_id,
          matched_po_number: patch.matched_po_number,
          match_reason: patch.match_reason,
          status,
          updated_at: now,
        },
      }
    );
    return (
      (await mongo
        .collection<DriverDailyUploadRecord>("driver_daily_uploads")
        .findOne({ id: uploadId }, { projection: { _id: 0 } })) || null
    );
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query(
      `UPDATE driver_daily_uploads SET matched_po_id=$1, matched_po_number=$2, match_reason=$3, status=$4, updated_at=$5
       WHERE id=$6 RETURNING *`,
      [patch.matched_po_id, patch.matched_po_number, patch.match_reason, status, now, uploadId]
    );
    return (res.rows[0] as DriverDailyUploadRecord) || null;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("driver_daily_uploads")
      .update({
        matched_po_id: patch.matched_po_id,
        matched_po_number: patch.matched_po_number,
        match_reason: patch.match_reason,
        status,
        updated_at: now,
      })
      .eq("id", uploadId)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as DriverDailyUploadRecord | null) || null;
  }

  return mutateLocalStore((store) => {
    const idx = store.driver_daily_uploads.findIndex((u) => u.id === uploadId);
    if (idx === -1) return null;
    store.driver_daily_uploads[idx] = {
      ...store.driver_daily_uploads[idx],
      matched_po_id: patch.matched_po_id,
      matched_po_number: patch.matched_po_number,
      match_reason: patch.match_reason,
      status,
      updated_at: now,
    };
    return store.driver_daily_uploads[idx];
  });
}

export async function deleteDriverDailyUpload(
  id: string
): Promise<DriverDailyUploadRecord | null> {
  const mongo = await getMongoDb();
  if (mongo) {
    const existing = await mongo
      .collection<DriverDailyUploadRecord>("driver_daily_uploads")
      .findOne({ id }, { projection: { _id: 0 } });
    if (!existing) return null;
    await mongo.collection("driver_daily_uploads").deleteOne({ id });
    return existing;
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query("DELETE FROM driver_daily_uploads WHERE id=$1 RETURNING *", [id]);
    return (res.rows[0] as DriverDailyUploadRecord) || null;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data } = await supabase
      .from("driver_daily_uploads")
      .select("*")
      .eq("id", id)
      .maybeSingle();
    if (!data) return null;
    await supabase.from("driver_daily_uploads").delete().eq("id", id);
    return data as DriverDailyUploadRecord;
  }

  return mutateLocalStore((store) => {
    const idx = store.driver_daily_uploads.findIndex((u) => u.id === id);
    if (idx === -1) return null;
    const [removed] = store.driver_daily_uploads.splice(idx, 1);
    return removed;
  });
}

// ============================================================================
// DAY-0 TRIP HIRES (Cusdec No + Transport Ref No before PO arrives)
// ============================================================================

export function formatTransportRef(seq: number): string {
  return `H.F.Z - ${String(Math.max(1, seq)).padStart(3, "0")}`;
}

export async function advanceTransportRefIfUsed(refNo?: string | null): Promise<void> {
  const num = extractTransportRefNumber(refNo);
  if (!num) return;
  const settings = await getCompanySettings();
  const currentSeq = Math.max(
    MIN_TRANSPORT_REF_SEQ,
    Number(settings.next_transport_ref_seq || MIN_TRANSPORT_REF_SEQ)
  );
  if (num >= currentSeq) {
    await updateCompanySettings({ next_transport_ref_seq: num + 1 }).catch(() => undefined);
  }
}

export async function getNextTransportRefSuggestion(): Promise<{
  seq: number;
  refNo: string;
}> {
  const [settings, hires, pos] = await Promise.all([
    getCompanySettings(),
    listTripHires("ALL").catch(() => [] as TripHireRecord[]),
    listPORequests({ status: "ALL" }).catch(() => [] as PORequestRecord[]),
  ]);
  let nextSeq = Math.max(
    MIN_TRANSPORT_REF_SEQ,
    Number(settings.next_transport_ref_seq || MIN_TRANSPORT_REF_SEQ)
  );

  for (const h of hires) {
    const num = extractTransportRefNumber(h.transport_ref_no);
    if (num !== null && num >= nextSeq) {
      nextSeq = num + 1;
    }
  }
  for (const p of pos) {
    const num1 = extractTransportRefNumber(p.transport_ref_no);
    const num2 = extractTransportRefNumber(p.invoice_data?.transport_ref_no);
    if (num1 !== null && num1 >= nextSeq) nextSeq = num1 + 1;
    if (num2 !== null && num2 >= nextSeq) nextSeq = num2 + 1;
  }

  return { seq: nextSeq, refNo: formatTransportRef(nextSeq) };
}

function mapPgHireRow(row: Record<string, unknown>): TripHireRecord {
  const num = (v: unknown) =>
    v !== null && v !== undefined && v !== "" ? Number(v) : null;
  return {
    ...(row as unknown as TripHireRecord),
    transport_charge: num(row.transport_charge),
    stuffing_charges: num(row.stuffing_charges),
    express_way_charges: num(row.express_way_charges),
    boi_charges: num(row.boi_charges),
    cargo_charges: num(row.cargo_charges),
    other_charge_amount: num(row.other_charge_amount),
    deduction: num(row.deduction),
    batta_amount: num(row.batta_amount),
    advance_amount: num(row.advance_amount),
    waiting_hours: num(row.waiting_hours),
    waiting_charge: num(row.waiting_charge),
    received_amount: num(row.received_amount),
    payment_status: (row.payment_status as TripHireRecord["payment_status"]) || "UNBILLED",
    paid_at: row.paid_at ? normalizePgDate(row.paid_at) : null,
    payment_slip_no: (row.payment_slip_no as string) || null,
    deduction_notes: (row.deduction_notes as string) || null,
    client_name: (row.client_name as string) || null,
    client_profile_id: (row.client_profile_id as string) || null,
    deleted_at: row.deleted_at ? normalizePgDate(row.deleted_at) : null,
    staged_docs: Array.isArray(row.staged_docs) ? (row.staged_docs as HireStagedDoc[]) : [],
    created_at: normalizePgDate(row.created_at),
    updated_at: normalizePgDate(row.updated_at),
  };
}

export async function listTripHires(
  status?: "WAITING_FOR_PO" | "MATCHED" | "INVOICE_GENERATED" | "ALL",
  options?: { includeDeleted?: boolean; onlyDeleted?: boolean }
): Promise<TripHireRecord[]> {
  let rows: TripHireRecord[] = [];
  const mongo = await getMongoDb();

  if (mongo) {
    rows = await mongo
      .collection<TripHireRecord>("trip_hires")
      .find({}, { projection: { _id: 0 } })
      .sort({ trip_date: -1, created_at: -1 })
      .toArray();
  } else {
    const pg = getPgPool();
    if (pg) {
      try {
        const res = await pg.query(
          "SELECT * FROM trip_hires ORDER BY trip_date DESC, created_at DESC"
        );
        rows = res.rows.map((r) => mapPgHireRow(r));
      } catch (err) {
        console.warn("[Postgres] listTripHires error, falling back to local store:", (err as Error)?.message);
      }
    } else {
      const supabase = getSupabaseAdmin();
      if (supabase) {
        const { data, error } = await supabase
          .from("trip_hires")
          .select("*")
          .order("trip_date", { ascending: false })
          .order("created_at", { ascending: false });
        if (error) throw new Error(error.message);
        rows = (data || []) as TripHireRecord[];
      } else {
        const store = await readLocalStore();
        rows = [...store.trip_hires].sort((a, b) => {
          if (b.trip_date !== a.trip_date) return b.trip_date.localeCompare(a.trip_date);
          return b.created_at.localeCompare(a.created_at);
        });
      }
    }
  }

  if (options?.onlyDeleted) {
    rows = rows.filter((r) => Boolean(r.deleted_at));
  } else if (!options?.includeDeleted) {
    rows = rows.filter((r) => !r.deleted_at);
  }

  if (status && status !== "ALL") {
    rows = rows.filter((r) => r.status === status);
  }
  return rows;
}

export async function getTripHireById(id: string): Promise<TripHireRecord | null> {
  const mongo = await getMongoDb();
  if (mongo) {
    return (
      (await mongo
        .collection<TripHireRecord>("trip_hires")
        .findOne({ id }, { projection: { _id: 0 } })) || null
    );
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query("SELECT * FROM trip_hires WHERE id=$1 LIMIT 1", [id]);
    return res.rows[0] ? mapPgHireRow(res.rows[0]) : null;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data } = await supabase.from("trip_hires").select("*").eq("id", id).maybeSingle();
    return (data as TripHireRecord | null) || null;
  }

  const store = await readLocalStore();
  return store.trip_hires.find((h) => h.id === id) || null;
}

export async function createTripHire(
  input: Omit<
    TripHireRecord,
    "id" | "matched_po_id" | "matched_po_number" | "auto_invoice_doc_id" | "status" | "created_at" | "updated_at"
  >
): Promise<TripHireRecord> {
  const now = new Date().toISOString();
  const record: TripHireRecord = {
    ...input,
    id: crypto.randomUUID(),
    transport_ref_no: input.transport_ref_no.trim(),
    cusdec_no: input.cusdec_no.trim().toUpperCase(),
    vehicle_no: input.vehicle_no.trim().toUpperCase(),
    staged_docs: input.staged_docs || [],
    matched_po_id: null,
    matched_po_number: null,
    auto_invoice_doc_id: null,
    status: "WAITING_FOR_PO",
    created_at: now,
    updated_at: now,
  };

  // Advance sequence if it used the suggested H.F.Z - XXX number
  const settings = await getCompanySettings();
  const currentSeq = Math.max(
    MIN_TRANSPORT_REF_SEQ,
    Number(settings.next_transport_ref_seq || MIN_TRANSPORT_REF_SEQ)
  );
  const seqMatch = record.transport_ref_no.match(/(\d+)$/);
  if (seqMatch && Number(seqMatch[1]) >= currentSeq) {
    await updateCompanySettings({ next_transport_ref_seq: Number(seqMatch[1]) + 1 }).catch(
      () => undefined
    );
  }

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection<TripHireRecord>("trip_hires").insertOne({ ...record });
    return record;
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query(
      `INSERT INTO trip_hires (id, transport_ref_no, cusdec_no, trip_date, vehicle_no, container_no, shipper,
        transport_from, transport_to, start_date, start_time, end_date, end_time, total_km,
        transport_charge, stuffing_charges, express_way_charges, boi_charges, cargo_charges,
        other_charge_label, other_charge_amount, deduction, notes, staged_docs, status, created_by, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24::jsonb,$25,$26,$27,$28)
       RETURNING *`,
      [
        record.id,
        record.transport_ref_no,
        record.cusdec_no,
        record.trip_date,
        record.vehicle_no,
        record.container_no,
        record.shipper,
        record.transport_from,
        record.transport_to,
        record.start_date,
        record.start_time,
        record.end_date,
        record.end_time,
        record.total_km,
        record.transport_charge,
        record.stuffing_charges,
        record.express_way_charges,
        record.boi_charges,
        record.cargo_charges,
        record.other_charge_label,
        record.other_charge_amount,
        record.deduction,
        record.notes,
        JSON.stringify(record.staged_docs),
        record.status,
        record.created_by,
        record.created_at,
        record.updated_at,
      ]
    );
    return mapPgHireRow(res.rows[0]);
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase.from("trip_hires").insert(record).select("*").single();
    if (error) throw new Error(error.message);
    return data as TripHireRecord;
  }

  return mutateLocalStore((store) => {
    store.trip_hires.unshift(record);
    return record;
  });
}

export async function updateTripHire(
  id: string,
  patch: Partial<Omit<TripHireRecord, "id" | "created_at">>
): Promise<TripHireRecord | null> {
  const existing = await getTripHireById(id);
  if (!existing) return null;
  const now = new Date().toISOString();
  const merged: TripHireRecord = {
    ...existing,
    ...patch,
    cusdec_no:
      patch.cusdec_no !== undefined ? patch.cusdec_no.trim().toUpperCase() : existing.cusdec_no,
    vehicle_no:
      patch.vehicle_no !== undefined ? patch.vehicle_no.trim().toUpperCase() : existing.vehicle_no,
    updated_at: now,
  };

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection<TripHireRecord>("trip_hires").updateOne({ id }, { $set: merged });
    return merged;
  }

  const pg = getPgPool();
  if (pg) {
    const res = await pg.query(
      `UPDATE trip_hires SET transport_ref_no=$1, cusdec_no=$2, trip_date=$3, vehicle_no=$4, container_no=$5,
       shipper=$6, transport_from=$7, transport_to=$8, start_date=$9, start_time=$10, end_date=$11, end_time=$12,
       total_km=$13, transport_charge=$14, stuffing_charges=$15, express_way_charges=$16, boi_charges=$17,
       cargo_charges=$18, other_charge_label=$19, other_charge_amount=$20, deduction=$21, notes=$22,
       staged_docs=$23::jsonb, matched_po_id=$24, matched_po_number=$25, auto_invoice_doc_id=$26,
       status=$27, updated_at=$28 WHERE id=$29 RETURNING *`,
      [
        merged.transport_ref_no,
        merged.cusdec_no,
        merged.trip_date,
        merged.vehicle_no,
        merged.container_no,
        merged.shipper,
        merged.transport_from,
        merged.transport_to,
        merged.start_date,
        merged.start_time,
        merged.end_date,
        merged.end_time,
        merged.total_km,
        merged.transport_charge,
        merged.stuffing_charges,
        merged.express_way_charges,
        merged.boi_charges,
        merged.cargo_charges,
        merged.other_charge_label,
        merged.other_charge_amount,
        merged.deduction,
        merged.notes,
        JSON.stringify(merged.staged_docs),
        merged.matched_po_id,
        merged.matched_po_number,
        merged.auto_invoice_doc_id,
        merged.status,
        merged.updated_at,
        id,
      ]
    );
    return res.rows[0] ? mapPgHireRow(res.rows[0]) : null;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { data, error } = await supabase
      .from("trip_hires")
      .update(merged)
      .eq("id", id)
      .select("*")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as TripHireRecord | null) || null;
  }

  return mutateLocalStore((store) => {
    const idx = store.trip_hires.findIndex((h) => h.id === id);
    if (idx === -1) return null;
    store.trip_hires[idx] = merged;
    return merged;
  });
}

export async function deleteTripHire(id: string, hard = false): Promise<TripHireRecord | null> {
  const existing = await getTripHireById(id);
  if (!existing) return null;

  if (!hard) {
    const now = new Date().toISOString();
    const mongo = await getMongoDb();
    if (mongo) {
      await mongo.collection("trip_hires").updateOne({ id }, { $set: { deleted_at: now } });
      return { ...existing, deleted_at: now };
    }
    const pg = getPgPool();
    if (pg) {
      await pg.query("UPDATE trip_hires SET deleted_at = NOW() WHERE id = $1", [id]);
      return { ...existing, deleted_at: now };
    }
    const supabase = getSupabaseAdmin();
    if (supabase) {
      await supabase.from("trip_hires").update({ deleted_at: now }).eq("id", id);
      return { ...existing, deleted_at: now };
    }
    return mutateLocalStore((store) => {
      const idx = store.trip_hires.findIndex((h) => h.id === id);
      if (idx !== -1) {
        store.trip_hires[idx].deleted_at = now;
      }
      return { ...existing, deleted_at: now };
    });
  }

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection("trip_hires").deleteOne({ id });
    return existing;
  }

  const pg = getPgPool();
  if (pg) {
    await pg.query("DELETE FROM trip_hires WHERE id=$1", [id]);
    return existing;
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    const { error } = await supabase.from("trip_hires").delete().eq("id", id);
    if (error) throw new Error(error.message);
    return existing;
  }

  return mutateLocalStore((store) => {
    const idx = store.trip_hires.findIndex((h) => h.id === id);
    if (idx === -1) return null;
    const [removed] = store.trip_hires.splice(idx, 1);
    return removed;
  });
}

export async function restoreTripHire(id: string): Promise<TripHireRecord | null> {
  const existing = await getTripHireById(id);
  if (!existing) return null;

  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection("trip_hires").updateOne({ id }, { $set: { deleted_at: null } });
    return { ...existing, deleted_at: null };
  }

  const pg = getPgPool();
  if (pg) {
    await pg.query("UPDATE trip_hires SET deleted_at = NULL WHERE id = $1", [id]);
    return { ...existing, deleted_at: null };
  }

  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase.from("trip_hires").update({ deleted_at: null }).eq("id", id);
    return { ...existing, deleted_at: null };
  }

  return mutateLocalStore((store) => {
    const idx = store.trip_hires.findIndex((h) => h.id === id);
    if (idx !== -1) {
      store.trip_hires[idx].deleted_at = null;
    }
    return { ...existing, deleted_at: null };
  });
}

export async function listTrashItems(): Promise<{
  pos: PORequestRecord[];
  hires: TripHireRecord[];
}> {
  const [pos, hires] = await Promise.all([
    listPORequests({ onlyDeleted: true }),
    listTripHires("ALL", { onlyDeleted: true }),
  ]);
  return { pos, hires };
}

export async function emptyTrash(olderThanDays = 0): Promise<{ deletedPos: number; deletedHires: number }> {
  const { pos, hires } = await listTrashItems();
  const now = Date.now();
  const cutoff = olderThanDays > 0 ? now - olderThanDays * 86400000 : Infinity;

  let deletedPos = 0;
  let deletedHires = 0;

  for (const po of pos) {
    const deletedTime = po.deleted_at ? new Date(po.deleted_at).getTime() : 0;
    if (olderThanDays === 0 || deletedTime <= cutoff) {
      await deletePORequest(po.id, true);
      deletedPos++;
    }
  }

  for (const hire of hires) {
    const deletedTime = hire.deleted_at ? new Date(hire.deleted_at).getTime() : 0;
    if (olderThanDays === 0 || deletedTime <= cutoff) {
      await deleteTripHire(hire.id, true);
      deletedHires++;
    }
  }

  return { deletedPos, deletedHires };
}

export async function updatePaymentDetails(params: {
  id: string;
  type: "po" | "hire";
  payment_status: PaymentStatus;
  received_amount?: number | null;
  payment_slip_no?: string | null;
  deduction_notes?: string | null;
  invoice_amount?: number | null;
  paid_at?: string | null;
}): Promise<{ ok: boolean; item: PORequestRecord | TripHireRecord | null }> {
  const now = new Date().toISOString();
  const paidAt = params.payment_status === "PAID" ? (params.paid_at || now) : null;

  if (params.type === "po") {
    const existing = await getPORequestById(params.id);
    if (!existing) return { ok: false, item: null };

    const patch: Partial<PORequestRecord> = {
      payment_status: params.payment_status,
      paid_at: paidAt,
      received_amount: params.received_amount !== undefined ? params.received_amount : existing.received_amount,
      payment_slip_no: params.payment_slip_no !== undefined ? params.payment_slip_no : existing.payment_slip_no,
      deduction_notes: params.deduction_notes !== undefined ? params.deduction_notes : existing.deduction_notes,
      invoice_amount: params.invoice_amount !== undefined ? params.invoice_amount : existing.invoice_amount,
    };

    const mongo = await getMongoDb();
    if (mongo) {
      await mongo.collection("po_requests").updateOne({ id: params.id }, { $set: patch });
      return { ok: true, item: { ...existing, ...patch } };
    }
    const pg = getPgPool();
    if (pg) {
      await pg.query(
        "UPDATE po_requests SET payment_status=$1, paid_at=$2, received_amount=$3, payment_slip_no=$4, deduction_notes=$5, invoice_amount=COALESCE($6, invoice_amount) WHERE id=$7",
        [patch.payment_status, patch.paid_at, patch.received_amount, patch.payment_slip_no, patch.deduction_notes, patch.invoice_amount, params.id]
      );
      return { ok: true, item: { ...existing, ...patch } };
    }
    const supabase = getSupabaseAdmin();
    if (supabase) {
      await supabase.from("po_requests").update(patch).eq("id", params.id);
      return { ok: true, item: { ...existing, ...patch } };
    }
    return mutateLocalStore((store) => {
      const idx = store.po_requests.findIndex((p) => p.id === params.id);
      if (idx !== -1) {
        store.po_requests[idx] = { ...store.po_requests[idx], ...patch };
        return { ok: true, item: store.po_requests[idx] };
      }
      return { ok: false, item: null };
    });
  } else {
    const existing = await getTripHireById(params.id);
    if (!existing) return { ok: false, item: null };

    const patch: Partial<TripHireRecord> = {
      payment_status: params.payment_status,
      paid_at: paidAt,
      received_amount: params.received_amount !== undefined ? params.received_amount : existing.received_amount,
      payment_slip_no: params.payment_slip_no !== undefined ? params.payment_slip_no : existing.payment_slip_no,
      deduction_notes: params.deduction_notes !== undefined ? params.deduction_notes : existing.deduction_notes,
      transport_charge: params.invoice_amount !== undefined ? params.invoice_amount : existing.transport_charge,
    };

    const mongo = await getMongoDb();
    if (mongo) {
      await mongo.collection("trip_hires").updateOne({ id: params.id }, { $set: patch });
      return { ok: true, item: { ...existing, ...patch } };
    }
    const pg = getPgPool();
    if (pg) {
      await pg.query(
        "UPDATE trip_hires SET payment_status=$1, paid_at=$2, received_amount=$3, payment_slip_no=$4, deduction_notes=$5, transport_charge=COALESCE($6, transport_charge) WHERE id=$7",
        [patch.payment_status, patch.paid_at, patch.received_amount, patch.payment_slip_no, patch.deduction_notes, patch.transport_charge, params.id]
      );
      return { ok: true, item: { ...existing, ...patch } };
    }
    const supabase = getSupabaseAdmin();
    if (supabase) {
      await supabase.from("trip_hires").update(patch).eq("id", params.id);
      return { ok: true, item: { ...existing, ...patch } };
    }
    return mutateLocalStore((store) => {
      const idx = store.trip_hires.findIndex((h) => h.id === params.id);
      if (idx !== -1) {
        store.trip_hires[idx] = { ...store.trip_hires[idx], ...patch };
        return { ok: true, item: store.trip_hires[idx] };
      }
      return { ok: false, item: null };
    });
  }
}

// Client Profiles
export async function listClientProfiles(): Promise<ClientProfile[]> {
  const mongo = await getMongoDb();
  if (mongo) {
    const profiles = await mongo.collection<ClientProfile>("client_profiles").find({}, { projection: { _id: 0 } }).toArray();
    if (profiles && profiles.length) return profiles;
    return DEFAULT_CLIENT_PROFILES;
  }
  const pg = getPgPool();
  if (pg) {
    try {
      const res = await pg.query("SELECT * FROM client_profiles ORDER BY name ASC");
      if (res.rows.length) return res.rows as ClientProfile[];
    } catch {}
    return DEFAULT_CLIENT_PROFILES;
  }
  const supabase = getSupabaseAdmin();
  if (supabase) {
    try {
      const { data } = await supabase.from("client_profiles").select("*").order("name", { ascending: true });
      if (data && data.length) return data as ClientProfile[];
    } catch {}
    return DEFAULT_CLIENT_PROFILES;
  }
  const store = await readLocalStore();
  return store.client_profiles && store.client_profiles.length ? store.client_profiles : DEFAULT_CLIENT_PROFILES;
}

export async function saveClientProfile(profile: ClientProfile): Promise<ClientProfile> {
  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection("client_profiles").updateOne({ id: profile.id }, { $set: profile }, { upsert: true });
    return profile;
  }
  const pg = getPgPool();
  if (pg) {
    await pg.query(
      "INSERT INTO client_profiles (id, name, bill_to, ref_prefix, default_from, default_to, contact_email, phone, vat_reg_no, is_default, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, bill_to = EXCLUDED.bill_to, ref_prefix = EXCLUDED.ref_prefix, default_from = EXCLUDED.default_from, default_to = EXCLUDED.default_to, contact_email = EXCLUDED.contact_email, phone = EXCLUDED.phone, vat_reg_no = EXCLUDED.vat_reg_no, is_default = EXCLUDED.is_default",
      [profile.id, profile.name, profile.bill_to, profile.ref_prefix, profile.default_from, profile.default_to, profile.contact_email || null, profile.phone || null, profile.vat_reg_no || null, Boolean(profile.is_default), profile.created_at || new Date().toISOString()]
    );
    return profile;
  }
  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase.from("client_profiles").upsert(profile);
    return profile;
  }
  return mutateLocalStore((store) => {
    store.client_profiles = store.client_profiles || [...DEFAULT_CLIENT_PROFILES];
    const idx = store.client_profiles.findIndex((p) => p.id === profile.id);
    if (idx >= 0) store.client_profiles[idx] = profile;
    else store.client_profiles.push(profile);
    return profile;
  });
}

export async function deleteClientProfile(id: string): Promise<boolean> {
  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection("client_profiles").deleteOne({ id });
    return true;
  }
  const pg = getPgPool();
  if (pg) {
    await pg.query("DELETE FROM client_profiles WHERE id = $1", [id]);
    return true;
  }
  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase.from("client_profiles").delete().eq("id", id);
    return true;
  }
  return mutateLocalStore((store) => {
    store.client_profiles = (store.client_profiles || []).filter((p) => p.id !== id);
    return true;
  });
}

// Driver Batta & Advances
export async function listDriverBattaLogs(filter?: {
  driverId?: string;
  driverName?: string;
  month?: string;
}): Promise<DriverBattaRecord[]> {
  const mongo = await getMongoDb();
  if (mongo) {
    let q: Record<string, unknown> = {};
    if (filter?.driverId) q.driver_id = filter.driverId;
    if (filter?.driverName) q.driver_name = filter.driverName;
    const logs = await mongo.collection<DriverBattaRecord>("driver_batta_logs").find(q, { projection: { _id: 0 } }).sort({ trip_date: -1 }).toArray();
    if (filter?.month) return logs.filter(l => l.trip_date.startsWith(filter.month!));
    return logs;
  }
  const pg = getPgPool();
  if (pg) {
    try {
      const res = await pg.query("SELECT * FROM driver_batta_logs ORDER BY trip_date DESC, created_at DESC");
      let list = res.rows as DriverBattaRecord[];
      if (filter?.driverId) list = list.filter(l => l.driver_id === filter.driverId);
      if (filter?.driverName) list = list.filter(l => l.driver_name.toLowerCase().includes(filter.driverName!.toLowerCase()));
      if (filter?.month) list = list.filter(l => l.trip_date.startsWith(filter.month!));
      return list;
    } catch {}
  }
  const supabase = getSupabaseAdmin();
  if (supabase) {
    try {
      const { data } = await supabase.from("driver_batta_logs").select("*").order("trip_date", { ascending: false });
      let list = (data || []) as DriverBattaRecord[];
      if (filter?.driverId) list = list.filter(l => l.driver_id === filter.driverId);
      if (filter?.driverName) list = list.filter(l => l.driver_name.toLowerCase().includes(filter.driverName!.toLowerCase()));
      if (filter?.month) list = list.filter(l => l.trip_date.startsWith(filter.month!));
      return list;
    } catch {}
  }
  const store = await readLocalStore();
  let list = store.driver_batta_logs || [];
  if (filter?.driverId) list = list.filter(l => l.driver_id === filter.driverId);
  if (filter?.driverName) list = list.filter(l => l.driver_name.toLowerCase().includes(filter.driverName!.toLowerCase()));
  if (filter?.month) list = list.filter(l => l.trip_date.startsWith(filter.month!));
  return list;
}

export async function createDriverBattaLog(
  input: Omit<DriverBattaRecord, "id" | "created_at">
): Promise<DriverBattaRecord> {
  const record: DriverBattaRecord = {
    ...input,
    id: crypto.randomUUID(),
    created_at: new Date().toISOString(),
  };
  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection("driver_batta_logs").insertOne({ ...record });
    return record;
  }
  const pg = getPgPool();
  if (pg) {
    await pg.query(
      "INSERT INTO driver_batta_logs (id, driver_id, driver_name, trip_date, vehicle_no, route, ref_no, batta_amount, advance_amount, notes, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)",
      [record.id, record.driver_id || null, record.driver_name, record.trip_date, record.vehicle_no, record.route, record.ref_no || null, record.batta_amount, record.advance_amount, record.notes || null, record.created_at]
    );
    return record;
  }
  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase.from("driver_batta_logs").insert(record);
    return record;
  }
  return mutateLocalStore((store) => {
    store.driver_batta_logs = store.driver_batta_logs || [];
    store.driver_batta_logs.unshift(record);
    return record;
  });
}

export async function deleteDriverBattaLog(id: string): Promise<boolean> {
  const mongo = await getMongoDb();
  if (mongo) {
    await mongo.collection("driver_batta_logs").deleteOne({ id });
    return true;
  }
  const pg = getPgPool();
  if (pg) {
    await pg.query("DELETE FROM driver_batta_logs WHERE id = $1", [id]);
    return true;
  }
  const supabase = getSupabaseAdmin();
  if (supabase) {
    await supabase.from("driver_batta_logs").delete().eq("id", id);
    return true;
  }
  return mutateLocalStore((store) => {
    store.driver_batta_logs = (store.driver_batta_logs || []).filter(l => l.id !== id);
    return true;
  });
}

// Duplicate & Rate Variance Warnings
export interface WarningCheckResult {
  hasWarnings: boolean;
  warnings: Array<{
    type: "DUPLICATE_PO" | "DUPLICATE_CUSDEC" | "DUPLICATE_TRIP" | "RATE_VARIANCE";
    message: string;
    severity: "warning" | "alert";
  }>;
}

export async function checkForWarnings(candidate: {
  id?: string;
  po_number?: string;
  cusdec_no?: string;
  vehicle_no?: string;
  trip_date?: string;
  route_from?: string;
  route_to?: string;
  charge?: number | null;
}): Promise<WarningCheckResult> {
  const warnings: WarningCheckResult["warnings"] = [];
  const [pos, hires] = await Promise.all([listPORequests(), listTripHires("ALL")]);

  // 1. Duplicate PO Number
  if (candidate.po_number && candidate.po_number.trim()) {
    const poNorm = candidate.po_number.trim().toLowerCase();
    const dup = pos.find(p => p.id !== candidate.id && p.po_number.toLowerCase() === poNorm);
    if (dup) {
      warnings.push({
        type: "DUPLICATE_PO",
        message: `PO Number "${candidate.po_number}" already exists in the system (dated ${dup.email_received_at ? dup.email_received_at.slice(0, 10) : "earlier"}).`,
        severity: "alert",
      });
    }
  }

  // 2. Duplicate Cusdec
  if (candidate.cusdec_no && candidate.cusdec_no.trim()) {
    const cusdecNorm = candidate.cusdec_no.trim().toUpperCase();
    const dupPo = pos.find(p => p.id !== candidate.id && p.cusdec_no && p.cusdec_no.trim().toUpperCase() === cusdecNorm);
    const dupHire = hires.find(h => h.id !== candidate.id && h.cusdec_no && h.cusdec_no.trim().toUpperCase() === cusdecNorm);
    if (dupPo || dupHire) {
      const matchLabel = dupHire ? `Ref ${dupHire.transport_ref_no}` : `PO ${dupPo ? dupPo.po_number : ""}`;
      warnings.push({
        type: "DUPLICATE_CUSDEC",
        message: `Cusdec "${candidate.cusdec_no}" was already entered for ${matchLabel}. Please verify if this is a repeat hire.`,
        severity: "warning",
      });
    }
  }

  // 3. Duplicate Vehicle Trip on the same date
  if (candidate.vehicle_no && candidate.vehicle_no.trim() && candidate.trip_date && candidate.trip_date.trim()) {
    const vNorm = candidate.vehicle_no.trim().toLowerCase();
    const dNorm = candidate.trip_date.trim();
    const sameDay = hires.find(h =>
      h.id !== candidate.id &&
      h.trip_date === dNorm &&
      h.vehicle_no.toLowerCase() === vNorm
    );
    if (sameDay) {
      warnings.push({
        type: "DUPLICATE_TRIP",
        message: `Lorry ${candidate.vehicle_no} already has a logged trip on ${dNorm} (${sameDay.transport_from} -> ${sameDay.transport_to}, Ref ${sameDay.transport_ref_no}).`,
        severity: "warning",
      });
    }
  }

  // 4. Rate variance check
  if (candidate.charge && candidate.charge > 0 && ((candidate.route_from && candidate.route_from.trim()) || (candidate.route_to && candidate.route_to.trim()))) {
    const fromNorm = (candidate.route_from || "").toLowerCase().trim();
    const toNorm = (candidate.route_to || "").toLowerCase().trim();

    const historical = hires.filter(h =>
      h.id !== candidate.id &&
      h.transport_charge &&
      h.transport_charge > 0 &&
      (!fromNorm || h.transport_from.toLowerCase().includes(fromNorm) || fromNorm.includes(h.transport_from.toLowerCase())) &&
      (!toNorm || h.transport_to.toLowerCase().includes(toNorm) || toNorm.includes(h.transport_to.toLowerCase()))
    );

    if (historical.length >= 2) {
      const charges = historical.map(h => h.transport_charge as number).sort((a, b) => a - b);
      const median = charges[Math.floor(charges.length / 2)];
      const diff = Math.abs(candidate.charge - median);
      const pct = (diff / median) * 100;
      if (pct > 25) {
        warnings.push({
          type: "RATE_VARIANCE",
          message: `Entered rate (RS ${candidate.charge.toLocaleString()}) differs by ${Math.round(pct)}% from typical rate for this route (usually ~RS ${median.toLocaleString()}).`,
          severity: "warning",
        });
      }
    }
  }

  return {
    hasWarnings: warnings.length > 0,
    warnings,
  };
}

function parseInvoiceDateToIsoDate(ddmmyy?: string | null): string {
  const raw = String(ddmmyy || "").trim();
  const m = raw.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (!m) return new Date().toISOString().slice(0, 10);
  const dd = m[1].padStart(2, "0");
  const mm = m[2].padStart(2, "0");
  const yyyy = m[3].length === 2 ? `20${m[3]}` : m[3];
  return `${yyyy}-${mm}-${dd}`;
}

export async function upsertTripHireFromInvoice(params: {
  invoice: InvoicePayload;
  matchedPo?: PORequestRecord | null;
  autoInvoiceDocId?: string | null;
  createdBy?: string;
}): Promise<TripHireRecord | null> {
  const refNo = params.invoice.transport_ref_no?.trim();
  if (!refNo) return null;

  const hires = await listTripHires("ALL");
  const normRef = normalizeTransportRefKey(refNo);
  const existing = hires.find(
    (h) => normalizeTransportRefKey(h.transport_ref_no) === normRef
  );

  const poNumText =
    params.matchedPo?.po_number ||
    params.invoice.po_numbers
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .find(Boolean) ||
    null;

  const inv = params.invoice;
  const tripDate = parseInvoiceDateToIsoDate(inv.invoice_date);
  const noteParts = [
    inv.invoice_no?.trim() ? `Invoice No: ${inv.invoice_no.trim()}` : "",
    inv.bill_to?.trim() && inv.bill_to.trim() !== "ADVANTIS FREE ZONE\nIPZ\nKATUNAYAKE"
      ? `Bill To: ${inv.bill_to.trim().replace(/\n+/g, ", ")}`
      : "",
  ].filter(Boolean);

  if (existing) {
    return updateTripHire(existing.id, {
      transport_ref_no: refNo,
      cusdec_no: inv.cusdec_no || existing.cusdec_no,
      trip_date: existing.trip_date || tripDate,
      vehicle_no: inv.vehicle_no || existing.vehicle_no,
      container_no: inv.container_no || existing.container_no,
      shipper: inv.shipper || existing.shipper,
      transport_from: inv.transport_from || existing.transport_from,
      transport_to: inv.transport_to || existing.transport_to,
      start_date: inv.start_date || existing.start_date,
      start_time: inv.start_time || existing.start_time,
      end_date: inv.end_date || existing.end_date,
      end_time: inv.end_time || existing.end_time,
      total_km: inv.total_km || existing.total_km,
      transport_charge: inv.transport_charge ?? existing.transport_charge,
      stuffing_charges: inv.stuffing_charges ?? existing.stuffing_charges,
      express_way_charges: inv.express_way_charges ?? existing.express_way_charges,
      boi_charges: inv.boi_charges ?? existing.boi_charges,
      cargo_charges: inv.cargo_charges ?? existing.cargo_charges,
      other_charge_label: inv.other_charge_label || existing.other_charge_label,
      other_charge_amount: inv.other_charge_amount ?? existing.other_charge_amount,
      deduction: inv.deduction ?? existing.deduction,
      notes: noteParts.length ? noteParts.join(" | ") : existing.notes,
      matched_po_id: params.matchedPo?.id || existing.matched_po_id,
      matched_po_number: poNumText || existing.matched_po_number,
      auto_invoice_doc_id: params.autoInvoiceDocId || existing.auto_invoice_doc_id,
      status:
        params.autoInvoiceDocId || existing.auto_invoice_doc_id
          ? "INVOICE_GENERATED"
          : params.matchedPo
            ? "MATCHED"
            : existing.status,
    });
  }

  const created = await createTripHire({
    transport_ref_no: refNo,
    cusdec_no: inv.cusdec_no || "",
    trip_date: tripDate,
    vehicle_no: inv.vehicle_no || "",
    container_no: inv.container_no || "",
    shipper: inv.shipper || "H.F.Z.",
    transport_from: inv.transport_from || "",
    transport_to: inv.transport_to || "",
    start_date: inv.start_date || "",
    start_time: inv.start_time || "",
    end_date: inv.end_date || "",
    end_time: inv.end_time || "",
    total_km: inv.total_km || "",
    transport_charge: inv.transport_charge ?? null,
    stuffing_charges: inv.stuffing_charges ?? null,
    express_way_charges: inv.express_way_charges ?? null,
    boi_charges: inv.boi_charges ?? null,
    cargo_charges: inv.cargo_charges ?? null,
    other_charge_label: inv.other_charge_label || "",
    other_charge_amount: inv.other_charge_amount ?? null,
    deduction: inv.deduction ?? null,
    notes: noteParts.length ? noteParts.join(" | ") : null,
    staged_docs: [],
    created_by: params.createdBy || "Admin",
  });

  if (params.matchedPo || poNumText || params.autoInvoiceDocId) {
    return (
      (await updateTripHire(created.id, {
        matched_po_id: params.matchedPo?.id || null,
        matched_po_number: poNumText,
        auto_invoice_doc_id: params.autoInvoiceDocId || null,
        status: params.autoInvoiceDocId
          ? "INVOICE_GENERATED"
          : params.matchedPo
            ? "MATCHED"
            : "WAITING_FOR_PO",
      })) || created
    );
  }

  return created;
}

export type { RefLookupBundle };

export async function lookupByReferenceNumber(
  query: string
): Promise<RefLookupBundle[]> {
  const q = query.trim();
  const [hires, pos] = await Promise.all([
    listTripHires("ALL"),
    listPORequests({ status: "ALL" }),
  ]);

  const groups = new Map<string, RefLookupBundle>();

  function ensureGroup(refNo: string): RefLookupBundle {
    const key = normalizeTransportRefKey(refNo) || refNo;
    const existing = groups.get(key);
    if (existing) return existing;
    const entry: RefLookupBundle = {
      transportRefNo: refNo.trim(),
      hire: null,
      pos: [],
      invoiceData: null,
    };
    groups.set(key, entry);
    return entry;
  }

  const isShortRefDigits = /^\d{1,4}$/.test(q);

  for (const h of hires) {
    if (
      !q ||
      doesTransportRefMatch(h.transport_ref_no, q) ||
      (!isShortRefDigits && doesTransportRefMatch(h.cusdec_no, q))
    ) {
      const g = ensureGroup(h.transport_ref_no);
      g.hire = h;
      if (h.matched_po_id) {
        const linked = pos.find((p) => p.id === h.matched_po_id);
        if (linked && !g.pos.some((p) => p.id === linked.id)) {
          g.pos.push(linked);
          if (!g.invoiceData && linked.invoice_data) {
            g.invoiceData = linked.invoice_data;
          }
        }
      }
    }
  }

  for (const p of pos) {
    const refCandidate =
      p.transport_ref_no?.trim() || p.invoice_data?.transport_ref_no?.trim() || "";
    const matchedByRef = refCandidate && (!q || doesTransportRefMatch(refCandidate, q));
    const matchedByOther =
      Boolean(q) &&
      !isShortRefDigits &&
      (doesTransportRefMatch(p.ref_no, q) ||
        doesTransportRefMatch(p.cusdec_no, q) ||
        p.po_number.toLowerCase().includes(q.toLowerCase()) ||
        (p.invoice_number || "").toLowerCase().includes(q.toLowerCase()));

    if (matchedByRef || matchedByOther) {
      const groupLabel = refCandidate || p.ref_no || `PO ${p.po_number}`;
      const g = ensureGroup(groupLabel);
      if (!g.pos.some((x) => x.id === p.id)) {
        g.pos.push(p);
      }
      if (!g.hire) {
        const linkedHire =
          hires.find((h) => h.matched_po_id === p.id) ||
          (refCandidate
            ? hires.find(
                (h) =>
                  normalizeTransportRefKey(h.transport_ref_no) ===
                  normalizeTransportRefKey(refCandidate)
              )
            : undefined);
        if (linkedHire) g.hire = linkedHire;
      }
      if (!g.invoiceData && p.invoice_data) {
        g.invoiceData = p.invoice_data;
      }
    }
  }

  const all = Array.from(groups.values());
  if (!q) {
    return all.sort((a, b) => {
      const nA = extractTransportRefNumber(a.transportRefNo) ?? 0;
      const nB = extractTransportRefNumber(b.transportRefNo) ?? 0;
      return nB - nA;
    });
  }

  // Exact normalized Ref matches first
  const qNorm = normalizeTransportRefKey(q);
  return all.sort((a, b) => {
    const aExact = normalizeTransportRefKey(a.transportRefNo) === qNorm ? 0 : 1;
    const bExact = normalizeTransportRefKey(b.transportRefNo) === qNorm ? 0 : 1;
    return aExact - bExact;
  });
}

// ============================================================================
// Sri Lanka Air Force Passes & Audit Log Operations
// ============================================================================

export async function createAirforcePass(
  params: Omit<AirforcePassRecord, "id" | "created_at" | "updated_at">
): Promise<AirforcePassRecord> {
  const pg = getPgPool();
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  const record: AirforcePassRecord = {
    id,
    pass_ref: params.pass_ref,
    driver_name: params.driver_name,
    driver_id_card: params.driver_id_card,
    vehicle_number: params.vehicle_number,
    driver_phone: params.driver_phone ?? null,
    visit_date: params.visit_date,
    status: params.status || "DRAFT",
    pdf_path: params.pdf_path ?? null,
    pdf_filename: params.pdf_filename ?? null,
    email_to: params.email_to || "passofficebia@gmail.com",
    email_subject: params.email_subject || "Day pass Approvel",
    emailed_at: params.emailed_at ?? null,
    created_by: params.created_by || "Admin",
    approved_by: params.approved_by ?? null,
    notes: params.notes ?? null,
    created_at: now,
    updated_at: now,
  };

  if (pg) {
    try {
      await pg.query(
        `INSERT INTO airforce_passes (
          id, pass_ref, driver_name, driver_id_card, vehicle_number, driver_phone,
          visit_date, status, pdf_path, pdf_filename, email_to, email_subject,
          emailed_at, created_by, approved_by, notes, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        ON CONFLICT (pass_ref) DO UPDATE SET
          driver_name = EXCLUDED.driver_name,
          driver_id_card = EXCLUDED.driver_id_card,
          vehicle_number = EXCLUDED.vehicle_number,
          driver_phone = EXCLUDED.driver_phone,
          visit_date = EXCLUDED.visit_date,
          status = EXCLUDED.status,
          pdf_path = EXCLUDED.pdf_path,
          pdf_filename = EXCLUDED.pdf_filename,
          updated_at = NOW()`,
        [
          record.id,
          record.pass_ref,
          record.driver_name,
          record.driver_id_card,
          record.vehicle_number,
          record.driver_phone,
          record.visit_date,
          record.status,
          record.pdf_path,
          record.pdf_filename,
          record.email_to,
          record.email_subject,
          record.emailed_at,
          record.created_by,
          record.approved_by,
          record.notes,
          record.created_at,
          record.updated_at,
        ]
      );
    } catch (err) {
      console.warn("Postgres insert airforce_passes failed, writing to local fallback:", err);
    }
  }

  // Also update local JSON store for dev fallback
  await mutateLocalStore((store) => {
    store.airforce_passes = store.airforce_passes || [];
    const existingIdx = store.airforce_passes.findIndex((p) => p.pass_ref === record.pass_ref);
    if (existingIdx >= 0) {
      store.airforce_passes[existingIdx] = record;
    } else {
      store.airforce_passes.unshift(record);
    }
  });

  return record;
}

export async function listAirforcePasses(limit: number = 100): Promise<AirforcePassRecord[]> {
  const pg = getPgPool();
  if (pg) {
    try {
      const res = await pg.query(
        `SELECT * FROM airforce_passes ORDER BY visit_date DESC, created_at DESC LIMIT $1`,
        [limit]
      );
      return res.rows.map((row) => ({
        ...row,
        visit_date: row.visit_date instanceof Date ? row.visit_date.toISOString().slice(0, 10) : String(row.visit_date),
        created_at: new Date(row.created_at).toISOString(),
        updated_at: new Date(row.updated_at).toISOString(),
        emailed_at: row.emailed_at ? new Date(row.emailed_at).toISOString() : null,
      }));
    } catch (err) {
      console.warn("Postgres list airforce_passes failed, using local store:", err);
    }
  }

  const store = await readLocalStore();
  return (store.airforce_passes || []).slice(0, limit);
}

export async function getAirforcePassById(id: string): Promise<AirforcePassRecord | null> {
  const pg = getPgPool();
  if (pg) {
    try {
      const res = await pg.query(
        `SELECT * FROM airforce_passes WHERE id::text = $1 OR pass_ref = $1 LIMIT 1`,
        [id]
      );
      if (res.rows.length) {
        const row = res.rows[0];
        return {
          ...row,
          visit_date: row.visit_date instanceof Date ? row.visit_date.toISOString().slice(0, 10) : String(row.visit_date),
          created_at: new Date(row.created_at).toISOString(),
          updated_at: new Date(row.updated_at).toISOString(),
          emailed_at: row.emailed_at ? new Date(row.emailed_at).toISOString() : null,
        };
      }
    } catch (err) {
      console.warn("Postgres getAirforcePassById failed, using local store:", err);
    }
  }

  const store = await readLocalStore();
  return (store.airforce_passes || []).find((p) => p.id === id || p.pass_ref === id) || null;
}

export async function updateAirforcePassStatus(
  id: string,
  status: AirforcePassRecord["status"],
  extra?: Partial<AirforcePassRecord>
): Promise<AirforcePassRecord | null> {
  const existing = await getAirforcePassById(id);
  if (!existing) return null;

  const updated: AirforcePassRecord = {
    ...existing,
    ...extra,
    status,
    updated_at: new Date().toISOString(),
  };

  const pg = getPgPool();
  if (pg) {
    try {
      await pg.query(
        `UPDATE airforce_passes SET
          status = $1,
          pdf_path = COALESCE($2, pdf_path),
          pdf_filename = COALESCE($3, pdf_filename),
          emailed_at = COALESCE($4, emailed_at),
          approved_by = COALESCE($5, approved_by),
          notes = COALESCE($6, notes),
          updated_at = NOW()
        WHERE id::text = $7 OR pass_ref = $7`,
        [
          updated.status,
          updated.pdf_path,
          updated.pdf_filename,
          updated.emailed_at,
          updated.approved_by,
          updated.notes,
          id,
        ]
      );
    } catch (err) {
      console.warn("Postgres updateAirforcePassStatus failed:", err);
    }
  }

  await mutateLocalStore((store) => {
    store.airforce_passes = store.airforce_passes || [];
    const idx = store.airforce_passes.findIndex((p) => p.id === existing.id);
    if (idx >= 0) {
      store.airforce_passes[idx] = updated;
    }
  });

  return updated;
}

// --- AIR FORCE DRIVER PROFILES (DRIVER MEMORY) ---

export async function upsertAirforceDriverProfile(params: {
  driver_name: string;
  nickname?: string;
  driver_id_card: string;
  driver_phone?: string | null;
  default_vehicle?: string | null;
  notes?: string | null;
}): Promise<AirforceDriverProfile> {
  const cleanName = params.driver_name.trim();
  const cleanNic = params.driver_id_card.trim().toUpperCase();
  const cleanNick = (params.nickname || cleanName.split(/\s+/)[0] || cleanName).toLowerCase().trim();
  const cleanPhone = params.driver_phone?.trim() || null;
  const cleanVehicle = params.default_vehicle?.trim().toUpperCase() || null;
  const now = new Date().toISOString();

  const pg = getPgPool();
  if (pg) {
    try {
      const existingRes = await pg.query(
        `SELECT * FROM airforce_driver_profiles 
         WHERE LOWER(nickname) = $1 OR LOWER(driver_name) = $2 LIMIT 1`,
        [cleanNick, cleanName.toLowerCase()]
      );

      let targetRow = existingRes.rows[0];
      if (!targetRow && cleanNic && cleanNic !== "870920326V") {
        const byNicRes = await pg.query(
          `SELECT * FROM airforce_driver_profiles WHERE driver_id_card = $1 LIMIT 1`,
          [cleanNic]
        );
        if (byNicRes.rows.length > 0) targetRow = byNicRes.rows[0];
      }

      if (targetRow) {
        const id = targetRow.id;
        const res = await pg.query(
          `UPDATE airforce_driver_profiles SET
            driver_name = $1,
            nickname = $2,
            driver_id_card = $3,
            driver_phone = COALESCE($4, driver_phone),
            default_vehicle = COALESCE($5, default_vehicle),
            notes = COALESCE($6, notes),
            updated_at = NOW()
          WHERE id = $7 RETURNING *`,
          [cleanName, cleanNick, cleanNic, cleanPhone, cleanVehicle, params.notes || null, id]
        );
        return {
          ...res.rows[0],
          created_at: new Date(res.rows[0].created_at).toISOString(),
          updated_at: new Date(res.rows[0].updated_at).toISOString(),
        };
      } else {
        const res = await pg.query(
          `INSERT INTO airforce_driver_profiles (driver_name, nickname, driver_id_card, driver_phone, default_vehicle, notes, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW()) RETURNING *`,
          [cleanName, cleanNick, cleanNic, cleanPhone, cleanVehicle, params.notes || null]
        );
        return {
          ...res.rows[0],
          created_at: new Date(res.rows[0].created_at).toISOString(),
          updated_at: new Date(res.rows[0].updated_at).toISOString(),
        };
      }
    } catch (err) {
      console.warn("Postgres upsertAirforceDriverProfile failed, using local store:", err);
    }
  }

  // Local fallback
  const store = await readLocalStore();
  store.airforce_driver_profiles = store.airforce_driver_profiles || [];
  const existingIdx = store.airforce_driver_profiles.findIndex(
    (p) =>
      p.nickname.toLowerCase() === cleanNick ||
      p.driver_id_card.toUpperCase() === cleanNic ||
      p.driver_name.toLowerCase() === cleanName.toLowerCase()
  );

  let record: AirforceDriverProfile;
  if (existingIdx >= 0) {
    const prev = store.airforce_driver_profiles[existingIdx];
    record = {
      ...prev,
      driver_name: cleanName,
      nickname: cleanNick,
      driver_id_card: cleanNic,
      driver_phone: cleanPhone || prev.driver_phone,
      default_vehicle: cleanVehicle || prev.default_vehicle,
      notes: params.notes ?? prev.notes,
      updated_at: now,
    };
    await mutateLocalStore((s) => {
      s.airforce_driver_profiles = s.airforce_driver_profiles || [];
      s.airforce_driver_profiles[existingIdx] = record;
    });
  } else {
    record = {
      id: crypto.randomUUID(),
      driver_name: cleanName,
      nickname: cleanNick,
      driver_id_card: cleanNic,
      driver_phone: cleanPhone,
      default_vehicle: cleanVehicle,
      notes: params.notes || null,
      created_at: now,
      updated_at: now,
    };
    await mutateLocalStore((s) => {
      s.airforce_driver_profiles = s.airforce_driver_profiles || [];
      s.airforce_driver_profiles.unshift(record);
    });
  }

  return record;
}

export async function findAirforceDriverProfile(search: string): Promise<AirforceDriverProfile | null> {
  const query = search.toLowerCase().trim();
  if (!query) return null;

  // Extract clean alpha tokens for name matching (ignoring command keywords)
  const stopWords = new Set([
    "pass", "airforce", "day", "make", "send", "for", "lorry", "vehicle", "from",
    "danna", "hadanna", "ekak", "heta", "today", "tomorrow", "ta", "ge", "driver",
    "nic", "phone", "number", "the", "and", "please", "aluth", "save"
  ]);
  const tokens = query
    .split(/[\s,.\-_/]+/)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length >= 2 && !stopWords.has(t));

  const allProfiles = await listAirforceDriverProfiles();
  if (allProfiles.length > 0) {
    // 1. Direct exact match on nickname, driver_name or ID card
    const exact = allProfiles.find(
      (p) =>
        p.nickname.toLowerCase() === query ||
        p.driver_name.toLowerCase() === query ||
        p.driver_id_card.toUpperCase() === query.toUpperCase()
    );
    if (exact) return exact;

    // 2. Nickname match inside query (e.g. query contains "dinesh" and nickname is "dinesh")
    const nickInside = allProfiles.find((p) => {
      const nick = p.nickname.toLowerCase();
      return nick.length >= 2 && (query.includes(nick) || nick === query);
    });
    if (nickInside) return nickInside;

    // 3. Driver full name match inside query
    const nameInside = allProfiles.find((p) => {
      const dName = p.driver_name.toLowerCase();
      return dName.length >= 3 && query.includes(dName);
    });
    if (nameInside) return nameInside;

    // 4. Token match against nickname or driver name
    for (const token of tokens) {
      const matched = allProfiles.find(
        (p) =>
          p.nickname.toLowerCase() === token ||
          p.driver_name.toLowerCase().split(/\s+/).some((part) => part.toLowerCase() === token)
      );
      if (matched) return matched;
    }

    // 5. Partial token substring match
    for (const token of tokens) {
      if (token.length >= 3) {
        const matched = allProfiles.find(
          (p) =>
            p.nickname.toLowerCase().includes(token) ||
            p.driver_name.toLowerCase().includes(token)
        );
        if (matched) return matched;
      }
    }
  }

  const pg = getPgPool();
  if (pg) {
    try {
      const res = await pg.query(
        `SELECT * FROM airforce_driver_profiles
         WHERE LOWER(nickname) = $1
            OR LOWER(driver_name) LIKE $2
            OR driver_id_card = $3
         ORDER BY updated_at DESC LIMIT 1`,
        [query, `%${query}%`, query.toUpperCase()]
      );
      if (res.rows.length > 0) {
        const row = res.rows[0];
        return {
          ...row,
          created_at: new Date(row.created_at).toISOString(),
          updated_at: new Date(row.updated_at).toISOString(),
        };
      }
    } catch (err) {
      console.warn("Postgres findAirforceDriverProfile failed, using local store:", err);
    }
  }

  return null;
}

export async function listAirforceDriverProfiles(): Promise<AirforceDriverProfile[]> {
  const pg = getPgPool();
  if (pg) {
    try {
      const res = await pg.query(`SELECT * FROM airforce_driver_profiles ORDER BY driver_name ASC`);
      return res.rows.map((row) => ({
        ...row,
        created_at: new Date(row.created_at).toISOString(),
        updated_at: new Date(row.updated_at).toISOString(),
      }));
    } catch (err) {
      console.warn("Postgres listAirforceDriverProfiles failed, using local store:", err);
    }
  }

  const store = await readLocalStore();
  return store.airforce_driver_profiles || [];
}

export async function logAudit(
  entry: Omit<AuditLogRecord, "id" | "created_at">
): Promise<AuditLogRecord> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  const record: AuditLogRecord = {
    id,
    actor_id: entry.actor_id,
    actor_name: entry.actor_name,
    action: entry.action,
    target_type: entry.target_type,
    target_id: entry.target_id,
    metadata: entry.metadata || {},
    ip_address: entry.ip_address ?? null,
    channel: entry.channel || "WEB",
    created_at: now,
  };

  const pg = getPgPool();
  if (pg) {
    try {
      await pg.query(
        `INSERT INTO audit_logs (
          id, actor_id, actor_name, action, target_type, target_id, metadata, ip_address, channel, created_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          record.id,
          record.actor_id,
          record.actor_name,
          record.action,
          record.target_type,
          record.target_id,
          JSON.stringify(record.metadata),
          record.ip_address,
          record.channel,
          record.created_at,
        ]
      );
    } catch (err) {
      console.warn("Postgres logAudit failed:", err);
    }
  }

  await mutateLocalStore((store) => {
    store.audit_logs = store.audit_logs || [];
    store.audit_logs.unshift(record);
    if (store.audit_logs.length > 500) {
      store.audit_logs = store.audit_logs.slice(0, 500);
    }
  });

  return record;
}

export async function isWaMessageDuplicate(messageId: string): Promise<boolean> {
  const pg = getPgPool();
  if (pg) {
    try {
      const res = await pg.query("SELECT message_id FROM wa_messages WHERE message_id = $1", [messageId]);
      return res.rows.length > 0;
    } catch (err) {
      markPgUnavailable(err);
    }
  }

  const store = await readLocalStore();
  return Boolean(store.wa_messages?.some((m) => m.message_id === messageId));
}

export async function recordWaMessage(entry: {
  messageId: string;
  remoteJid: string;
  senderPhone: string;
  fromMe: boolean;
  messageType?: string;
  body?: string;
  mediaUrl?: string;
  rawPayload?: any;
}): Promise<void> {
  const record: WaMessageRecord = {
    message_id: entry.messageId,
    remote_jid: entry.remoteJid,
    sender_phone: entry.senderPhone,
    from_me: entry.fromMe,
    message_type: entry.messageType || "text",
    body: entry.body ?? null,
    media_url: entry.mediaUrl ?? null,
    raw_payload: entry.rawPayload ?? null,
    processed_at: new Date().toISOString(),
  };

  const pg = getPgPool();
  if (pg) {
    try {
      await pg.query(
        `INSERT INTO wa_messages (
          message_id, remote_jid, sender_phone, from_me, message_type, body, media_url, raw_payload, processed_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT (message_id) DO NOTHING`,
        [
          record.message_id,
          record.remote_jid,
          record.sender_phone,
          record.from_me,
          record.message_type,
          record.body,
          record.media_url,
          record.raw_payload ? JSON.stringify(record.raw_payload) : null,
          record.processed_at,
        ]
      );
    } catch (err) {
      markPgUnavailable(err);
    }
  }

  await mutateLocalStore((store) => {
    store.wa_messages = store.wa_messages || [];
    if (!store.wa_messages.some((m) => m.message_id === record.message_id)) {
      store.wa_messages.unshift(record);
      if (store.wa_messages.length > 1000) {
        store.wa_messages = store.wa_messages.slice(0, 1000);
      }
    }
  });
}

export async function createPendingAction(entry: {
  phone: string;
  userId?: string | null;
  actionType: string;
  payload: Record<string, any>;
  step?: string;
  expiresInMinutes?: number;
}): Promise<PendingActionRecord> {
  const id = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + (entry.expiresInMinutes || 15) * 60 * 1000);

  const record: PendingActionRecord = {
    id,
    phone: entry.phone,
    user_id: entry.userId || null,
    action_type: entry.actionType,
    payload: entry.payload,
    step: entry.step || "CONFIRM",
    status: "PENDING",
    expires_at: expiresAt.toISOString(),
    created_at: now.toISOString(),
    updated_at: now.toISOString(),
  };

  const pg = getPgPool();
  if (pg) {
    try {
      // Cancel previous pending actions for this phone
      await pg.query(
        `UPDATE pending_actions SET status = 'CANCELLED', updated_at = NOW() WHERE phone = $1 AND status = 'PENDING'`,
        [record.phone]
      );

      await pg.query(
        `INSERT INTO pending_actions (
          id, phone, user_id, action_type, payload, step, status, expires_at, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [
          record.id,
          record.phone,
          record.user_id,
          record.action_type,
          JSON.stringify(record.payload),
          record.step,
          record.status,
          record.expires_at,
          record.created_at,
          record.updated_at,
        ]
      );
    } catch (err) {
      console.warn("Postgres createPendingAction error:", err);
    }
  }

  await mutateLocalStore((store) => {
    store.pending_actions = store.pending_actions || [];
    for (const a of store.pending_actions) {
      if (a.phone === record.phone && a.status === "PENDING") {
        a.status = "CANCELLED";
      }
    }
    store.pending_actions.unshift(record);
    if (store.pending_actions.length > 200) {
      store.pending_actions = store.pending_actions.slice(0, 200);
    }
  });

  return record;
}

export async function getActivePendingAction(phone: string): Promise<PendingActionRecord | null> {
  const pg = getPgPool();
  if (pg) {
    try {
      const res = await pg.query(
        `SELECT * FROM pending_actions
         WHERE phone = $1 AND status = 'PENDING' AND expires_at > NOW()
         ORDER BY created_at DESC LIMIT 1`,
        [phone]
      );
      if (res.rows[0]) {
        const row = res.rows[0];
        return {
          id: row.id,
          phone: row.phone,
          user_id: row.user_id,
          action_type: row.action_type,
          payload: typeof row.payload === "string" ? JSON.parse(row.payload) : (row.payload || {}),
          step: row.step,
          status: row.status,
          expires_at: typeof row.expires_at === "string" ? row.expires_at : row.expires_at?.toISOString?.(),
          created_at: typeof row.created_at === "string" ? row.created_at : row.created_at?.toISOString?.(),
          updated_at: typeof row.updated_at === "string" ? row.updated_at : row.updated_at?.toISOString?.(),
        };
      }
    } catch (err) {
      console.warn("Postgres getActivePendingAction error:", err);
    }
  }

  const store = await readLocalStore();
  const nowIso = new Date().toISOString();
  return (
    store.pending_actions?.find(
      (a) => a.phone === phone && a.status === "PENDING" && a.expires_at > nowIso
    ) || null
  );
}

export async function updatePendingActionStatus(id: string, status: PendingActionStatus): Promise<void> {
  const now = new Date().toISOString();
  const pg = getPgPool();
  if (pg) {
    try {
      await pg.query(
        `UPDATE pending_actions SET status = $1, updated_at = NOW() WHERE id = $2`,
        [status, id]
      );
    } catch (err) {
      console.warn("Postgres updatePendingActionStatus error:", err);
    }
  }

  await mutateLocalStore((store) => {
    store.pending_actions = store.pending_actions || [];
    const item = store.pending_actions.find((a) => a.id === id);
    if (item) {
      item.status = status;
      item.updated_at = now;
    }
  });
}

export async function findUserByPhone(phone: string): Promise<PortalUser | null> {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;

  // Check if Mom's number (0774139621 / 94774139621) - Recognized as Admin
  if (digits.endsWith("774139621")) {
    return {
      id: "user_mom_admin",
      username: "mom",
      full_name: "Mom",
      role: "ADMIN",
      is_active: true,
      phone: "0774139621",
      assigned_vehicle: null,
      pin_hash: "admin",
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: new Date().toISOString(),
    };
  }

  const clean94 = digits.startsWith("0") && digits.length === 10 ? `94${digits.slice(1)}` : digits;
  const clean0 = digits.startsWith("94") && digits.length === 11 ? `0${digits.slice(2)}` : digits;

  const users = await listUsers();
  for (const user of users) {
    if (!user.phone) continue;
    const uDigits = user.phone.replace(/\D/g, "");
    if (uDigits === digits || uDigits === clean94 || uDigits === clean0) {
      return user;
    }
    if (uDigits.length >= 9 && digits.length >= 9 && uDigits.slice(-9) === digits.slice(-9)) {
      return user;
    }
  }
  return null;
}

// ============================================================================
// Memorae Second Brain Operations: Reminders, Memories, Lists, Kanban Tasks
// ============================================================================

export async function createReminder(
  params: Omit<ReminderRecord, "id" | "created_at" | "updated_at">
): Promise<ReminderRecord> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  const record: ReminderRecord = {
    id,
    creator_id: params.creator_id,
    creator_name: params.creator_name,
    target_user_id: params.target_user_id ?? null,
    target_phone: params.target_phone ?? null,
    title: params.title,
    remind_at: params.remind_at,
    rrule: params.rrule ?? null,
    snoozed_until: params.snoozed_until ?? null,
    is_critical: Boolean(params.is_critical),
    status: params.status || "PENDING",
    escalated_to_sms: Boolean(params.escalated_to_sms),
    acknowledged_at: params.acknowledged_at ?? null,
    created_at: now,
    updated_at: now,
  };

  const pg = getPgPool();
  if (pg) {
    try {
      await pg.query(
        `INSERT INTO reminders (
          id, creator_id, creator_name, target_user_id, target_phone, title, remind_at,
          rrule, snoozed_until, is_critical, status, escalated_to_sms, acknowledged_at,
          created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
        [
          record.id,
          record.creator_id,
          record.creator_name,
          record.target_user_id,
          record.target_phone,
          record.title,
          record.remind_at,
          record.rrule,
          record.snoozed_until,
          record.is_critical,
          record.status,
          record.escalated_to_sms,
          record.acknowledged_at,
          record.created_at,
          record.updated_at,
        ]
      );
    } catch (err) {
      console.warn("Postgres createReminder error:", err);
    }
  }

  await mutateLocalStore((store) => {
    store.reminders = store.reminders || [];
    store.reminders.unshift(record);
  });

  return record;
}

export async function getDueReminders(): Promise<ReminderRecord[]> {
  const now = new Date().toISOString();
  const pg = getPgPool();
  if (pg) {
    try {
      const res = await pg.query(
        `SELECT * FROM reminders
         WHERE status = 'PENDING' AND (remind_at <= NOW() OR (snoozed_until IS NOT NULL AND snoozed_until <= NOW()))
         ORDER BY remind_at ASC`
      );
      if (res.rows.length) {
        return res.rows.map((r) => ({
          ...r,
          remind_at: typeof r.remind_at === "string" ? r.remind_at : r.remind_at?.toISOString?.(),
          snoozed_until: typeof r.snoozed_until === "string" ? r.snoozed_until : r.snoozed_until?.toISOString?.(),
          acknowledged_at: typeof r.acknowledged_at === "string" ? r.acknowledged_at : r.acknowledged_at?.toISOString?.(),
          created_at: typeof r.created_at === "string" ? r.created_at : r.created_at?.toISOString?.(),
          updated_at: typeof r.updated_at === "string" ? r.updated_at : r.updated_at?.toISOString?.(),
        }));
      }
    } catch (err) {
      console.warn("Postgres getDueReminders error:", err);
    }
  }

  const store = await readLocalStore();
  return (store.reminders || []).filter(
    (r) =>
      r.status === "PENDING" &&
      (r.remind_at <= now || (r.snoozed_until && r.snoozed_until <= now))
  );
}

export async function updateReminderStatus(
  id: string,
  status: ReminderStatus,
  patch?: Partial<ReminderRecord>
): Promise<void> {
  const now = new Date().toISOString();
  const pg = getPgPool();
  if (pg) {
    try {
      await pg.query(
        `UPDATE reminders SET
          status = $1,
          snoozed_until = COALESCE($2, snoozed_until),
          escalated_to_sms = COALESCE($3, escalated_to_sms),
          acknowledged_at = COALESCE($4, acknowledged_at),
          updated_at = NOW()
         WHERE id = $5`,
        [status, patch?.snoozed_until ?? null, patch?.escalated_to_sms ?? null, patch?.acknowledged_at ?? null, id]
      );
    } catch (err) {
      console.warn("Postgres updateReminderStatus error:", err);
    }
  }

  await mutateLocalStore((store) => {
    store.reminders = store.reminders || [];
    const item = store.reminders.find((r) => r.id === id);
    if (item) {
      item.status = status;
      if (patch?.snoozed_until !== undefined) item.snoozed_until = patch.snoozed_until;
      if (patch?.escalated_to_sms !== undefined) item.escalated_to_sms = patch.escalated_to_sms;
      if (patch?.acknowledged_at !== undefined) item.acknowledged_at = patch.acknowledged_at;
      item.updated_at = now;
    }
  });
}

export async function listUserReminders(userIdOrPhone: string): Promise<ReminderRecord[]> {
  const store = await readLocalStore();
  return (store.reminders || []).filter(
    (r) => r.creator_id === userIdOrPhone || r.target_user_id === userIdOrPhone || r.target_phone === userIdOrPhone
  );
}

export async function deleteReminder(reminderId: string): Promise<ReminderRecord | null> {
  const pg = getPgPool();
  let deleted: ReminderRecord | null = null;
  if (pg) {
    try {
      const res = await pg.query("DELETE FROM reminders WHERE id = $1 RETURNING *", [reminderId]);
      if (res.rows.length) {
        deleted = res.rows[0];
      }
    } catch (err) {
      console.warn("Postgres deleteReminder error:", err);
    }
  }

  await mutateLocalStore((store) => {
    store.reminders = store.reminders || [];
    const idx = store.reminders.findIndex((r) => r.id === reminderId);
    if (idx >= 0) {
      const [removed] = store.reminders.splice(idx, 1);
      if (!deleted) deleted = removed;
    }
  });

  return deleted;
}

export async function cancelReminderByTitle(ownerId: string, titleQuery?: string): Promise<ReminderRecord | null> {
  const reminders = await listUserReminders(ownerId);
  const pending = reminders.filter((r) => r.status === "PENDING" || r.status === "NOTIFIED");
  if (!pending.length) return null;
  let target: ReminderRecord | undefined;
  if (titleQuery?.trim()) {
    const q = titleQuery.toLowerCase().trim();
    target = pending.find((r) => r.title.toLowerCase().includes(q));
  }
  if (!target) {
    target = pending[0];
  }
  await updateReminderStatus(target.id, "CANCELLED");
  return target;
}

export async function createMemory(
  params: Omit<MemoryRecord, "id" | "created_at" | "updated_at">
): Promise<MemoryRecord> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  const record: MemoryRecord = {
    id,
    owner_id: params.owner_id,
    bubble_id: params.bubble_id ?? null,
    source_type: params.source_type || "TEXT",
    content_text: params.content_text,
    summary: params.summary ?? null,
    extracted_metadata: params.extracted_metadata || {},
    source_url: params.source_url ?? null,
    media_path: params.media_path ?? null,
    is_archived: Boolean(params.is_archived),
    created_at: now,
    updated_at: now,
  };

  const pg = getPgPool();
  if (pg) {
    try {
      await pg.query(
        `INSERT INTO memories (
          id, owner_id, bubble_id, source_type, content_text, summary,
          extracted_metadata, source_url, media_path, is_archived, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          record.id,
          record.owner_id,
          record.bubble_id,
          record.source_type,
          record.content_text,
          record.summary,
          JSON.stringify(record.extracted_metadata),
          record.source_url,
          record.media_path,
          record.is_archived,
          record.created_at,
          record.updated_at,
        ]
      );
    } catch (err) {
      console.warn("Postgres createMemory error:", err);
    }
  }

  await mutateLocalStore((store) => {
    store.memories = store.memories || [];
    store.memories.unshift(record);
  });

  return record;
}

export async function searchMemories(ownerId: string, query: string): Promise<MemoryRecord[]> {
  const stopWords = new Set([
    "what", "is", "my", "the", "a", "an", "where", "who", "when", "why", "how", "tell", "show", "did", "we", "for",
    "eka", "mokakda", "monawada", "monada", "kiyanna", "kiyapan", "mata", "mage", "ko", "thiyenne",
    "මගේ", "මට", "මොකක්ද", "මොනවද", "කියන්න", "කෝ", "තියෙන්නේ",
  ]);
  const rawTerms = query
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  const filteredTerms = rawTerms.filter((w) => w.length > 1 && !stopWords.has(w));
  const terms = filteredTerms.length > 0 ? filteredTerms : rawTerms;
  if (terms.length === 0) return [];

  const store = await readLocalStore();
  const matched = (store.memories || []).filter((m) => {
    if ((m.owner_id !== ownerId && !m.is_shared && ownerId !== "all") || m.is_archived) return false;
    const text = `${m.content_text} ${m.summary || ""}`.toLowerCase();
    return terms.some((t) => text.includes(t));
  });

  return matched.sort((a, b) => {
    const aText = `${a.content_text} ${a.summary || ""}`.toLowerCase();
    const bText = `${b.content_text} ${b.summary || ""}`.toLowerCase();
    const aScore = terms.filter((t) => aText.includes(t)).length;
    const bScore = terms.filter((t) => bText.includes(t)).length;
    return bScore - aScore;
  });
}

export async function getUserOrCreateList(ownerId: string, title = "Personal Checklist"): Promise<UserListRecord> {
  const store = await readLocalStore();
  store.user_lists = store.user_lists || [];
  let existing = store.user_lists.find(
    (l) =>
      l.owner_id === ownerId &&
      (l.title.toLowerCase() === title.toLowerCase() ||
        l.title.toLowerCase() === "personal checklist" ||
        l.title.toLowerCase() === "to-do list")
  );
  if (!existing) {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    existing = {
      id,
      owner_id: ownerId,
      title,
      is_shared: false,
      items: [],
      created_at: now,
    };
    await mutateLocalStore((s) => {
      s.user_lists = s.user_lists || [];
      s.user_lists.push(existing!);
    });
  }
  return existing;
}

export async function addListItem(listId: string, itemText: string): Promise<UserListItemRecord> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const newItem: UserListItemRecord = {
    id,
    list_id: listId,
    item_text: itemText,
    is_checked: false,
    position: 0,
    created_at: now,
  };

  await mutateLocalStore((store) => {
    store.user_lists = store.user_lists || [];
    const list = store.user_lists.find((l) => l.id === listId);
    if (list) {
      list.items = list.items || [];
      newItem.position = list.items.length;
      list.items.push(newItem);
    }
  });

  return newItem;
}

export async function getUserOrCreateTaskBoard(ownerId: string): Promise<TaskBoardRecord> {
  const store = await readLocalStore();
  const boards = store.task_boards || [];
  let board = boards.find((b: TaskBoardRecord) => b.owner_id === ownerId);
  if (!board) {
    board = {
      id: crypto.randomUUID(),
      owner_id: ownerId,
      title: "Chithila & Seranex Action Board",
      is_shared: false,
      created_at: new Date().toISOString(),
    };
    await mutateLocalStore((s) => {
      s.task_boards = s.task_boards || [];
      s.task_boards.push(board!);
    });
  }
  return board;
}

export async function createUserTask(params: {
  boardId: string;
  ownerId: string;
  title: string;
  columnStatus?: KanbanColumnStatus;
  dueDate?: string;
  priority?: TaskPriority;
}): Promise<UserTaskRecord> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();

  const record: UserTaskRecord = {
    id,
    board_id: params.boardId,
    owner_id: params.ownerId,
    title: params.title,
    column_status: params.columnStatus || "QUEUE",
    due_date: params.dueDate ?? null,
    priority: params.priority || "MEDIUM",
    created_at: now,
    updated_at: now,
  };

  await mutateLocalStore((store) => {
    store.user_tasks = store.user_tasks || [];
    store.user_tasks.unshift(record);
  });

  return record;
}

export async function listUserTasks(
  ownerId: string,
  columnStatus?: KanbanColumnStatus
): Promise<UserTaskRecord[]> {
  const store = await readLocalStore();
  return (store.user_tasks || []).filter(
    (t) => t.owner_id === ownerId && (!columnStatus || t.column_status === columnStatus)
  );
}

export async function listAllMemories(ownerId?: string): Promise<MemoryRecord[]> {
  const store = await readLocalStore();
  return (store.memories || []).filter(
    (m) => (!ownerId || m.owner_id === ownerId) && !m.is_archived
  );
}

export async function findLatestMemoryWithMedia(params: {
  ownerId?: string;
  type?: "DOCUMENT" | "IMAGE" | "RECEIPT" | "ANY";
  query?: string;
}): Promise<MemoryRecord | null> {
  const store = await readLocalStore();
  const all = (store.memories || []).filter((m) => !m.is_archived && Boolean(m.media_path));

  // Sort newest first
  all.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  if (all.length === 0) return null;

  const q = (params.query || "").toLowerCase().trim();
  const targetType = params.type || "ANY";

  for (const m of all) {
    if (params.ownerId && m.owner_id !== params.ownerId) {
      // In family setup, allow fallback if single-family device
    }

    const text = (m.content_text || "").toLowerCase();
    const fileName = ((m.extracted_metadata?.fileName as string) || "").toLowerCase();
    const isDoc =
      m.source_type === "PDF" ||
      Boolean(m.extracted_metadata?.isDocument) ||
      fileName.endsWith(".pdf") ||
      fileName.endsWith(".doc") ||
      fileName.endsWith(".docx");
    const isReceipt =
      Boolean(m.extracted_metadata?.isReceipt) ||
      text.includes("receipt") ||
      text.includes("bill") ||
      text.includes("invoice");
    const isImg =
      m.source_type === "IMAGE" ||
      fileName.endsWith(".jpg") ||
      fileName.endsWith(".jpeg") ||
      fileName.endsWith(".png") ||
      fileName.endsWith(".webp");

    if (targetType === "DOCUMENT" && !isDoc && !isReceipt) continue;
    if (targetType === "RECEIPT" && !isReceipt) continue;
    if (targetType === "IMAGE" && !isImg && !isReceipt) continue;

    if (!q) return m;

    if (text.includes(q) || fileName.includes(q)) {
      return m;
    }
  }

  // Fallback to newest item matching the requested type
  for (const m of all) {
    const text = (m.content_text || "").toLowerCase();
    const fileName = ((m.extracted_metadata?.fileName as string) || "").toLowerCase();
    const isDoc =
      m.source_type === "PDF" ||
      Boolean(m.extracted_metadata?.isDocument) ||
      fileName.endsWith(".pdf") ||
      fileName.endsWith(".doc") ||
      fileName.endsWith(".docx");
    const isReceipt =
      Boolean(m.extracted_metadata?.isReceipt) ||
      text.includes("receipt") ||
      text.includes("bill") ||
      text.includes("invoice");
    const isImg =
      m.source_type === "IMAGE" ||
      fileName.endsWith(".jpg") ||
      fileName.endsWith(".jpeg") ||
      fileName.endsWith(".png") ||
      fileName.endsWith(".webp");

    if (targetType === "DOCUMENT" && (isDoc || isReceipt)) return m;
    if (targetType === "RECEIPT" && isReceipt) return m;
    if (targetType === "IMAGE" && (isImg || isReceipt)) return m;
  }

  return all[0] || null;
}

export async function deleteMemory(memoryId: string): Promise<boolean> {
  const pg = getPgPool();
  if (pg) {
    try {
      await pg.query("DELETE FROM memories WHERE id = $1", [memoryId]);
    } catch {}
  }
  let deleted = false;
  await mutateLocalStore((store) => {
    store.memories = store.memories || [];
    const idx = store.memories.findIndex((m) => m.id === memoryId);
    if (idx >= 0) {
      store.memories.splice(idx, 1);
      deleted = true;
    }
  });
  return deleted;
}

export async function listAllLists(ownerId: string): Promise<UserListRecord[]> {
  const store = await readLocalStore();
  return (store.user_lists || []).filter((l) => l.owner_id === ownerId || l.is_shared);
}

export async function toggleListItem(listId: string, itemId: string, isChecked: boolean): Promise<void> {
  await mutateLocalStore((store) => {
    store.user_lists = store.user_lists || [];
    const list = store.user_lists.find((l) => l.id === listId);
    if (list && list.items) {
      const item = list.items.find((i) => i.id === itemId);
      if (item) {
        item.is_checked = isChecked;
      }
    }
  });
}

export async function clearCompletedListItems(listId: string): Promise<number> {
  let clearedCount = 0;
  await mutateLocalStore((store) => {
    store.user_lists = store.user_lists || [];
    const list = store.user_lists.find((l) => l.id === listId);
    if (list && list.items) {
      const before = list.items.length;
      list.items = list.items.filter((i) => !i.is_checked);
      clearedCount = before - list.items.length;
    }
  });
  return clearedCount;
}

export async function updateTaskColumn(taskId: string, columnStatus: KanbanColumnStatus): Promise<void> {
  await mutateLocalStore((store) => {
    store.user_tasks = store.user_tasks || [];
    const task = store.user_tasks.find((t) => t.id === taskId);
    if (task) {
      task.column_status = columnStatus;
      task.updated_at = new Date().toISOString();
    }
  });
}

export async function deleteListItem(listId: string, itemId: string): Promise<boolean> {
  let deleted = false;
  await mutateLocalStore((store) => {
    store.user_lists = store.user_lists || [];
    const list = store.user_lists.find((l) => l.id === listId);
    if (list && list.items) {
      const idx = list.items.findIndex((i) => i.id === itemId);
      if (idx >= 0) {
        list.items.splice(idx, 1);
        deleted = true;
      }
    }
  });
  return deleted;
}

export async function deleteUserTask(taskId: string): Promise<UserTaskRecord | null> {
  let deleted: UserTaskRecord | null = null;
  await mutateLocalStore((store) => {
    store.user_tasks = store.user_tasks || [];
    const idx = store.user_tasks.findIndex((t) => t.id === taskId);
    if (idx >= 0) {
      const [removed] = store.user_tasks.splice(idx, 1);
      deleted = removed;
    }
  });
  return deleted;
}

export async function deleteUserTaskByTitle(ownerId: string, titleQuery?: string): Promise<UserTaskRecord | null> {
  const tasks = await listUserTasks(ownerId);
  if (!tasks.length) return null;
  let target: UserTaskRecord | undefined;
  if (titleQuery?.trim()) {
    const q = titleQuery.toLowerCase().trim();
    target = tasks.find((t) => t.title.toLowerCase().includes(q));
  }
  if (!target) {
    target = tasks[0];
  }
  return await deleteUserTask(target.id);
}

// ============================================================================
// Home & Family Financial Manager: Multi-Member Expenses & Monthly Summaries
// ============================================================================

export async function createFamilyExpense(params: {
  ownerId?: string;
  member: FamilyMember;
  amount: number;
  category: string;
  description: string;
  expenseDate?: string;
}): Promise<FamilyExpenseRecord> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(new Date());
  const expenseDate = params.expenseDate || todayStr;

  const record: FamilyExpenseRecord = {
    id,
    owner_id: params.ownerId || "SYSTEM",
    member: params.member,
    amount: Math.abs(Number(params.amount) || 0),
    category: params.category?.trim() || "General",
    description: params.description?.trim() || "Expense",
    expense_date: expenseDate,
    created_at: now,
    updated_at: now,
  };

  const pg = getPgPool();
  if (pg) {
    try {
      await pg.query(
        `INSERT INTO family_expenses (
          id, owner_id, member, amount, category, description, expense_date, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [
          record.id,
          record.owner_id,
          record.member,
          record.amount,
          record.category,
          record.description,
          record.expense_date,
          record.created_at,
          record.updated_at,
        ]
      );
    } catch (err) {
      console.warn("[Postgres createFamilyExpense error]", err);
    }
  }

  await mutateLocalStore((store) => {
    store.family_expenses = store.family_expenses || [];
    store.family_expenses.unshift(record);
  });

  return record;
}

export async function listFamilyExpenses(params?: {
  ownerId?: string;
  member?: FamilyMember | "ALL";
  month?: string; // YYYY-MM
  limit?: number;
}): Promise<FamilyExpenseRecord[]> {
  const pg = getPgPool();
  if (pg) {
    try {
      let query = `SELECT * FROM family_expenses WHERE 1=1`;
      const args: any[] = [];

      if (params?.member && params.member !== "ALL") {
        args.push(params.member);
        query += ` AND member = $${args.length}`;
      }

      if (params?.month) {
        args.push(`${params.month}%`);
        query += ` AND expense_date::text LIKE $${args.length}`;
      }

      query += ` ORDER BY expense_date DESC, created_at DESC`;

      if (params?.limit) {
        args.push(params.limit);
        query += ` LIMIT $${args.length}`;
      }

      const res = await pg.query(query, args);
      if (res.rows) {
        return res.rows.map((r: any) => ({
          id: r.id,
          owner_id: r.owner_id,
          member: r.member as FamilyMember,
          amount: Number(r.amount) || 0,
          category: r.category,
          description: r.description,
          expense_date: r.expense_date instanceof Date ? r.expense_date.toISOString().slice(0, 10) : String(r.expense_date),
          created_at: r.created_at,
          updated_at: r.updated_at,
        }));
      }
    } catch (err) {
      console.warn("[Postgres listFamilyExpenses fallback to local]", err);
    }
  }

  const store = await readLocalStore();
  let expenses = store.family_expenses || [];

  if (params?.member && params.member !== "ALL") {
    expenses = expenses.filter((e) => e.member === params.member);
  }

  if (params?.month) {
    expenses = expenses.filter((e) => e.expense_date.startsWith(params.month!));
  }

  if (params?.limit) {
    expenses = expenses.slice(0, params.limit);
  }

  return expenses;
}

export async function deleteFamilyExpense(id: string): Promise<FamilyExpenseRecord | null> {
  const pg = getPgPool();
  let deletedRecord: FamilyExpenseRecord | null = null;
  if (pg) {
    try {
      const res = await pg.query("DELETE FROM family_expenses WHERE id = $1 RETURNING *", [id]);
      if (res.rows && res.rows.length > 0) {
        const r = res.rows[0];
        deletedRecord = {
          id: r.id,
          owner_id: r.owner_id,
          member: r.member as FamilyMember,
          amount: Number(r.amount) || 0,
          category: r.category,
          description: r.description,
          expense_date: r.expense_date instanceof Date ? r.expense_date.toISOString().slice(0, 10) : String(r.expense_date),
          created_at: r.created_at,
          updated_at: r.updated_at,
        };
      }
    } catch (err) {
      console.warn("[Postgres deleteFamilyExpense error]", err);
    }
  }

  await mutateLocalStore((store) => {
    store.family_expenses = store.family_expenses || [];
    const idx = store.family_expenses.findIndex((e) => e.id === id);
    if (idx >= 0) {
      const [removed] = store.family_expenses.splice(idx, 1);
      if (!deletedRecord) deletedRecord = removed;
    }
  });

  return deletedRecord;
}

export async function deleteLatestFamilyExpense(params?: {
  ownerId?: string;
  member?: FamilyMember | "ALL";
  amount?: number;
  descriptionQuery?: string;
}): Promise<FamilyExpenseRecord | null> {
  const expenses = await listFamilyExpenses({
    member: params?.member,
    limit: 500,
  });
  if (!expenses.length) return null;

  // Scope softly to ownerId when matching records exist, otherwise check household list
  const scoped =
    params?.ownerId && expenses.some((e) => e.owner_id === params.ownerId)
      ? expenses.filter((e) => e.owner_id === params.ownerId)
      : expenses;

  const stopWords = new Set([
    "delete", "remove", "cancel", "undo", "clear", "expense", "expenses", "viyadam", "wiyadam", "viyadama", "wiyadama",
    "bill", "last", "anthima", "eka", "ain", "karanna", "kranna", "makanna", "waradila", "damma", "damme", "accidentally",
    "added", "that", "the", "my", "rs", "lkr", "වියදම", "වියදම්", "අන්තිම", "මකන්න", "අයින්", "කරන්න", "වැරදිලා", "දැම්මා",
  ]);

  const cleanedTerms = (params?.descriptionQuery || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !stopWords.has(w) && !/^\d+$/.test(w));

  let target: FamilyExpenseRecord | undefined;

  if (params?.amount && cleanedTerms.length > 0) {
    target = scoped.find(
      (e) =>
        Math.abs(e.amount - params.amount!) < 1 &&
        cleanedTerms.some(
          (t) => e.description.toLowerCase().includes(t) || e.category.toLowerCase().includes(t)
        )
    );
  }
  if (!target && params?.amount) {
    target = scoped.find((e) => Math.abs(e.amount - params.amount!) < 1);
  }
  if (!target && cleanedTerms.length > 0) {
    target = scoped.find((e) =>
      cleanedTerms.some(
        (t) => e.description.toLowerCase().includes(t) || e.category.toLowerCase().includes(t)
      )
    );
  }
  if (!target && params?.descriptionQuery && !params?.amount && cleanedTerms.length === 0) {
    target = scoped[0]; // Generic "delete last expense" / "වැරදිලා දැම්ම වියදම අයින් කරන්න"
  }
  if (!target && !params?.descriptionQuery && !params?.amount) {
    target = scoped[0];
  }

  if (target) {
    return await deleteFamilyExpense(target.id);
  }
  return null;
}

export async function clearAllFamilyExpenses(params?: {
  ownerId?: string;
  member?: FamilyMember | "ALL";
}): Promise<{ deletedCount: number; deletedTotal: number }> {
  const existing = await listFamilyExpenses({
    member: params?.member,
    limit: 5000,
  });

  const targetMember = params?.member && params.member !== "ALL" ? params.member : undefined;
  let pgDeletedCount = 0;
  let pgDeletedTotal = 0;

  const pg = getPgPool();
  if (pg) {
    try {
      const sql = targetMember
        ? "DELETE FROM family_expenses WHERE member = $1 RETURNING amount"
        : "DELETE FROM family_expenses RETURNING amount";
      const res = await pg.query(sql, targetMember ? [targetMember] : []);
      pgDeletedCount = res.rowCount || res.rows.length;
      pgDeletedTotal = res.rows.reduce((sum: number, r: any) => sum + (Number(r.amount) || 0), 0);
    } catch (err) {
      console.warn("[Postgres clearAllFamilyExpenses error]", err);
    }
  }

  let localDeletedCount = 0;
  let localDeletedTotal = 0;
  await mutateLocalStore((store) => {
    store.family_expenses = store.family_expenses || [];
    if (targetMember) {
      const toRemove = store.family_expenses.filter((e) => e.member === targetMember);
      localDeletedCount = toRemove.length;
      localDeletedTotal = toRemove.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      store.family_expenses = store.family_expenses.filter((e) => e.member !== targetMember);
    } else {
      localDeletedCount = store.family_expenses.length;
      localDeletedTotal = store.family_expenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
      store.family_expenses = [];
    }
  });

  return {
    deletedCount: pgDeletedCount || localDeletedCount || existing.length,
    deletedTotal:
      pgDeletedTotal ||
      localDeletedTotal ||
      existing.reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
  };
}

export async function getFamilyExpenseMonthlySummary(params?: {
  monthStr?: string; // YYYY-MM (e.g. "2026-12")
  member?: FamilyMember | "ALL";
}): Promise<FamilyExpenseMonthlySummary> {
  const now = new Date();
  const currentMonthStr = params?.monthStr || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(now).slice(0, 7);
  const [yearStr, monthNumStr] = currentMonthStr.split("-");
  const year = Number(yearStr) || now.getFullYear();
  const month = Number(monthNumStr) || now.getMonth() + 1;

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const monthName = monthNames[month - 1] || "Current Month";

  const allExpenses = await listFamilyExpenses({ month: currentMonthStr });

  let totalAmount = 0;
  const byMember: Record<FamilyMember, number> = {
    ME: 0,
    MOM: 0,
    DAD: 0,
    HOME: 0,
    OTHER: 0,
  };
  const byCategory: Record<string, number> = {};

  for (const exp of allExpenses) {
    const amt = Number(exp.amount) || 0;
    totalAmount += amt;

    const m = (exp.member || "ME") as FamilyMember;
    byMember[m] = (byMember[m] || 0) + amt;

    const cat = exp.category || "General";
    byCategory[cat] = (byCategory[cat] || 0) + amt;
  }

  const filteredRecent = params?.member && params.member !== "ALL"
    ? allExpenses.filter((e) => e.member === params.member).slice(0, 10)
    : allExpenses.slice(0, 10);

  return {
    year,
    month,
    monthName,
    totalAmount,
    byMember,
    byCategory,
    recentExpenses: filteredRecent,
  };
}

export async function getFamilyExpenseDailySummary(dateStr?: string): Promise<{
  date: string;
  total: number;
  byMember: Record<FamilyMember, number>;
  items: FamilyExpenseRecord[];
}> {
  const targetDate = dateStr || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(new Date());
  const monthStr = targetDate.slice(0, 7);
  const allInMonth = await listFamilyExpenses({ month: monthStr });
  const items = allInMonth.filter((e) => e.expense_date === targetDate);

  let total = 0;
  const byMember: Record<FamilyMember, number> = {
    ME: 0,
    MOM: 0,
    DAD: 0,
    HOME: 0,
    OTHER: 0,
  };

  for (const it of items) {
    const amt = Number(it.amount) || 0;
    total += amt;
    const m = (it.member || "ME") as FamilyMember;
    byMember[m] = (byMember[m] || 0) + amt;
  }

  return {
    date: targetDate,
    total,
    byMember,
    items,
  };
}

// ============================================================================
// MEMORAE HABIT TRACKER & DAILY ROUTINES
// ============================================================================

export async function listUserHabits(ownerId: string): Promise<UserHabitRecord[]> {
  const store = await readLocalStore();
  const habits = (store.user_habits || []).filter((h) => h.owner_id === ownerId && h.is_active !== false);
  return habits;
}

export async function createUserHabit(params: {
  ownerId: string;
  title: string;
  frequency?: "DAILY" | "WEEKLY";
}): Promise<UserHabitRecord> {
  const store = await readLocalStore();
  store.user_habits = store.user_habits || [];

  const existing = store.user_habits.find(
    (h) => h.owner_id === params.ownerId && h.title.toLowerCase() === params.title.trim().toLowerCase()
  );
  if (existing) {
    existing.is_active = true;
    existing.updated_at = new Date().toISOString();
    await writeLocalStore(store);
    return existing;
  }

  const newHabit: UserHabitRecord = {
    id: crypto.randomUUID(),
    owner_id: params.ownerId,
    title: params.title.trim(),
    frequency: params.frequency || "DAILY",
    streak_count: 0,
    last_completed_date: null,
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  store.user_habits.push(newHabit);
  await writeLocalStore(store);
  return newHabit;
}

export async function logHabitCompletion(params: {
  ownerId: string;
  habitTitleOrId: string;
  notes?: string;
  dateStr?: string;
}): Promise<{ habit: UserHabitRecord; alreadyDoneToday: boolean }> {
  const store = await readLocalStore();
  store.user_habits = store.user_habits || [];
  store.habit_logs = store.habit_logs || [];

  const todayStr = params.dateStr || new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(new Date());

  const search = params.habitTitleOrId.trim().toLowerCase();
  let habit = store.user_habits.find(
    (h) => h.owner_id === params.ownerId && (h.id === params.habitTitleOrId || h.title.toLowerCase().includes(search))
  );

  if (!habit) {
    // Auto-create habit if not existing
    habit = {
      id: crypto.randomUUID(),
      owner_id: params.ownerId,
      title: params.habitTitleOrId.trim(),
      frequency: "DAILY",
      streak_count: 0,
      last_completed_date: null,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    store.user_habits.push(habit);
  }

  const existingLog = store.habit_logs.find(
    (l) => l.owner_id === params.ownerId && l.habit_id === habit!.id && l.completed_date === todayStr
  );

  if (existingLog) {
    return { habit, alreadyDoneToday: true };
  }

  store.habit_logs.push({
    id: crypto.randomUUID(),
    habit_id: habit.id,
    owner_id: params.ownerId,
    completed_date: todayStr,
    notes: params.notes || null,
    created_at: new Date().toISOString(),
  });

  // Calculate streak: check if completed yesterday
  const yesterday = new Date(Date.now() - 86400000);
  const yesterdayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(yesterday);

  if (habit.last_completed_date === yesterdayStr) {
    habit.streak_count = (habit.streak_count || 0) + 1;
  } else if (habit.last_completed_date !== todayStr) {
    habit.streak_count = 1;
  }

  habit.last_completed_date = todayStr;
  habit.updated_at = new Date().toISOString();

  await writeLocalStore(store);
  return { habit, alreadyDoneToday: false };
}

export async function getUserHabitSummary(ownerId: string): Promise<{
  habits: Array<{
    id: string;
    title: string;
    streak: number;
    doneToday: boolean;
  }>;
  totalHabits: number;
  completedTodayCount: number;
}> {
  const store = await readLocalStore();
  const habits = (store.user_habits || []).filter((h) => h.owner_id === ownerId && h.is_active !== false);
  const todayStr = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Colombo" }).format(new Date());

  const logs = store.habit_logs || [];
  const completedTodayHabitIds = new Set(
    logs.filter((l) => l.owner_id === ownerId && l.completed_date === todayStr).map((l) => l.habit_id)
  );

  const habitSummary = habits.map((h) => ({
    id: h.id,
    title: h.title,
    streak: h.streak_count || 0,
    doneToday: completedTodayHabitIds.has(h.id) || h.last_completed_date === todayStr,
  }));

  const completedTodayCount = habitSummary.filter((h) => h.doneToday).length;

  return {
    habits: habitSummary,
    totalHabits: habitSummary.length,
    completedTodayCount,
  };
}

// ============================================================================
// MEMORAE AUTOPILOT RULES ENGINE (IF-THIS-THEN-THAT AUTOMATIONS)
// ============================================================================

export async function listAutopilotRules(ownerId: string): Promise<AutopilotRuleRecord[]> {
  const store = await readLocalStore();
  store.autopilot_rules = store.autopilot_rules || [];

  // Provide default pre-configured smart rules if empty
  if (store.autopilot_rules.filter((r) => r.owner_id === ownerId).length === 0) {
    const defaultRules: AutopilotRuleRecord[] = [
      {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        rule_name: "Unpaid Invoice Overdue Alert (14+ Days)",
        trigger_type: "INVOICE_UNPAID_THRESHOLD",
        condition_json: { daysThreshold: 14 },
        action_description: "Alert me when any transport invoice is unpaid for over 14 days",
        is_enabled: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        rule_name: "Family Budget Threshold Alert (LKR 100,000)",
        trigger_type: "EXPENSE_BUDGET_EXCEEDED",
        condition_json: { monthlyThreshold: 100000 },
        action_description: "Notify me when total family expenses exceed LKR 100,000 this month",
        is_enabled: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      {
        id: crypto.randomUUID(),
        owner_id: ownerId,
        rule_name: "Monday Morning Weekly Briefing",
        trigger_type: "WEEKLY_BRIEFING_MONDAY",
        condition_json: { dayOfWeek: 1, hour: 8 },
        action_description: "Deliver complete weekly briefing every Monday morning at 8:00 AM",
        is_enabled: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
    ];
    store.autopilot_rules.push(...defaultRules);
    await writeLocalStore(store);
  }

  return store.autopilot_rules.filter((r) => r.owner_id === ownerId);
}

export async function createAutopilotRule(params: {
  ownerId: string;
  ruleName: string;
  triggerType: AutopilotTriggerType;
  conditionJson?: Record<string, any>;
  actionDescription: string;
}): Promise<AutopilotRuleRecord> {
  const store = await readLocalStore();
  store.autopilot_rules = store.autopilot_rules || [];

  const rule: AutopilotRuleRecord = {
    id: crypto.randomUUID(),
    owner_id: params.ownerId,
    rule_name: params.ruleName.trim(),
    trigger_type: params.triggerType,
    condition_json: params.conditionJson || null,
    action_description: params.actionDescription.trim(),
    is_enabled: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  store.autopilot_rules.push(rule);
  await writeLocalStore(store);
  return rule;
}

export async function toggleAutopilotRule(
  ownerId: string,
  ruleIdOrName: string,
  enable?: boolean
): Promise<{ rule: AutopilotRuleRecord | null; success: boolean }> {
  const store = await readLocalStore();
  store.autopilot_rules = store.autopilot_rules || [];

  const rule = store.autopilot_rules.find(
    (r) => r.owner_id === ownerId && (r.id === ruleIdOrName || r.rule_name.toLowerCase().includes(ruleIdOrName.toLowerCase()))
  );

  if (!rule) return { rule: null, success: false };

  rule.is_enabled = enable !== undefined ? enable : !rule.is_enabled;
  rule.updated_at = new Date().toISOString();
  await writeLocalStore(store);

  return { rule, success: true };
}

// ============================================================================
// MEMORAE DAILY ROUTINES & SCHOOL-STYLE TIMETABLES
// ============================================================================

export function getAmmiDefaultTimetable(ownerId: string = "admin"): UserTimetableRecord {
  return {
    id: "timetable-ammi-default",
    owner_id: ownerId,
    person_name: "Ammi",
    phone: "94774139621",
    title: "අම්මාගේ සඳුදා - සිකුරාදා දින චර්යාව (Daily Routine Timetable)",
    description: "Ammi's Mon-Fri routine: interval cooking, washing machine batches, tailoring, dinner before 7 PM, sleep at 9 PM.",
    days_range: "MON_TO_FRI",
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    slots: [
      {
        id: "slot-1",
        startTime: "04:00",
        endTime: "05:30",
        timeLabel: "04:00 AM – 05:30 AM",
        activity: "අවදිවීම සහ දරුවන්ට පාසල් කෑම (ඉන්ටර්වල් එකට)",
        category: "COOKING",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "පාන්දර 4:00 ට නැගිටීම. බබාලාට ඉන්ටර්වල් එකට ගෙනියන්න කෙටි කෑම පිළියෙල කිරීම.",
      },
      {
        id: "slot-2",
        startTime: "05:30",
        endTime: "07:00",
        timeLabel: "05:30 AM – 07:00 AM",
        activity: "රෙදි සේදීම (1 වන වටය) සහ ගේ අතුගෑම",
        category: "LAUNDRY",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "වොෂින් මැෂිමට පළමු වටයේ රෙදි දැමීම සහ නිවස අතුගා පිරිසිදු කිරීම.",
      },
      {
        id: "slot-3",
        startTime: "07:00",
        endTime: "08:30",
        timeLabel: "07:00 AM – 08:30 AM",
        activity: "රෙදි සේදීම (2 වන වටය) සහ වේලෙන්න දැමීම",
        category: "LAUNDRY",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "දෙවන වටයේ රෙදි මැෂිමට දැමීම සහ හෝදපු රෙදි වේලෙන්න දැමීම.",
      },
      {
        id: "slot-4",
        startTime: "08:30",
        endTime: "09:30",
        timeLabel: "08:30 AM – 09:30 AM",
        activity: "උදෑසන ආහාරය ගැනීම, නෑම සහ පෞද්ගලික වැඩ",
        category: "PERSONAL",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "උදෑසන ආහාරය ගැනීම, නෑම සහ පෞද්ගලික වැඩ කටයුතු සඳහා කාලය.",
      },
      {
        id: "slot-5",
        startTime: "09:30",
        endTime: "13:00",
        timeLabel: "09:30 AM – 01:00 PM",
        activity: "මහන වැඩ & ව්‍යාපාර කටයුතු (High-Focus Time)",
        category: "BUSINESS",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "මහන්න තියෙන ඇඳුම් සහ ව්‍යාපාර කටයුතු වෙනුවෙන් ප්‍රධාන නිදහස් කාලය.",
      },
      {
        id: "slot-6",
        startTime: "13:00",
        endTime: "14:00",
        timeLabel: "01:00 PM – 02:00 PM",
        activity: "දවල් ආහාරය ගැනීම සහ සුළු විවේකය",
        category: "COOKING",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "දවල් ආහාරය ගැනීම සහ විවේක සුවය.",
      },
      {
        id: "slot-7",
        startTime: "14:00",
        endTime: "16:00",
        timeLabel: "02:00 PM – 04:00 PM",
        activity: "රෙදි නැවීම සහ හෙට දවසට සූදානම් වීම",
        category: "CLEANING",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "වියලුණු රෙදි පිළිවෙලට නැවීම සහ හෙට දවසට අවශ්‍ය දෑ සූදානම් කිරීම.",
      },
      {
        id: "slot-8",
        startTime: "16:00",
        endTime: "19:00",
        timeLabel: "04:00 PM – 07:00 PM",
        activity: "අමතර මහන වැඩ & රාත්‍රී කෑම පිසීම (7ට පෙර)",
        category: "COOKING",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "අමතර ව්‍යාපාරික වැඩ සහ රාත්‍රී 7:00 ට පෙර රාත්‍රී කෑම පිස අවසන් කිරීම.",
      },
      {
        id: "slot-9",
        startTime: "19:00",
        endTime: "21:00",
        timeLabel: "07:00 PM – 09:00 PM",
        activity: "රාත්‍රී ආහාරය, පවුලේ විවේකය සහ නින්දට යාම (09:00 PM)",
        category: "REST",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "පවුලේ අය සමඟ රාත්‍රී ආහාරය ගැනීම, විවේකය සහ රාත්‍රී 9:00 ට නින්දට යාම.",
      },
    ],
  };
}

export function getChithilaDefaultTimetable(ownerId: string = "admin"): UserTimetableRecord {
  return {
    id: "timetable-chithila-default",
    owner_id: ownerId,
    person_name: "Chithila",
    phone: "94711770186",
    title: "Chithila - Weekly Logistics & Routine Schedule",
    description: "Core dispatch, Hayleys PO approvals, SLAF pass management, and invoicing.",
    days_range: "MON_TO_FRI",
    is_active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    slots: [
      {
        id: "ch-1",
        startTime: "06:30",
        endTime: "07:30",
        timeLabel: "06:30 AM – 07:30 AM",
        activity: "Morning Routine & Dispatch Inbox Check",
        category: "PERSONAL",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "Coffee, check WhatsApp alerts, review incoming Hayleys PO notifications.",
      },
      {
        id: "ch-2",
        startTime: "07:30",
        endTime: "09:00",
        timeLabel: "07:30 AM – 09:00 AM",
        activity: "Lorry Allocation (WP PP-8993) & Driver Passes",
        category: "BUSINESS",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "Confirm driver Bandara departure, verify Air Force gate passes.",
      },
      {
        id: "ch-3",
        startTime: "09:00",
        endTime: "13:00",
        timeLabel: "09:00 AM – 01:00 PM",
        activity: "Core Logistics & Client Communications",
        category: "BUSINESS",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "Route monitoring, driver batta tracking, client updates.",
      },
      {
        id: "ch-4",
        startTime: "13:00",
        endTime: "14:00",
        timeLabel: "01:00 PM – 02:00 PM",
        activity: "Lunch & Rest",
        category: "COOKING",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "Lunch with family.",
      },
      {
        id: "ch-5",
        startTime: "14:00",
        endTime: "17:00",
        timeLabel: "02:00 PM – 05:00 PM",
        activity: "Invoicing & Statement Follow-ups",
        category: "BUSINESS",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "Accountant pack reviews, client billing, unpaid payment checks.",
      },
      {
        id: "ch-6",
        startTime: "17:00",
        endTime: "19:00",
        timeLabel: "05:00 PM – 07:00 PM",
        activity: "Family Time & Wind Down",
        category: "PERSONAL",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "Evening tea, errands, relaxing.",
      },
      {
        id: "ch-7",
        startTime: "19:00",
        endTime: "21:30",
        timeLabel: "07:00 PM – 09:30 PM",
        activity: "Tomorrow's SLAF Passes & Evening Recap",
        category: "BUSINESS",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "Final driver check, tomorrow morning gate passes, recap.",
      },
      {
        id: "ch-8",
        startTime: "21:30",
        endTime: "22:30",
        timeLabel: "09:30 PM – 10:30 PM",
        activity: "Night Routine & Sleep",
        category: "REST",
        days: ["MON", "TUE", "WED", "THU", "FRI"],
        notes: "Sleep.",
      },
    ],
  };
}

export async function listUserTimetables(ownerIdOrPhone: string): Promise<UserTimetableRecord[]> {
  const store = await readLocalStore();
  store.user_timetables = store.user_timetables || [];

  // Seed default timetables if none exist
  if (!store.user_timetables.length) {
    store.user_timetables.push(getAmmiDefaultTimetable("admin"), getChithilaDefaultTimetable("admin"));
    await writeLocalStore(store);
  }

  const cleanQuery = (ownerIdOrPhone || "").replace(/\D/g, "");

  return store.user_timetables.filter((t) => {
    if (t.owner_id === ownerIdOrPhone) return true;
    if (t.phone && cleanQuery && t.phone.replace(/\D/g, "").endsWith(cleanQuery.slice(-9))) return true;
    if (ownerIdOrPhone === "admin" || ownerIdOrPhone === "chithila") return true;
    return false;
  });
}

export async function saveUserTimetable(
  params: Partial<UserTimetableRecord> & { owner_id: string; person_name: string }
): Promise<UserTimetableRecord> {
  const store = await readLocalStore();
  store.user_timetables = store.user_timetables || [];

  const existingIdx = store.user_timetables.findIndex(
    (t) =>
      (params.id && t.id === params.id) ||
      (t.person_name.toLowerCase() === params.person_name.toLowerCase() && t.owner_id === params.owner_id)
  );

  const now = new Date().toISOString();

  if (existingIdx >= 0) {
    const updated: UserTimetableRecord = {
      ...store.user_timetables[existingIdx],
      ...params,
      updated_at: now,
    };
    store.user_timetables[existingIdx] = updated;
    await writeLocalStore(store);
    return updated;
  }

  const newRecord: UserTimetableRecord = {
    id: params.id || `timetable-${Date.now()}`,
    owner_id: params.owner_id,
    person_name: params.person_name,
    phone: params.phone || null,
    title: params.title || `${params.person_name} - දින චර්යාව (Daily Routine)`,
    description: params.description || "",
    days_range: params.days_range || "MON_TO_FRI",
    slots: params.slots || [],
    is_active: params.is_active !== undefined ? params.is_active : true,
    created_at: now,
    updated_at: now,
  };

  store.user_timetables.push(newRecord);
  await writeLocalStore(store);
  return newRecord;
}

export async function deleteUserTimetable(id: string): Promise<boolean> {
  const store = await readLocalStore();
  store.user_timetables = store.user_timetables || [];
  const initialLen = store.user_timetables.length;
  store.user_timetables = store.user_timetables.filter((t) => t.id !== id);
  if (store.user_timetables.length !== initialLen) {
    await writeLocalStore(store);
    return true;
  }
  return false;
}

export function formatTimetableForWhatsApp(timetable: UserTimetableRecord): string {
  const isMom =
    timetable.person_name.toLowerCase().includes("ammi") ||
    timetable.person_name.toLowerCase().includes("mom") ||
    (timetable.phone && timetable.phone.includes("0774139621"));

  let msg = isMom
    ? `🌸 *අම්මාගේ සඳුදා - සිකුරාදා දින චර්යාව (Daily Routine Timetable)* 🌸\n━━━━━━━━━━━━━━━━━━━━\n\n`
    : `📋 *${timetable.title}*\n━━━━━━━━━━━━━━━━━━━━\n\n`;

  timetable.slots.forEach((slot) => {
    msg += `⏰ *${slot.timeLabel || `${slot.startTime} - ${slot.endTime}`}*\n👉 *${slot.activity}*\n`;
    if (slot.notes) {
      msg += `_${slot.notes}_\n`;
    }
    msg += `\n`;
  });

  if (isMom) {
    msg += `✨ _අම්මාගේ දවස පහසු සහ සුවපහසු කරගැනීමට මෙම කාලසටහන සකස් කර ඇත. අවශ්‍ය පරිදි වෙනස් කරගත හැක._`;
  }

  return msg.trim();
}
