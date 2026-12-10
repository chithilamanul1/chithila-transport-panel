-- ============================================================================
-- Chithila Transport PO Portal - Supabase / PostgreSQL Schema
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Users / Driver Accounts (created & managed from Admin Panel)
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  username TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  role TEXT NOT NULL CHECK (role IN ('ADMIN', 'DRIVER')),
  assigned_vehicle TEXT,
  pin_hash TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Gmail OAuth 2.0 Tokens
CREATE TABLE IF NOT EXISTS gmail_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  access_token TEXT NOT NULL,
  refresh_token TEXT NOT NULL,
  scope TEXT,
  token_type TEXT DEFAULT 'Bearer',
  expiry_date BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Purchase Order Requests (extracted from Advantis / Hayleys HTML table emails)
CREATE TABLE IF NOT EXISTS po_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_number TEXT UNIQUE NOT NULL,
  vendor TEXT NOT NULL DEFAULT 'CHITHILA TRANSPORT',
  ref_no TEXT NOT NULL DEFAULT '',
  cusdec_no TEXT NOT NULL DEFAULT '',
  cusdec_close_on TEXT NOT NULL DEFAULT '',
  vehicle_no TEXT NOT NULL DEFAULT '',
  container_no TEXT NOT NULL DEFAULT '',
  vehicle_size TEXT NOT NULL DEFAULT '',
  seal_no TEXT NOT NULL DEFAULT '',

  -- Email Threading & Reply-All Metadata
  mail_provider TEXT NOT NULL DEFAULT 'gmail' CHECK (mail_provider IN ('gmail', 'titan', 'demo', 'manual')),
  gmail_message_id TEXT,
  gmail_thread_id TEXT,
  rfc_message_id TEXT,
  email_subject TEXT NOT NULL DEFAULT '',
  from_email TEXT NOT NULL DEFAULT '',
  to_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  cc_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  email_received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reminder_count INTEGER NOT NULL DEFAULT 0,

  -- Workflow Status
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'DOCS_STAGED', 'SUBMITTED', 'ERROR')),
  zip_url TEXT,
  zip_filename TEXT,
  submitted_at TIMESTAMPTZ,
  submitted_by TEXT,
  notes TEXT,

  -- Invoice & Payment Tracking
  invoice_number TEXT,
  invoice_amount NUMERIC(12,2),
  payment_status TEXT NOT NULL DEFAULT 'UNBILLED' CHECK (payment_status IN ('UNBILLED', 'INVOICED', 'PAID')),
  paid_at TIMESTAMPTZ,
  transport_ref_no TEXT,
  invoice_data JSONB,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_po_requests_status ON po_requests(status);
CREATE INDEX IF NOT EXISTS idx_po_requests_vehicle ON po_requests(vehicle_no);
CREATE INDEX IF NOT EXISTS idx_po_requests_ref ON po_requests(ref_no);

-- 4. Staged / Uploaded Documents per PO (from Drivers, Admin, or WhatsApp)
CREATE TABLE IF NOT EXISTS po_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_request_id UUID NOT NULL REFERENCES po_requests(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL DEFAULT 'OTHER' CHECK (
    doc_type IN ('GATE_PASS', 'BOI_PASS', 'HIGHWAY_PASS', 'CUSDEC', 'POD', 'SEAL_PHOTO', 'INVOICE', 'TIME_SHEET', 'OTHER')
  ),
  custom_label TEXT,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL DEFAULT 0,
  storage_path TEXT NOT NULL,
  file_url TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'ADMIN_PORTAL' CHECK (source IN ('DRIVER_PORTAL', 'ADMIN_PORTAL', 'WHATSAPP')),
  uploaded_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
  uploaded_by_name TEXT NOT NULL DEFAULT 'Admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_po_documents_po ON po_documents(po_request_id);

-- 5. Company Settings (Signature, Titan Mail, OpenRouter AI, WhatsApp config)
CREATE TABLE IF NOT EXISTS company_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  company_name TEXT NOT NULL DEFAULT 'CHITHILA TRANSPORT SERVICE',
  signatory_name TEXT NOT NULL DEFAULT 'Chithila Manul',
  signatory_title TEXT NOT NULL DEFAULT 'Owner',
  phone_primary TEXT NOT NULL DEFAULT '011 225 4016 | 077 522 0563 (WhatsApp) | 078 522 0563',
  phone_secondary TEXT DEFAULT '077 413 9621 | 072 413 9621 | 072 838 2638',
  company_email TEXT NOT NULL DEFAULT 'chithilatransport01@gmail.com',
  titan_email TEXT DEFAULT '',
  website_url TEXT NOT NULL DEFAULT 'https://chithilatransport.lk',
  office_address TEXT NOT NULL DEFAULT 'No. 20/A, Amuna Road, Seeduwa',
  logo_url TEXT DEFAULT '/images/chithila-logo.png',
  accent_color TEXT NOT NULL DEFAULT '#1d4ed8',
  include_doc_list_in_email BOOLEAN NOT NULL DEFAULT TRUE,

  -- OpenRouter AI Config (overrides env if saved in UI)
  ai_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  openrouter_model TEXT NOT NULL DEFAULT 'google/gemini-2.5-flash',
  whatsapp_notify_numbers TEXT NOT NULL DEFAULT '0775220563',
  invoice_cheque_payee TEXT NOT NULL DEFAULT 'V.H.L. Gunasekara',
  next_transport_ref_seq INTEGER NOT NULL DEFAULT 19,
  book_001_018_imported BOOLEAN NOT NULL DEFAULT FALSE,

  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO company_settings (id) VALUES ('default') ON CONFLICT (id) DO NOTHING;

-- 6. WhatsApp Inbound Message Log (for AI matching & audit)
CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_phone TEXT NOT NULL,
  sender_name TEXT,
  message_text TEXT NOT NULL DEFAULT '',
  media_count INTEGER NOT NULL DEFAULT 0,
  matched_po_id UUID REFERENCES po_requests(id) ON DELETE SET NULL,
  matched_po_number TEXT,
  ai_confidence NUMERIC(4,2),
  ai_summary TEXT,
  status TEXT NOT NULL DEFAULT 'RECEIVED' CHECK (status IN ('RECEIVED', 'MATCHED', 'UNMATCHED', 'ERROR')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Submission Audit Logs
CREATE TABLE IF NOT EXISTS submission_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  po_request_id UUID NOT NULL REFERENCES po_requests(id) ON DELETE CASCADE,
  po_number TEXT NOT NULL,
  mail_provider TEXT NOT NULL DEFAULT 'gmail',
  zip_filename TEXT NOT NULL,
  file_count INTEGER NOT NULL DEFAULT 0,
  file_names JSONB NOT NULL DEFAULT '[]'::jsonb,
  to_recipients JSONB NOT NULL DEFAULT '[]'::jsonb,
  cc_recipients JSONB NOT NULL DEFAULT '[]'::jsonb,
  sent_message_id TEXT,
  status TEXT NOT NULL CHECK (status IN ('SUCCESS', 'DEMO_SUCCESS', 'FAILED')),
  error_message TEXT,
  created_by TEXT NOT NULL DEFAULT 'Admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Day-to-Day Driver Trip Uploads (uploaded by Date + Driver + Lorry without needing PO number)
CREATE TABLE IF NOT EXISTS driver_daily_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_date TEXT NOT NULL,
  driver_id UUID REFERENCES users(id) ON DELETE SET NULL,
  driver_name TEXT NOT NULL,
  vehicle_no TEXT NOT NULL,
  doc_type TEXT NOT NULL DEFAULT 'OTHER' CHECK (
    doc_type IN ('GATE_PASS', 'BOI_PASS', 'HIGHWAY_PASS', 'CUSDEC', 'POD', 'SEAL_PHOTO', 'INVOICE', 'TIME_SHEET', 'OTHER')
  ),
  custom_label TEXT,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  file_size BIGINT NOT NULL DEFAULT 0,
  storage_path TEXT NOT NULL,
  file_url TEXT NOT NULL,
  notes TEXT,
  matched_po_id UUID REFERENCES po_requests(id) ON DELETE SET NULL,
  matched_po_number TEXT,
  match_reason TEXT,
  status TEXT NOT NULL DEFAULT 'UNMATCHED' CHECK (status IN ('UNMATCHED', 'MATCHED', 'SUBMITTED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_driver_daily_trip_date ON driver_daily_uploads(trip_date);
CREATE INDEX IF NOT EXISTS idx_driver_daily_vehicle ON driver_daily_uploads(vehicle_no);

-- 9. Day-0 Trip Hires (Logged by Cusdec No + Transport Ref No before Hayleys PO arrives)
CREATE TABLE IF NOT EXISTS trip_hires (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transport_ref_no TEXT NOT NULL,
  cusdec_no TEXT NOT NULL DEFAULT '',
  trip_date TEXT NOT NULL,
  vehicle_no TEXT NOT NULL DEFAULT '',
  container_no TEXT NOT NULL DEFAULT '',
  shipper TEXT NOT NULL DEFAULT 'H.F.Z.',
  transport_from TEXT NOT NULL DEFAULT '',
  transport_to TEXT NOT NULL DEFAULT '',
  start_date TEXT NOT NULL DEFAULT '',
  start_time TEXT NOT NULL DEFAULT '',
  end_date TEXT NOT NULL DEFAULT '',
  end_time TEXT NOT NULL DEFAULT '',
  total_km TEXT NOT NULL DEFAULT '',
  transport_charge NUMERIC(12,2),
  stuffing_charges NUMERIC(12,2),
  express_way_charges NUMERIC(12,2),
  boi_charges NUMERIC(12,2),
  cargo_charges NUMERIC(12,2),
  other_charge_label TEXT NOT NULL DEFAULT '',
  other_charge_amount NUMERIC(12,2),
  deduction NUMERIC(12,2),
  notes TEXT,
  staged_docs JSONB NOT NULL DEFAULT '[]'::jsonb,
  matched_po_id UUID REFERENCES po_requests(id) ON DELETE SET NULL,
  matched_po_number TEXT,
  auto_invoice_doc_id TEXT,
  status TEXT NOT NULL DEFAULT 'WAITING_FOR_PO' CHECK (status IN ('WAITING_FOR_PO', 'MATCHED', 'INVOICE_GENERATED')),
  created_by TEXT NOT NULL DEFAULT 'Admin',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_hires_cusdec ON trip_hires(cusdec_no);
CREATE INDEX IF NOT EXISTS idx_trip_hires_status ON trip_hires(status);

-- 10. Persistent Stored Files (Survives container rebuilds when local disk is ephemeral)
CREATE TABLE IF NOT EXISTS stored_files (
  storage_path TEXT PRIMARY KEY,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  data BYTEA NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 11. Client Profiles (Advantis Free Zone, Green Space, Scanwell, etc.)
CREATE TABLE IF NOT EXISTS client_profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  bill_to TEXT NOT NULL,
  ref_prefix TEXT NOT NULL DEFAULT 'H.F.Z',
  default_from TEXT NOT NULL DEFAULT 'ADVANTIS FREE ZONE',
  default_to TEXT NOT NULL DEFAULT '',
  contact_email TEXT,
  phone TEXT,
  vat_reg_no TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 12. Driver Batta & Cash Advance Tracker
CREATE TABLE IF NOT EXISTS driver_batta_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  driver_id TEXT,
  driver_name TEXT NOT NULL,
  trip_date TEXT NOT NULL,
  vehicle_no TEXT NOT NULL,
  route TEXT NOT NULL DEFAULT '',
  ref_no TEXT,
  batta_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  advance_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 13. Sri Lanka Air Force One-Day Passes (transport.seranex.lk / WhatsApp)
-- ============================================================================
CREATE TABLE IF NOT EXISTS airforce_passes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  pass_ref TEXT UNIQUE NOT NULL,
  driver_name TEXT NOT NULL,
  driver_id_card TEXT NOT NULL,
  vehicle_number TEXT NOT NULL,
  driver_phone TEXT,
  visit_date DATE NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT', 'PDF_READY', 'EMAILED', 'CANCELLED')),
  pdf_path TEXT,
  pdf_filename TEXT,
  email_to TEXT NOT NULL DEFAULT 'passofficebia@gmail.com',
  email_subject TEXT NOT NULL DEFAULT 'Day pass Approvel',
  emailed_at TIMESTAMPTZ,
  created_by TEXT NOT NULL DEFAULT 'Admin',
  approved_by TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_airforce_passes_date ON airforce_passes(visit_date);
CREATE INDEX IF NOT EXISTS idx_airforce_passes_vehicle ON airforce_passes(vehicle_number);

-- ============================================================================
-- 14. Audit Log (PDPA Compliance & Immutable Operational History)
-- ============================================================================
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id TEXT NOT NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  channel TEXT NOT NULL DEFAULT 'WEB' CHECK (channel IN ('WEB', 'WHATSAPP', 'CRON', 'SYSTEM')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor ON audit_logs(actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

-- ============================================================================
-- 15. Pending Actions (WhatsApp Numbered Replies: 1 Confirm / 2 Edit / 3 Cancel)
-- ============================================================================
CREATE TABLE IF NOT EXISTS pending_actions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone TEXT NOT NULL,
  user_id TEXT,
  action_type TEXT NOT NULL,
  payload JSONB NOT NULL,
  step TEXT NOT NULL DEFAULT 'CONFIRM',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'CONFIRMED', 'CANCELLED', 'EXPIRED')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pending_actions_phone ON pending_actions(phone, status);

-- ============================================================================
-- 16. Smart Reminders (Memorae Parity: Personal & Remind Others)
-- ============================================================================
CREATE TABLE IF NOT EXISTS reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  creator_id TEXT NOT NULL,
  creator_name TEXT NOT NULL DEFAULT 'User',
  target_user_id TEXT,
  target_phone TEXT,
  title TEXT NOT NULL,
  remind_at TIMESTAMPTZ NOT NULL,
  rrule TEXT,
  snoozed_until TIMESTAMPTZ,
  is_critical BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'NOTIFIED', 'ACKNOWLEDGED', 'SNOOZED', 'CANCELLED')),
  escalated_to_sms BOOLEAN NOT NULL DEFAULT FALSE,
  acknowledged_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reminders_due ON reminders(remind_at, status);

-- ============================================================================
-- 17. Memory Bubbles & Multimodal Second Brain (Memorae Parity)
-- ============================================================================
CREATE TABLE IF NOT EXISTS memory_bubbles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id TEXT NOT NULL,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  color TEXT DEFAULT '#3b82f6',
  icon TEXT DEFAULT 'folder',
  is_shared BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS bubble_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bubble_id UUID NOT NULL REFERENCES memory_bubbles(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  permission TEXT NOT NULL DEFAULT 'VIEW' CHECK (permission IN ('VIEW', 'EDIT', 'ADMIN')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(bubble_id, user_id)
);

CREATE TABLE IF NOT EXISTS memories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id TEXT NOT NULL,
  bubble_id UUID REFERENCES memory_bubbles(id) ON DELETE SET NULL,
  source_type TEXT NOT NULL DEFAULT 'TEXT' CHECK (source_type IN ('TEXT', 'VOICE', 'IMAGE', 'PDF', 'URL', 'EMAIL')),
  content_text TEXT NOT NULL,
  summary TEXT,
  extracted_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  source_url TEXT,
  media_path TEXT,
  is_archived BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_memories_owner ON memories(owner_id);

-- ============================================================================
-- 18. Dynamic Lists & Kanban Tasks (Memorae Parity)
-- ============================================================================
CREATE TABLE IF NOT EXISTS user_lists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id TEXT NOT NULL,
  bubble_id UUID REFERENCES memory_bubbles(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  is_shared BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_list_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  list_id UUID NOT NULL REFERENCES user_lists(id) ON DELETE CASCADE,
  item_text TEXT NOT NULL,
  is_checked BOOLEAN NOT NULL DEFAULT FALSE,
  position INTEGER NOT NULL DEFAULT 0,
  checked_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS task_boards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id TEXT NOT NULL,
  title TEXT NOT NULL,
  is_shared BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS user_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  board_id UUID NOT NULL REFERENCES task_boards(id) ON DELETE CASCADE,
  owner_id TEXT NOT NULL,
  assignee_id TEXT,
  title TEXT NOT NULL,
  column_status TEXT NOT NULL DEFAULT 'QUEUE' CHECK (column_status IN ('QUEUE', 'THIS_WEEK', 'TODAY', 'DONE')),
  due_date TIMESTAMPTZ,
  priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('LOW', 'MEDIUM', 'HIGH', 'URGENT')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
