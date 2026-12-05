import { Pool } from "pg";

let pool: Pool | null = null;
let constraintsMigrated = false;

export function isPostgresConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL?.trim());
}

export function getPgPool(): Pool | null {
  if (!isPostgresConfigured()) return null;
  if (pool) return pool;

  pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 10,
  });

  if (!constraintsMigrated) {
    constraintsMigrated = true;
    void migratePgConstraints(pool);
  }

  return pool;
}

async function migratePgConstraints(pgPool: Pool): Promise<void> {
  try {
    await pgPool.query(`
      ALTER TABLE po_requests DROP CONSTRAINT IF EXISTS po_requests_mail_provider_check;
      ALTER TABLE po_requests ADD CONSTRAINT po_requests_mail_provider_check
        CHECK (mail_provider IN ('gmail', 'titan', 'demo', 'manual'));

      ALTER TABLE po_documents DROP CONSTRAINT IF EXISTS po_documents_doc_type_check;
      ALTER TABLE po_documents ADD CONSTRAINT po_documents_doc_type_check
        CHECK (doc_type IN ('GATE_PASS', 'BOI_PASS', 'HIGHWAY_PASS', 'CUSDEC', 'POD', 'SEAL_PHOTO', 'INVOICE', 'TIME_SHEET', 'OTHER'));

      ALTER TABLE driver_daily_uploads DROP CONSTRAINT IF EXISTS driver_daily_uploads_doc_type_check;
      ALTER TABLE driver_daily_uploads ADD CONSTRAINT driver_daily_uploads_doc_type_check
        CHECK (doc_type IN ('GATE_PASS', 'BOI_PASS', 'HIGHWAY_PASS', 'CUSDEC', 'POD', 'SEAL_PHOTO', 'INVOICE', 'TIME_SHEET', 'OTHER'));
    `);
  } catch (err) {
    console.warn("PostgreSQL constraint migration skipped/warning:", err);
  }
}
