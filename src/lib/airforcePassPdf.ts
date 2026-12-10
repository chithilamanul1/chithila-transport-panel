import fs from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";

export interface AirForcePassPayload {
  passRef?: string;
  driverName: string;
  driverIdCard: string;
  vehicleNumber: string;
  driverPhone?: string | null;
  visitDate: string; // YYYY-MM-DD
}

function safeText(v: string | null | undefined): string {
  return String(v ?? "")
    .replace(/[^\x20-\x7E\n]/g, " ")
    .trim();
}

export async function generateAirForcePassPdf(
  payload: AirForcePassPayload
): Promise<{ buffer: Buffer; fileName: string; passRef: string }> {
  const pdfDoc = await PDFDocument.create();

  // Standard A4 portrait (595.28 x 841.89)
  const pageW = 595.28;
  const pageH = 841.89;
  const page = pdfDoc.addPage([pageW, pageH]);

  const fontTimes = await pdfDoc.embedFont(StandardFonts.TimesRoman);
  const fontTimesBold = await pdfDoc.embedFont(StandardFonts.TimesRomanBold);
  const fontHelvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontHelveticaBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const navyBlue = rgb(0 / 255, 43 / 255, 127 / 255);
  const textDark = rgb(0.1, 0.1, 0.1);
  const textMuted = rgb(0.35, 0.35, 0.35);
  const lineBlue = rgb(0 / 255, 43 / 255, 127 / 255);

  const marginX = 54;
  let cursorY = pageH - 45;

  // 1. Load private server assets (logo & signature)
  const serverAssetsDir = path.join(process.cwd(), "src", "server-assets");
  let logoImg;
  try {
    const logoBytes = await fs.readFile(path.join(serverAssetsDir, "logo.png"));
    logoImg = await pdfDoc.embedPng(logoBytes);
  } catch {
    // If not found in server-assets, try public/images
    try {
      const altLogo = await fs.readFile(path.join(process.cwd(), "public", "images", "chithila-pass-logo.png"));
      logoImg = await pdfDoc.embedPng(altLogo);
    } catch {
      logoImg = null;
    }
  }

  let signatureImg;
  try {
    const sigBytes = await fs.readFile(path.join(serverAssetsDir, "signature.png"));
    signatureImg = await pdfDoc.embedPng(sigBytes);
  } catch {
    signatureImg = null;
  }

  // 2. Draw Header
  const headerTopY = cursorY;
  const logoW = 80;
  const logoH = 80;

  if (logoImg) {
    page.drawImage(logoImg, {
      x: marginX,
      y: headerTopY - logoH + 10,
      width: logoW,
      height: logoH,
    });
  }

  // Company Name and details centered in the content area or beside logo
  const titleText = "CHITHILA TRANSPORT SERVICE";
  const titleSize = 17;
  const titleW = fontHelveticaBold.widthOfTextAtSize(titleText, titleSize);

  const addressText = "No. 20 / A, Amuna Rd, Seeduwa.";
  const contactText = "Telephone: 077 5220563 | 077 4139621 | 011 2254016";
  const emailText = "chithilatransport01@gmail.com | laxamangunsekara05@gmail.com";

  const headerCenterX = marginX + logoW + (pageW - marginX * 2 - logoW) / 2;

  page.drawText(titleText, {
    x: headerCenterX - titleW / 2,
    y: headerTopY - 14,
    size: titleSize,
    font: fontHelveticaBold,
    color: navyBlue,
  });

  page.drawText(addressText, {
    x: headerCenterX - fontHelvetica.widthOfTextAtSize(addressText, 10) / 2,
    y: headerTopY - 32,
    size: 10,
    font: fontHelvetica,
    color: textMuted,
  });

  page.drawText(contactText, {
    x: headerCenterX - fontHelvetica.widthOfTextAtSize(contactText, 9.5) / 2,
    y: headerTopY - 47,
    size: 9.5,
    font: fontHelvetica,
    color: textMuted,
  });

  page.drawText(emailText, {
    x: headerCenterX - fontHelvetica.widthOfTextAtSize(emailText, 9) / 2,
    y: headerTopY - 61,
    size: 9,
    font: fontHelvetica,
    color: textMuted,
  });

  // Divider Line
  cursorY = headerTopY - 80;
  page.drawLine({
    start: { x: marginX, y: cursorY },
    end: { x: pageW - marginX, y: cursorY },
    thickness: 2.2,
    color: lineBlue,
  });

  cursorY -= 30;

  // 3. Date Row
  const cleanDate = safeText(payload.visitDate) || new Date().toISOString().slice(0, 10);
  page.drawText(cleanDate, {
    x: marginX,
    y: cursorY,
    size: 12,
    font: fontTimes,
    color: textDark,
  });

  cursorY -= 32;

  // 4. Recipient
  const recipientLines = [
    "Commanding Officer,",
    "Sri Lanka Air Force,",
    "Bandaranayake International Air Port,",
    "Katunayake.",
  ];

  for (const line of recipientLines) {
    page.drawText(line, {
      x: marginX,
      y: cursorY,
      size: 12,
      font: fontTimes,
      color: textDark,
    });
    cursorY -= 17;
  }

  cursorY -= 15;

  // 5. Salutation
  page.drawText("Dear sir,", {
    x: marginX,
    y: cursorY,
    size: 12,
    font: fontTimes,
    color: textDark,
  });

  cursorY -= 25;

  // 6. Subject (Bold + Underline)
  const subjectText = "REQUEST FOR CARGO VILLAGE VEHICLE AND DRIVER ONE DAY PERMISSION APPROVAL";
  const subjectSize = 11.5;
  const subjectW = fontTimesBold.widthOfTextAtSize(subjectText, subjectSize);

  page.drawText(subjectText, {
    x: marginX,
    y: cursorY,
    size: subjectSize,
    font: fontTimesBold,
    color: textDark,
  });

  page.drawLine({
    start: { x: marginX, y: cursorY - 2 },
    end: { x: marginX + Math.min(subjectW, pageW - marginX * 2), y: cursorY - 2 },
    thickness: 1,
    color: textDark,
  });

  cursorY -= 34;

  // 7. Details Table
  const labelX = marginX + 18;
  const colonX = marginX + 130;
  const valueX = marginX + 145;

  const fields = [
    { label: "Driver Name", value: safeText(payload.driverName) },
    { label: "Driver I.D.", value: safeText(payload.driverIdCard) },
    { label: "Vehicle No.", value: safeText(payload.vehicleNumber) },
    { label: "Driver Phone", value: safeText(payload.driverPhone) || "N/A" },
    { label: "Shipment Date", value: cleanDate },
  ];

  for (const f of fields) {
    page.drawText(f.label, {
      x: labelX,
      y: cursorY,
      size: 12,
      font: fontTimes,
      color: textDark,
    });
    page.drawText(":", {
      x: colonX,
      y: cursorY,
      size: 12,
      font: fontTimesBold,
      color: textDark,
    });
    page.drawText(f.value, {
      x: valueX,
      y: cursorY,
      size: 12,
      font: fontTimesBold,
      color: textDark,
    });
    cursorY -= 22;
  }

  cursorY -= 20;

  // 8. Closing
  page.drawText("Thank you", {
    x: marginX,
    y: cursorY,
    size: 12,
    font: fontTimes,
    color: textDark,
  });

  cursorY -= 20;

  page.drawText("Best regards,", {
    x: marginX,
    y: cursorY,
    size: 12,
    font: fontTimes,
    color: textDark,
  });

  cursorY -= 15;

  // 9. Signature (Injected strictly on server side)
  if (signatureImg) {
    const sigW = 140;
    const sigH = (signatureImg.height / signatureImg.width) * sigW;
    page.drawImage(signatureImg, {
      x: marginX,
      y: cursorY - sigH,
      width: sigW,
      height: sigH,
    });
    cursorY -= sigH + 5;
  } else {
    cursorY -= 40;
  }

  page.drawText("Signature", {
    x: marginX,
    y: cursorY,
    size: 11,
    font: fontTimesBold,
    color: textDark,
  });

  // 10. Footer with reference number
  const passRef =
    payload.passRef ||
    `AF-${cleanDate.replace(/-/g, "")}-${safeText(payload.vehicleNumber).replace(/[^a-zA-Z0-9]/g, "").slice(-4)}`;

  page.drawLine({
    start: { x: marginX, y: 55 },
    end: { x: pageW - marginX, y: 55 },
    thickness: 0.8,
    color: rgb(0.8, 0.8, 0.8),
  });

  page.drawText("Generated by Chithila Transport Service · Portal Operations", {
    x: marginX,
    y: 40,
    size: 9,
    font: fontHelvetica,
    color: textMuted,
  });

  page.drawText(`Ref: ${passRef}`, {
    x: pageW - marginX - fontHelvetica.widthOfTextAtSize(`Ref: ${passRef}`, 9),
    y: 40,
    size: 9,
    font: fontHelvetica,
    color: textMuted,
  });

  const pdfBytes = await pdfDoc.save();
  const cleanDriver = safeText(payload.driverName).replace(/[^a-zA-Z0-9_-]/g, "_") || "Driver";
  const fileName = `AirForce_Pass_${cleanDate}_${cleanDriver}.pdf`;

  return {
    buffer: Buffer.from(pdfBytes),
    fileName,
    passRef,
  };
}
