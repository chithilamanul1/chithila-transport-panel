import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import {
  createDriverAccount,
  createDriverDailyUpload,
  findUserByUsername,
  listDriverDailyUploads,
  upsertPORequestFromEmail,
} from "@/lib/db";
import { saveStoredFile } from "@/lib/storage";
import {
  detectIsReminderEmail,
  parseAdvantisEmailHtml,
  parseEmailAddresses,
} from "@/lib/parser";

const SAMPLE_ADVANTIS_HTML_1 = `
<div>
  <p><b>2nd Reminder!!!!</b></p>
  <p>Thanks &amp; Regards,<br/>Bhagya Srimali</p>
  <hr/>
  <p><b>Subject:</b> CHITHILA PO REPORT 2026.11.26</p>
  <table border="1" cellpadding="6" cellspacing="0">
    <tr>
      <th>PO Number</th>
      <th>Vendor</th>
      <th>Ref No</th>
      <th>Cusdec No</th>
      <th>Cusdec Close on</th>
      <th>Vehicle No</th>
      <th>Container No</th>
      <th>Vehicle Size</th>
      <th>Seal No</th>
    </tr>
    <tr>
      <td>6530010674</td>
      <td>CHITHILA TRANSPORT</td>
      <td>VN-BRS-26/11-0001105</td>
      <td>E 39735KTBE226</td>
      <td>11/26/2026 10:15:00 AM</td>
      <td>DAC-1694</td>
      <td>LCL</td>
      <td>8.5</td>
      <td>S</td>
    </tr>
    <tr>
      <td>6530010672</td>
      <td>CHITHILA TRANSPORT</td>
      <td>VN-BRS-26/11-0001105</td>
      <td>E 39736KTBE226</td>
      <td>11/26/2026 10:14:41 AM</td>
      <td>DAC-1694</td>
      <td>LCL</td>
      <td>8.5</td>
      <td>S</td>
    </tr>
  </table>
</div>
`;

const SAMPLE_ADVANTIS_HTML_2 = `
<div>
  <p>Dear Chithila Transport Team, please send supporting documents for the below POs:</p>
  <table border="1" cellpadding="6" cellspacing="0">
    <tr>
      <th>PO Number</th>
      <th>Vendor</th>
      <th>Ref No</th>
      <th>Cusdec No</th>
      <th>Cusdec Close on</th>
      <th>Vehicle No</th>
      <th>Container No</th>
      <th>Vehicle Size</th>
      <th>Seal No</th>
    </tr>
    <tr>
      <td>6530010932</td>
      <td>CHITHILA TRANSPORT</td>
      <td>FZ-CUL-26/12-0000418</td>
      <td>E 41208KTBE226</td>
      <td>12/02/2026 01:30:00 PM</td>
      <td>41-4239</td>
      <td>LCL</td>
      <td>14.5</td>
      <td>B098114/15</td>
    </tr>
    <tr>
      <td>6530010525</td>
      <td>CHITHILA TRANSPORT</td>
      <td>FZ-CUL-26/11-0000332</td>
      <td>E110699KTBE126</td>
      <td>11/21/2026 11:33:00 AM</td>
      <td>41-4239</td>
      <td>LCL</td>
      <td>14.5</td>
      <td>B096261/62</td>
    </tr>
  </table>
</div>
`;

export async function POST() {
  const user = await getSessionUser();
  if (!user || user.role !== "ADMIN") {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  try {
    const sampleEmails = [
      {
        subject: "Re: CHITHILA PO REPORT 2026.11.26 - 2nd Reminder!!!!",
        html: SAMPLE_ADVANTIS_HTML_1,
        from: "bhagya.srimali@advantis.world",
        to: ["chithilatransport01@gmail.com"],
        cc: [
          "prasad.thilakarathne@advantis.world",
          "gangani.withanage@advantis.world",
          "billing.support@advantis.world",
          "rishan.gayantha@advantis.world",
          "dinesh.pushpakumara@advantis.world",
        ],
        threadId: "demo-thread-20261126",
        rfcMessageId: "<demo-20261127-reminder@advantis.world>",
        receivedAt: new Date(Date.now() - 1000 * 60 * 60 * 18).toISOString(),
      },
      {
        subject: "CHITHILA PO REPORT 2026.12.02",
        html: SAMPLE_ADVANTIS_HTML_2,
        from: "bhagya.srimali@advantis.world",
        to: ["chithilatransport01@gmail.com"],
        cc: [
          "prasad.thilakarathne@advantis.world",
          "gangani.withanage@advantis.world",
          "billing.support@advantis.world",
          "rishan.gayantha@advantis.world",
          "dinesh.pushpakumara@advantis.world",
        ],
        threadId: "demo-thread-20261202",
        rfcMessageId: "<demo-20261202-report@advantis.world>",
        receivedAt: new Date(Date.now() - 1000 * 60 * 60 * 4).toISOString(),
      },
    ];

    let inserted = 0;
    let updated = 0;

    for (const email of sampleEmails) {
      const rows = parseAdvantisEmailHtml(email.html);
      const isReminder = detectIsReminderEmail(email.subject, email.html);

      for (const row of rows) {
        const res = await upsertPORequestFromEmail({
          ...row,
          mail_provider: "demo",
          gmail_message_id: null,
          gmail_thread_id: email.threadId,
          rfc_message_id: email.rfcMessageId,
          email_subject: email.subject,
          from_email: email.from,
          to_emails: parseEmailAddresses(email.to),
          cc_emails: parseEmailAddresses(email.cc),
          email_received_at: email.receivedAt,
          is_reminder: isReminder,
        });
        if (res.action === "inserted") inserted += 1;
        else if (res.action === "updated_reminder") updated += 1;
      }
    }

    // Seed sample driver accounts if not present yet
    const sampleDrivers = [
      {
        username: "kasun",
        full_name: "Kasun Silva",
        phone: "0771234567",
        assigned_vehicle: "41-4239",
        pin: "1111",
      },
      {
        username: "nimal",
        full_name: "Nimal Perera",
        phone: "0777654321",
        assigned_vehicle: "DAC-1694",
        pin: "2222",
      },
    ];

    let driversCreated = 0;
    for (const drv of sampleDrivers) {
      const exists = await findUserByUsername(drv.username);
      if (!exists) {
        await createDriverAccount(drv);
        driversCreated += 1;
      }
    }

    // Seed sample day-to-day driver uploads (unmatched until Admin runs Auto-Match)
    const existingLogs = await listDriverDailyUploads({ status: "ALL" });
    let dailyLogsCreated = 0;
    if (existingLogs.length === 0) {
      const nimal = await findUserByUsername("nimal");
      const kasun = await findUserByUsername("kasun");
      const samplePdfBytes = Buffer.from(
        "%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] >> endobj\ntrailer << /Size 4 /Root 1 0 R >>\n%%EOF\n",
        "utf8"
      );

      const sampleDaily = [
        {
          trip_date: "2026-11-26",
          driver_id: nimal?.id || null,
          driver_name: "Nimal Perera",
          vehicle_no: "DAC-1694",
          doc_type: "GATE_PASS" as const,
          file_name: "Scan_2026-11-26_DAC1694_GATE_PASS.pdf",
          notes: "Katunayake gate pass + BOI seal copy",
        },
        {
          trip_date: "2026-12-02",
          driver_id: kasun?.id || null,
          driver_name: "Kasun Silva",
          vehicle_no: "41-4239",
          doc_type: "BOI_PASS" as const,
          file_name: "Scan_2026-12-02_414239_BOI_PASS.pdf",
          notes: "BOI entry + highway toll slip",
        },
      ];

      for (const sd of sampleDaily) {
        const stored = await saveStoredFile({
          folder: "uploads",
          poNumber: `daily-${sd.trip_date}`,
          fileName: sd.file_name,
          buffer: samplePdfBytes,
          contentType: "application/pdf",
        });
        await createDriverDailyUpload({
          ...sd,
          mime_type: "application/pdf",
          file_size: samplePdfBytes.length,
          storage_path: stored.storagePath,
          file_url: stored.fileUrl,
        });
        dailyLogsCreated += 1;
      }
    }

    return NextResponse.json({
      ok: true,
      posInserted: inserted,
      posUpdated: updated,
      driversCreated,
      dailyLogsCreated,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to seed demo data" },
      { status: 500 }
    );
  }
}
