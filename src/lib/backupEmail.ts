import nodemailer from "nodemailer";
import { getCompanySettings, listDriverDailyUploads, listPORequests, listTripHires } from "./db";
import { buildPOBillingCsv, buildRefBookLedgerCsv } from "./exportCsv";
import { buildRefLookupBundles } from "./refMatcher";

export async function sendWeeklyBackupEmail(options?: { recipientEmail?: string }): Promise<{ ok: boolean; message: string }> {
  const settings = await getCompanySettings().catch(() => null);

  const recipient =
    options?.recipientEmail ||
    settings?.weekly_backup_email ||
    process.env.BACKUP_NOTIFICATION_EMAIL ||
    process.env.ADMIN_EMAIL ||
    "chithila@gmail.com";

  const [pos, hires, uploads] = await Promise.all([
    listPORequests({ includeDeleted: true }),
    listTripHires("ALL", { includeDeleted: true }),
    listDriverDailyUploads(),
  ]);

  const bundles = buildRefLookupBundles(
    pos.filter((p) => !p.deleted_at),
    hires.filter((h) => !h.deleted_at)
  );

  const dateTag = new Date().toISOString().slice(0, 10);

  // 1. Generate CSVs
  const refCsv = buildRefBookLedgerCsv(bundles);
  const poCsv = buildPOBillingCsv(pos.filter((p) => !p.deleted_at));

  // 2. Generate JSON backup
  const backupData = {
    backup_date: new Date().toISOString(),
    total_pos: pos.length,
    total_hires: hires.length,
    total_driver_uploads: uploads.length,
    company_settings: settings,
    pos,
    hires,
    uploads,
  };
  const jsonBackupStr = JSON.stringify(backupData, null, 2);

  // 3. Configure Transporter
  const smtpHost = process.env.SMTP_HOST || "smtp.gmail.com";
  const smtpPort = Number(process.env.SMTP_PORT) || 587;
  const smtpUser = process.env.SMTP_USER || process.env.EMAIL_USER;
  const smtpPass = process.env.SMTP_PASS || process.env.EMAIL_PASS || process.env.GMAIL_APP_PASSWORD;

  if (!smtpUser || !smtpPass) {
    // If SMTP credentials aren't set in environment, log and return graceful status
    console.warn("SMTP credentials not configured for email backup. Set SMTP_USER and SMTP_PASS.");
    return {
      ok: false,
      message: "SMTP credentials (SMTP_USER/SMTP_PASS) not configured in environment.",
    };
  }

  const transporter = nodemailer.createTransport({
    host: smtpHost,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: {
      user: smtpUser,
      pass: smtpPass,
    },
  });

  const attachments = [
    {
      filename: `Chithila_Transport_Ref_Book_${dateTag}.csv`,
      content: Buffer.from(refCsv, "utf-8"),
      contentType: "text/csv; charset=utf-8",
    },
    {
      filename: `Chithila_PO_Billing_${dateTag}.csv`,
      content: Buffer.from(poCsv, "utf-8"),
      contentType: "text/csv; charset=utf-8",
    },
    {
      filename: `Chithila_Database_Full_Backup_${dateTag}.json`,
      content: Buffer.from(jsonBackupStr, "utf-8"),
      contentType: "application/json",
    },
  ];

  await transporter.sendMail({
    from: `"Chithila Portal Auto Backup" <${smtpUser}>`,
    to: recipient,
    subject: `Weekly System & Ledger Backup (${dateTag}) - Chithila Transport Service`,
    text: `Attached is your scheduled automated weekly backup for Chithila Transport Service.\n\nIncluded files:\n1. Ref Book Ledger Excel CSV (${bundles.length} refs)\n2. PO Billing Records CSV (${pos.length} records)\n3. Full Database Backup JSON\n\nBackup Timestamp: ${new Date().toISOString()}`,
    attachments,
  });

  return { ok: true, message: `Backup email sent successfully to ${recipient}` };
}
