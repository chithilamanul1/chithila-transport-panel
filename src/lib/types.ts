import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const DOC_TYPES = [
  { value: "GATE_PASS", label: "Gate Pass", hint: "Hayleys / Warehouse / Port Gate Pass" },
  { value: "BOI_PASS", label: "BOI Pass", hint: "Board of Investment Entry / Exit Pass" },
  { value: "HIGHWAY_PASS", label: "Highway Pass", hint: "Expressway / Toll Receipt" },
  { value: "CUSDEC", label: "Cusdec", hint: "Sri Lanka Customs Declaration" },
  { value: "POD", label: "Delivery Note / POD", hint: "Signed Proof of Delivery / Dispatch Note" },
  { value: "SEAL_PHOTO", label: "Seal / Container Photo", hint: "Lorry / Container Seal Photo" },
  { value: "INVOICE", label: "Invoice", hint: "Transport Invoice (PO Number on Invoice)" },
  { value: "TIME_SHEET", label: "Time Sheet", hint: "Driver / Trip Time Sheet" },
  { value: "OTHER", label: "Other Document", hint: "Any supporting transport document" },
] as const;

export type DocType = (typeof DOC_TYPES)[number]["value"];

export function getDocTypeLabel(docType: DocType, customLabel?: string | null): string {
  if (docType === "OTHER" && customLabel?.trim()) {
    return customLabel.trim();
  }
  return DOC_TYPES.find((d) => d.value === docType)?.label ?? docType;
}

export type UserRole = "ADMIN" | "DRIVER" | "GPS_VIEWER";
export type MailProvider = "gmail" | "titan" | "demo" | "manual";
export type POStatus = "PENDING" | "DOCS_STAGED" | "SUBMITTED" | "ERROR";
export type PaymentStatus = "UNBILLED" | "INVOICED" | "PAID";

export const CORE_CHECKLIST_DOC_TYPES: Array<{ value: DocType; shortLabel: string }> = [
  { value: "INVOICE", shortLabel: "Invoice" },
  { value: "TIME_SHEET", shortLabel: "Time Sheet" },
  { value: "GATE_PASS", shortLabel: "Gate Pass" },
  { value: "BOI_PASS", shortLabel: "BOI Pass" },
  { value: "CUSDEC", shortLabel: "Cusdec" },
];

export function getPoDocChecklist(po: Pick<PORequestRecord, "documents">) {
  const presentSet = new Set((po.documents || []).map((d) => d.doc_type));
  const items = CORE_CHECKLIST_DOC_TYPES.map((item) => ({
    docType: item.value,
    label: item.shortLabel,
    present: presentSet.has(item.value),
  }));
  const completedCount = items.filter((i) => i.present).length;
  return {
    items,
    completedCount,
    totalCount: items.length,
    missingLabels: items.filter((i) => !i.present).map((i) => i.label),
    isComplete: completedCount === items.length,
  };
}

export interface PortalUser {
  id: string;
  username: string;
  full_name: string;
  phone: string | null;
  role: UserRole;
  assigned_vehicle: string | null;
  id_card?: string | null;
  nic_number?: string | null;
  pin_hash: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type PublicPortalUser = Omit<PortalUser, "pin_hash">;

export function toPublicUser(user: PortalUser): PublicPortalUser {
  const copy: Partial<PortalUser> = { ...user };
  delete copy.pin_hash;
  return copy as PublicPortalUser;
}

export interface GmailTokenRecord {
  id: string;
  email: string;
  access_token: string;
  refresh_token: string;
  scope: string | null;
  token_type: string;
  expiry_date: number | null;
  created_at: string;
  updated_at: string;
}

export interface PODocumentRecord {
  id: string;
  po_request_id: string;
  doc_type: DocType;
  custom_label: string | null;
  file_name: string;
  mime_type: string;
  file_size: number;
  storage_path: string;
  file_url: string;
  source: "DRIVER_PORTAL" | "ADMIN_PORTAL" | "WHATSAPP";
  uploaded_by_id: string | null;
  uploaded_by_name: string;
  created_at: string;
}

export interface PORequestRecord {
  id: string;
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
  reminder_count: number;

  status: POStatus;
  zip_url: string | null;
  zip_filename: string | null;
  submitted_at: string | null;
  submitted_by: string | null;
  notes: string | null;

  invoice_number?: string | null;
  invoice_amount?: number | null;
  payment_status?: PaymentStatus;
  paid_at?: string | null;
  payment_slip_no?: string | null;
  received_amount?: number | null;
  deduction_notes?: string | null;
  client_name?: string | null;
  client_profile_id?: string | null;
  transport_ref_no?: string | null;
  invoice_data?: InvoicePayload | null;
  deleted_at?: string | null;

  created_at: string;
  updated_at: string;
  documents?: PODocumentRecord[];
}

export interface InvoicePayload {
  bill_to: string;
  invoice_date: string;
  invoice_no: string;
  transport_ref_no: string;
  po_numbers: string;
  shipper: string;
  transport_from: string;
  transport_to: string;
  vehicle_no: string;
  container_no: string;
  cusdec_no: string;
  start_date: string;
  start_time: string;
  end_date: string;
  end_time: string;
  total_km: string;
  transport_charge: number | null;
  stuffing_charges: number | null;
  express_way_charges: number | null;
  boi_charges: number | null;
  cargo_charges: number | null;
  other_charge_label: string;
  other_charge_amount: number | null;
  deduction: number | null;
  sub_total: number | null;
  cheque_payee: string;
  include_stamp: boolean;
}

export interface HireStagedDoc {
  id: string;
  doc_type: DocType;
  custom_label: string | null;
  file_name: string;
  mime_type: string;
  file_size: number;
  storage_path: string;
  file_url: string;
  created_at: string;
}

export interface TripHireRecord {
  id: string;
  transport_ref_no: string;
  cusdec_no: string;
  trip_date: string;
  vehicle_no: string;
  container_no: string;
  shipper: string;
  transport_from: string;
  transport_to: string;
  start_date: string;
  start_time: string;
  end_date: string;
  end_time: string;
  total_km: string;
  transport_charge: number | null;
  stuffing_charges: number | null;
  express_way_charges: number | null;
  boi_charges: number | null;
  cargo_charges: number | null;
  other_charge_label: string;
  other_charge_amount: number | null;
  deduction: number | null;
  notes: string | null;
  staged_docs: HireStagedDoc[];
  matched_po_id: string | null;
  matched_po_number: string | null;
  auto_invoice_doc_id: string | null;
  status: "WAITING_FOR_PO" | "MATCHED" | "INVOICE_GENERATED";
  driver_name?: string | null;
  driver_id?: string | null;
  batta_amount?: number | null;
  advance_amount?: number | null;
  waiting_hours?: number | null;
  waiting_charge?: number | null;
  payment_status?: PaymentStatus;
  paid_at?: string | null;
  payment_slip_no?: string | null;
  received_amount?: number | null;
  deduction_notes?: string | null;
  client_name?: string | null;
  client_profile_id?: string | null;
  deleted_at?: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface RefLookupBundle {
  transportRefNo: string;
  hire: TripHireRecord | null;
  pos: PORequestRecord[];
  invoiceData: InvoicePayload | null;
}

export interface CompanySettings {
  id: string;
  company_name: string;
  signatory_name: string;
  signatory_title: string;
  phone_primary: string;
  phone_secondary: string;
  company_email: string;
  titan_email: string;
  website_url: string;
  office_address: string;
  logo_url: string;
  accent_color: string;
  include_doc_list_in_email: boolean;
  ai_enabled: boolean;
  openrouter_model: string;
  whatsapp_notify_numbers?: string;
  invoice_cheque_payee?: string;
  next_transport_ref_seq?: number;
  book_001_018_imported?: boolean;
  evolution_api_url?: string;
  evolution_api_key?: string;
  evolution_instance_name?: string;
  evolution_enabled?: boolean;
  weekly_backup_enabled?: boolean;
  weekly_backup_email?: string;
  aks_gps_enabled?: boolean;
  aks_gps_api_url?: string;
  aks_gps_api_key?: string;
  aks_gps_account?: string;
  aks_gps_device_mappings?: string;
  gps_simulation_enabled?: boolean;
  google_maps_api_key?: string;
  discord_webhook_url?: string;
  discord_notifications_enabled?: boolean;
  device_failure_alerts_enabled?: boolean;
  updated_at: string;
}

export type GpsVehicleStatus = "MOVING" | "IDLE" | "PARKED" | "OFFLINE";

export interface AksDeviceMapping {
  vehicle_no: string;
  device_id: string; // IMEI or device identifier (e.g. 9210089849, 9210089078)
  driver_name?: string;
  device_name?: string;
  sim_number?: string;
  is_active?: boolean;
}

export interface GpsDeviceAlert {
  id: string;
  vehicle_no: string;
  device_id: string;
  alert_type: "OFFLINE" | "POWER_CUT" | "LOW_BATTERY" | "STALE_DATA" | "OVERSPEED";
  message: string;
  severity: "WARNING" | "CRITICAL";
  last_seen: string;
  created_at: string;
  resolved?: boolean;
}

export interface GpsVehiclePosition {
  id: string;
  vehicle_no: string;
  device_id: string;
  driver_name: string | null;
  latitude: number;
  longitude: number;
  speed: number; // km/h
  heading: number; // 0-360 degrees
  altitude?: number;
  ignition: boolean;
  battery: number; // 0-100%
  satellites?: number;
  address?: string | null;
  status: GpsVehicleStatus;
  odometer?: number;
  last_update: string;
  active_ref_no?: string | null;
  active_po_number?: string | null;
  metadata?: Record<string, unknown>;
}

export interface GpsHistoryPoint {
  id?: string;
  vehicle_no: string;
  latitude: number;
  longitude: number;
  speed: number;
  heading: number;
  ignition: boolean;
  recorded_at: string;
}

export interface GpsGeofence {
  id: string;
  name: string;
  category: "PORT" | "FREE_ZONE" | "WAREHOUSE" | "TERMINAL" | "OFFICE";
  latitude: number;
  longitude: number;
  radiusMeters: number;
  description: string;
}

export interface WhatsAppMessageLog {
  id: string;
  sender_phone: string;
  sender_name: string | null;
  message_text: string;
  media_count: number;
  matched_po_id: string | null;
  matched_po_number: string | null;
  ai_confidence: number | null;
  ai_summary: string | null;
  status: "RECEIVED" | "MATCHED" | "UNMATCHED" | "ERROR";
  created_at: string;
}

export interface SubmissionLogRecord {
  id: string;
  po_request_id: string;
  po_number: string;
  mail_provider: MailProvider;
  zip_filename: string;
  file_count: number;
  file_names: string[];
  to_recipients: string[];
  cc_recipients: string[];
  sent_message_id: string | null;
  status: "SUCCESS" | "DEMO_SUCCESS" | "FAILED";
  error_message: string | null;
  created_by: string;
  created_at: string;
}

export interface DriverDailyUploadRecord {
  id: string;
  trip_date: string; // YYYY-MM-DD
  driver_id: string | null;
  driver_name: string;
  vehicle_no: string;
  doc_type: DocType;
  custom_label: string | null;
  file_name: string;
  mime_type: string;
  file_size: number;
  storage_path: string;
  file_url: string;
  notes: string | null;
  matched_po_id: string | null;
  matched_po_number: string | null;
  match_reason: string | null;
  status: "UNMATCHED" | "MATCHED" | "SUBMITTED";
  trip_started_at?: string | null;
  trip_finished_at?: string | null;
  waiting_hours?: number | null;
  batta_amount?: number | null;
  advance_amount?: number | null;
  created_at: string;
  updated_at: string;
}

export interface ClientProfile {
  id: string;
  name: string;
  bill_to: string;
  ref_prefix: string;
  default_from: string;
  default_to: string;
  contact_email?: string;
  phone?: string;
  vat_reg_no?: string;
  is_default?: boolean;
  created_at: string;
}

export interface DriverBattaRecord {
  id: string;
  driver_id?: string | null;
  driver_name: string;
  trip_date: string;
  vehicle_no: string;
  route: string;
  ref_no?: string | null;
  batta_amount: number;
  advance_amount: number;
  notes?: string | null;
  created_at: string;
}


// --- GPS Reporting Types ---
export interface GpsTripReport {
  vehicle_no: string;
  start_time: string;
  end_time: string;
  start_address?: string;
  end_address?: string;
  distance_km: number;
  max_speed: number;
  average_speed: number;
  duration_ms: number;
  spent_fuel_l: number;
}

export interface GpsStopReport {
  vehicle_no: string;
  start_time: string;
  end_time: string;
  address?: string;
  duration_ms: number;
  latitude: number;
  longitude: number;
}

export interface GpsEventReport {
  id: string;
  vehicle_no: string;
  event_time: string;
  type: string; // e.g., 'IGNITION_ON', 'IGNITION_OFF', 'GEOFENCE_ENTER', 'GEOFENCE_EXIT', 'OVERSPEED'
  latitude: number;
  longitude: number;
  attributes: any;
}

// --- Air Force Pass Types ---
export type AirforcePassStatus = "DRAFT" | "PDF_READY" | "EMAILED" | "CANCELLED";

export interface AirforcePassRecord {
  id: string;
  pass_ref: string;
  driver_name: string;
  driver_id_card: string;
  vehicle_number: string;
  driver_phone?: string | null;
  visit_date: string; // YYYY-MM-DD
  status: AirforcePassStatus;
  pdf_path?: string | null;
  pdf_filename?: string | null;
  email_to: string;
  email_subject: string;
  emailed_at?: string | null;
  created_by: string;
  approved_by?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface AirforceDriverProfile {
  id: string;
  driver_name: string;
  nickname: string;
  driver_id_card: string;
  driver_phone?: string | null;
  default_vehicle?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

// --- Audit Log Types ---
export type AuditChannel = "WEB" | "WHATSAPP" | "CRON" | "SYSTEM";

export interface AuditLogRecord {
  id: string;
  actor_id: string;
  actor_name: string;
  action: string;
  target_type: string;
  target_id: string;
  metadata?: Record<string, any>;
  ip_address?: string | null;
  channel: AuditChannel;
  created_at: string;
}

// --- WhatsApp Pending Action Types ---
export interface WaMessageRecord {
  message_id: string;
  remote_jid: string;
  sender_phone: string;
  from_me: boolean;
  message_type: string;
  body?: string | null;
  media_url?: string | null;
  raw_payload?: Record<string, any> | null;
  processed_at: string;
}

export type PendingActionStatus = "PENDING" | "CONFIRMED" | "CANCELLED" | "EXPIRED";

export interface PendingActionRecord {
  id: string;
  phone: string;
  user_id?: string | null;
  action_type: string;
  payload: Record<string, any>;
  step: string;
  status: PendingActionStatus;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

// --- Memorae Second Brain Types ---
export type ReminderStatus = "PENDING" | "NOTIFIED" | "ACKNOWLEDGED" | "SNOOZED" | "CANCELLED";

export interface ReminderRecord {
  id: string;
  creator_id: string;
  creator_name: string;
  target_user_id?: string | null;
  target_phone?: string | null;
  title: string;
  remind_at: string;
  rrule?: string | null;
  snoozed_until?: string | null;
  is_critical: boolean;
  status: ReminderStatus;
  escalated_to_sms: boolean;
  acknowledged_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface MemoryBubbleRecord {
  id: string;
  owner_id: string;
  name: string;
  slug: string;
  color?: string | null;
  icon?: string | null;
  is_shared: boolean;
  created_at: string;
}

export type MemorySourceType = "TEXT" | "VOICE" | "IMAGE" | "PDF" | "URL" | "EMAIL";

export interface MemoryRecord {
  id: string;
  owner_id: string;
  bubble_id?: string | null;
  source_type: MemorySourceType;
  content_text: string;
  summary?: string | null;
  extracted_metadata?: Record<string, any>;
  source_url?: string | null;
  media_path?: string | null;
  is_shared?: boolean | null;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserListRecord {
  id: string;
  owner_id: string;
  bubble_id?: string | null;
  title: string;
  is_shared: boolean;
  items?: UserListItemRecord[];
  created_at: string;
}

export interface UserListItemRecord {
  id: string;
  list_id: string;
  item_text: string;
  is_checked: boolean;
  position: number;
  checked_by?: string | null;
  created_at: string;
}

export interface TaskBoardRecord {
  id: string;
  owner_id: string;
  title: string;
  is_shared: boolean;
  created_at: string;
}

export type KanbanColumnStatus = "QUEUE" | "THIS_WEEK" | "TODAY" | "DONE";
export type TaskPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export interface UserTaskRecord {
  id: string;
  board_id: string;
  owner_id: string;
  assignee_id?: string | null;
  title: string;
  column_status: KanbanColumnStatus;
  due_date?: string | null;
  priority: TaskPriority;
  created_at: string;
  updated_at: string;
}

// --- Home & Family Financial Manager ---
export type FamilyMember = "ME" | "MOM" | "DAD" | "HOME" | "OTHER";

export interface FamilyExpenseRecord {
  id: string;
  owner_id: string;
  member: FamilyMember;
  amount: number;
  category: string;
  description: string;
  expense_date: string; // YYYY-MM-DD
  created_at: string;
  updated_at: string;
}

export interface FamilyExpenseMonthlySummary {
  year: number;
  month: number; // 1-12
  monthName: string;
  totalAmount: number;
  byMember: Record<FamilyMember, number>;
  byCategory: Record<string, number>;
  recentExpenses: FamilyExpenseRecord[];
}

// --- Habit Tracker & Daily Routines (Memorae-Style) ---
export interface UserHabitRecord {
  id: string;
  owner_id: string;
  title: string;
  frequency: "DAILY" | "WEEKLY";
  streak_count: number;
  last_completed_date?: string | null; // YYYY-MM-DD
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface HabitLogRecord {
  id: string;
  habit_id: string;
  owner_id: string;
  completed_date: string; // YYYY-MM-DD
  notes?: string | null;
  created_at: string;
}

// --- Autopilot Rules Engine (Memorae-Style Automations) ---
export type AutopilotTriggerType =
  | "INVOICE_UNPAID_THRESHOLD"
  | "EXPENSE_BUDGET_EXCEEDED"
  | "DAILY_BRIEFING_MORNING"
  | "WEEKLY_BRIEFING_MONDAY"
  | "TASK_ALL_DONE"
  | "CUSTOM_IFTTT";

export interface AutopilotRuleRecord {
  id: string;
  owner_id: string;
  rule_name: string;
  trigger_type: AutopilotTriggerType;
  condition_json?: Record<string, any> | null;
  action_description: string;
  is_enabled: boolean;
  last_triggered_at?: string | null;
  created_at: string;
  updated_at: string;
}

// --- Daily Routines & School-Style Timetables ---
export type TimetableCategory =
  | "COOKING"
  | "LAUNDRY"
  | "CLEANING"
  | "BUSINESS"
  | "PERSONAL"
  | "REST";

export interface TimetableSlot {
  id: string;
  startTime: string; // "04:00"
  endTime: string;   // "05:30"
  timeLabel: string; // "04:00 AM – 05:30 AM"
  activity: string;  // e.g. "නැගිටීම සහ දරුවන්ට උදෑසන ආහාරය පිළියෙල කිරීම"
  category: TimetableCategory;
  days: ("MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN")[];
  notes?: string;
  completed?: boolean;
}

export interface UserTimetableRecord {
  id: string;
  owner_id: string;
  person_name: string; // "Ammi" | "Chithila"
  phone?: string | null;
  title: string;
  description?: string;
  days_range: "MON_TO_FRI" | "ALL_WEEK" | "CUSTOM";
  slots: TimetableSlot[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

