import nodemailer from "nodemailer";
import { getAuthenticatedGmailClient } from "./gmail";
import { isTitanMailConfigured } from "./titan";
import type { AirforcePassRecord } from "./types";

export interface SendAirforcePassEmailResult {
  success: boolean;
  messageId: string;
  recipient: string;
  provider: "titan" | "gmail" | "simulated";
}

export async function sendAirforcePassEmail(params: {
  pass: AirforcePassRecord;
  pdfBuffer: Buffer;
  recipientOverride?: string;
}): Promise<SendAirforcePassEmailResult> {
  const { pass, pdfBuffer } = params;
  const recipient = (params.recipientOverride || pass.email_to || "passofficebia@gmail.com").trim();
  const subject = pass.email_subject || "Day pass Approvel";
  const fileName = pass.pdf_filename || `AirForce_Pass_${pass.visit_date}_${pass.vehicle_number}.pdf`;

  const textBody = [
    `Commanding Officer,`,
    `Sri Lanka Air Force,`,
    `Bandaranayake International Air Port,`,
    `Katunayake.`,
    ``,
    `Dear sir,`,
    ``,
    `REQUEST FOR CARGO VILLAGE VEHICLE AND DRIVER ONE DAY PERMISSION APPROVAL`,
    ``,
    `Driver Name  : ${pass.driver_name}`,
    `Driver I.D.  : ${pass.driver_id_card}`,
    `Vehicle No.  : ${pass.vehicle_number}`,
    `Driver Phone : ${pass.driver_phone || "N/A"}`,
    `Shipment Date: ${pass.visit_date}`,
    ``,
    `Please find the official letter attached on letterhead.`,
    ``,
    `Thank you`,
    `Best regards,`,
    `CHITHILA TRANSPORT SERVICE`,
    `No. 20 / A, Amuna Rd, Seeduwa.`,
    `Telephone: 077 5220563 | 077 4139621 | 011 2254016`,
    `chithilatransport01@gmail.com | laxamangunsekara05@gmail.com`,
  ].join("\n");

  const htmlBody = `
    <div style="font-family: Arial, sans-serif; color: #1e293b; line-height: 1.6; max-width: 650px;">
      <p>Commanding Officer,<br>
      Sri Lanka Air Force,<br>
      Bandaranayake International Air Port,<br>
      Katunayake.</p>

      <p>Dear sir,</p>

      <p style="font-weight: bold; text-decoration: underline;">
        REQUEST FOR CARGO VILLAGE VEHICLE AND DRIVER ONE DAY PERMISSION APPROVAL
      </p>

      <table style="border-collapse: collapse; margin: 16px 0; font-size: 15px;">
        <tr>
          <td style="padding: 4px 12px 4px 0; font-weight: bold; width: 140px;">Driver Name</td>
          <td style="padding: 4px 8px;">:</td>
          <td style="padding: 4px 0; font-weight: bold;">${pass.driver_name}</td>
        </tr>
        <tr>
          <td style="padding: 4px 12px 4px 0; font-weight: bold;">Driver I.D.</td>
          <td style="padding: 4px 8px;">:</td>
          <td style="padding: 4px 0; font-weight: bold;">${pass.driver_id_card}</td>
        </tr>
        <tr>
          <td style="padding: 4px 12px 4px 0; font-weight: bold;">Vehicle No.</td>
          <td style="padding: 4px 8px;">:</td>
          <td style="padding: 4px 0; font-weight: bold;">${pass.vehicle_number}</td>
        </tr>
        <tr>
          <td style="padding: 4px 12px 4px 0; font-weight: bold;">Driver Phone</td>
          <td style="padding: 4px 8px;">:</td>
          <td style="padding: 4px 0; font-weight: bold;">${pass.driver_phone || "N/A"}</td>
        </tr>
        <tr>
          <td style="padding: 4px 12px 4px 0; font-weight: bold;">Shipment Date</td>
          <td style="padding: 4px 8px;">:</td>
          <td style="padding: 4px 0; font-weight: bold;">${pass.visit_date}</td>
        </tr>
      </table>

      <p>Please find the official letter attached on letterhead.</p>

      <p>Thank you<br>
      <strong>Best regards,</strong><br>
      <span style="color: #002b7f; font-weight: bold;">CHITHILA TRANSPORT SERVICE</span><br>
      No. 20 / A, Amuna Rd, Seeduwa.<br>
      Telephone: 077 5220563 | 077 4139621 | 011 2254016<br>
      chithilatransport01@gmail.com</p>
    </div>
  `;

  // 1. Try Titan Mail SMTP if configured
  if (isTitanMailConfigured()) {
    const titanEmail = process.env.TITAN_EMAIL!.trim();
    const transporter = nodemailer.createTransport({
      host: process.env.TITAN_IMAP_HOST?.replace("imap.", "smtp.") || "smtp.titan.email",
      port: Number(process.env.TITAN_SMTP_PORT || 465),
      secure: Number(process.env.TITAN_SMTP_PORT || 465) === 465,
      auth: {
        user: titanEmail,
        pass: process.env.TITAN_PASSWORD!,
      },
    });

    const info = await transporter.sendMail({
      from: `"Chithila Transport Service" <${titanEmail}>`,
      to: recipient,
      subject,
      text: textBody,
      html: htmlBody,
      attachments: [
        {
          filename: fileName,
          content: pdfBuffer,
          contentType: "application/pdf",
        },
      ],
    });

    return {
      success: true,
      messageId: info.messageId || `titan-${Date.now()}`,
      recipient,
      provider: "titan",
    };
  }

  // 2. Try Gmail OAuth if configured
  try {
    const auth = await getAuthenticatedGmailClient().catch(() => null);
    if (auth) {
      // Build MIME message with attachment
      const boundary = `----=_Part_${Date.now()}_${Math.random().toString(36).substring(2)}`;
      const mimeLines = [
        `From: "Chithila Transport Service" <${auth.accountEmail}>`,
        `To: ${recipient}`,
        `Subject: ${subject}`,
        `MIME-Version: 1.0`,
        `Content-Type: multipart/mixed; boundary="${boundary}"`,
        ``,
        `--${boundary}`,
        `Content-Type: text/html; charset="UTF-8"`,
        `Content-Transfer-Encoding: 7bit`,
        ``,
        htmlBody,
        ``,
        `--${boundary}`,
        `Content-Type: application/pdf; name="${fileName}"`,
        `Content-Disposition: attachment; filename="${fileName}"`,
        `Content-Transfer-Encoding: base64`,
        ``,
        pdfBuffer.toString("base64"),
        ``,
        `--${boundary}--`,
      ];

      const raw = Buffer.from(mimeLines.join("\r\n")).toString("base64url");
      const res = await auth.gmail.users.messages.send({
        userId: "me",
        requestBody: { raw },
      });

      return {
        success: true,
        messageId: res.data.id || `gmail-${Date.now()}`,
        recipient,
        provider: "gmail",
      };
    }
  } catch (err) {
    console.warn("Air Force Pass email via Gmail OAuth failed:", err);
  }

  // 3. Simulated fallback if in demo/dev mode without email credentials
  console.log(`[SIMULATED EMAIL] Sending Air Force Pass to ${recipient} with ${fileName}`);
  return {
    success: true,
    messageId: `simulated-${Date.now()}`,
    recipient,
    provider: "simulated",
  };
}
