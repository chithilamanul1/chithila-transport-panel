import fs from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { calculateInvoiceTotalBalance } from "./invoiceDefaults";
import type { InvoicePayload } from "./types";

function formatRs(val: number | null | undefined): string {
  if (val === null || val === undefined || Number.isNaN(Number(val)) || Number(val) === 0) {
    return "";
  }
  const num = Number(val);
  return Number.isInteger(num)
    ? `RS  ${num.toLocaleString("en-US")}`
    : `RS  ${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function safeText(v: string | null | undefined): string {
  return String(v ?? "")
    .replace(/[^\x20-\x7E\n]/g, " ")
    .trim();
}

function drawBoxText(params: {
  page: PDFPage;
  font: PDFFont;
  text: string;
  x: number;
  y: number;
  size: number;
  color?: ReturnType<typeof rgb>;
}) {
  const { page, font, text, x, y, size, color = rgb(0.08, 0.08, 0.08) } = params;
  if (!text) return;
  page.drawText(text, { x, y, size, font, color });
}

export async function generateChithilaInvoicePdf(
  payload: InvoicePayload
): Promise<{ buffer: Buffer; totalBalance: number; fileName: string }> {
  const pdfDoc = await PDFDocument.create();
  // Standard A4 portrait (595.28 x 841.89)
  const pageW = 595.28;
  const pageH = 841.89;
  const page = pdfDoc.addPage([pageW, pageH]);

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontItalic = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const black = rgb(0.05, 0.05, 0.05);
  const darkGray = rgb(0.22, 0.22, 0.22);
  const borderGray = rgb(0.15, 0.15, 0.15);
  const lightDot = rgb(0.55, 0.55, 0.55);

  const marginX = 52;
  const contentW = pageW - marginX * 2;

  // 1. Centered Company Header
  const companyTitle = "CHITHILA TRANSPORT SERVICE";
  const titleW = fontBold.widthOfTextAtSize(companyTitle, 17);
  page.drawText(companyTitle, {
    x: (pageW - titleW) / 2,
    y: pageH - 46,
    size: 17,
    font: fontBold,
    color: black,
  });

  const addrLine = "NO. 20 A, AMUNA ROAD, SEEDUWA";
  const addrW = fontBold.widthOfTextAtSize(addrLine, 8.5);
  page.drawText(addrLine, {
    x: (pageW - addrW) / 2,
    y: pageH - 61,
    size: 8.5,
    font: fontBold,
    color: black,
  });

  // INVOICE heading
  page.drawText("INVOICE", {
    x: marginX + 2,
    y: pageH - 90,
    size: 13.5,
    font: fontBold,
    color: black,
  });

  // 2. Top Two-Column Boxes: Bill To (Left) & Date/Invoice/Ref/PO (Right)
  const billToBoxX = marginX;
  const billToBoxW = 228;
  const billToBoxH = 68;
  const billToTopY = pageH - 102;

  page.drawRectangle({
    x: billToBoxX,
    y: billToTopY - billToBoxH,
    width: billToBoxW,
    height: billToBoxH,
    borderColor: borderGray,
    borderWidth: 1.5,
  });

  const billLines = safeText(payload.bill_to || "ADVANTIS FREE ZONE\nIPZ\nKATUNAYAKE")
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  billLines.slice(0, 4).forEach((line, idx) => {
    drawBoxText({
      page,
      font: fontBold,
      text: line,
      x: billToBoxX + 12,
      y: billToTopY - 20 - idx * 14,
      size: 10,
      color: black,
    });
  });

  // Right stacked metadata boxes
  const rightBoxX = pageW - marginX - 205;
  const rightBoxW = 205;
  const metaBoxes: Array<{ label: string; value: string; height: number }> = [
    { label: "DATE", value: safeText(payload.invoice_date), height: 28 },
    { label: "INVOICE NO.", value: safeText(payload.invoice_no), height: 28 },
    { label: "Transport Ref. NO", value: safeText(payload.transport_ref_no), height: 32 },
    { label: "Hayleys P.O. NO", value: safeText(payload.po_numbers), height: 42 },
  ];

  let cursorY = pageH - 84;
  for (const box of metaBoxes) {
    const boxY = cursorY - box.height;
    page.drawRectangle({
      x: rightBoxX,
      y: boxY,
      width: rightBoxW,
      height: box.height,
      borderColor: borderGray,
      borderWidth: 1.4,
    });
    page.drawText(box.label, {
      x: rightBoxX + 6,
      y: cursorY - 12,
      size: 8.5,
      font: fontBold,
      color: black,
    });

    const valLines = box.value
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (box.label === "Hayleys P.O. NO" && valLines.length > 1) {
      valLines.slice(0, 2).forEach((ln, idx) => {
        page.drawText(ln, {
          x: rightBoxX + 86,
          y: cursorY - 13 - idx * 13,
          size: 10,
          font: fontBold,
          color: black,
        });
      });
    } else if (box.value) {
      const labelW = fontBold.widthOfTextAtSize(box.label, 8.5);
      page.drawText(box.value, {
        x: Math.max(rightBoxX + labelW + 12, rightBoxX + 86),
        y: cursorY - (box.height / 2 + 3),
        size: 10,
        font: fontBold,
        color: black,
      });
    }

    cursorY = boxY - 8;
  }

  // 3. Trip Details Section (Shipper, Transport From, Transport To, Vehicle No., Container No.)
  const tripRows: Array<{ label: string; value: string; rightExtra?: string }> = [
    { label: "Shipper", value: safeText(payload.shipper) },
    { label: "Transport From", value: safeText(payload.transport_from) },
    { label: "Transport To", value: safeText(payload.transport_to) },
    { label: "Vehicle No.", value: safeText(payload.vehicle_no) },
    {
      label: "Container No.",
      value: safeText(payload.container_no),
      rightExtra: payload.cusdec_no?.trim() ? `Cusdec: ${safeText(payload.cusdec_no)}` : undefined,
    },
  ];

  let tripY = pageH - 228;
  for (const row of tripRows) {
    page.drawText(row.label, {
      x: marginX,
      y: tripY,
      size: 10.5,
      font: fontRegular,
      color: black,
    });
    page.drawText(":", {
      x: marginX + 105,
      y: tripY,
      size: 10.5,
      font: fontBold,
      color: black,
    });

    // Subtle underline across value area
    page.drawLine({
      start: { x: marginX + 116, y: tripY - 3 },
      end: { x: marginX + 350, y: tripY - 3 },
      thickness: 0.7,
      dashArray: [2, 2],
      color: lightDot,
    });

    if (row.value) {
      page.drawText(row.value, {
        x: marginX + 120,
        y: tripY,
        size: 10.5,
        font: fontBold,
        color: black,
      });
    }
    if (row.rightExtra) {
      page.drawText(row.rightExtra, {
        x: marginX + 360,
        y: tripY,
        size: 9,
        font: fontRegular,
        color: darkGray,
      });
    }
    tripY -= 20;
  }

  // 4. Start Date / Start Time / End Date / End Time Grid
  const dtTopY = tripY - 6;
  const dtRowH = 24;
  const dtHalfW = contentW / 2;

  for (let r = 0; r < 2; r++) {
    const y = dtTopY - (r + 1) * dtRowH;
    page.drawRectangle({
      x: marginX,
      y,
      width: contentW,
      height: dtRowH,
      borderColor: borderGray,
      borderWidth: 1,
    });
    page.drawLine({
      start: { x: marginX + dtHalfW, y },
      end: { x: marginX + dtHalfW, y: y + dtRowH },
      thickness: 1,
      color: borderGray,
    });

    const leftLabel = r === 0 ? "Start Date" : "End Date";
    const leftVal = r === 0 ? safeText(payload.start_date) : safeText(payload.end_date);
    const rightLabel = r === 0 ? "Start Time" : "End Time";
    const rightVal = r === 0 ? safeText(payload.start_time) : safeText(payload.end_time);

    page.drawText(leftLabel, {
      x: marginX + 8,
      y: y + 8,
      size: 10,
      font: fontRegular,
      color: black,
    });
    if (leftVal) {
      page.drawText(leftVal, {
        x: marginX + 95,
        y: y + 8,
        size: 10,
        font: fontBold,
        color: black,
      });
    }

    page.drawText(rightLabel, {
      x: marginX + dtHalfW + 8,
      y: y + 8,
      size: 10,
      font: fontRegular,
      color: black,
    });
    if (rightVal) {
      page.drawText(rightVal, {
        x: marginX + dtHalfW + 95,
        y: y + 8,
        size: 10,
        font: fontBold,
        color: black,
      });
    }
  }

  // 5. Total Km Bar
  const kmTopY = dtTopY - 2 * dtRowH - 14;
  const kmH = 24;
  page.drawRectangle({
    x: marginX,
    y: kmTopY - kmH,
    width: contentW,
    height: kmH,
    borderColor: borderGray,
    borderWidth: 1,
  });
  page.drawLine({
    start: { x: marginX + 165, y: kmTopY - kmH },
    end: { x: marginX + 165, y: kmTopY },
    thickness: 1,
    color: borderGray,
  });
  page.drawText("Total Km", {
    x: marginX + 8,
    y: kmTopY - 16,
    size: 10,
    font: fontRegular,
    color: black,
  });
  if (payload.total_km?.trim()) {
    page.drawText(safeText(payload.total_km), {
      x: marginX + 178,
      y: kmTopY - 16,
      size: 10,
      font: fontBold,
      color: black,
    });
  }

  // 6. Charges Table
  const totalBalance = calculateInvoiceTotalBalance(payload);
  const chargeRows: Array<{ label: string; amountText: string; bold?: boolean }> = [
    { label: "Transport Charge", amountText: formatRs(payload.transport_charge) },
    { label: "Stuffing Charges", amountText: formatRs(payload.stuffing_charges) },
    { label: "Express Way Charges", amountText: formatRs(payload.express_way_charges) },
    { label: "BOI Charges", amountText: formatRs(payload.boi_charges) },
    { label: "Cargo Charges", amountText: formatRs(payload.cargo_charges) },
    {
      label: safeText(payload.other_charge_label),
      amountText: formatRs(payload.other_charge_amount),
    },
    { label: "Deduction", amountText: formatRs(payload.deduction) },
    {
      label: "TOTAL BALANCE",
      amountText: formatRs(totalBalance),
      bold: true,
    },
    {
      label: "SUB TOTAL",
      amountText: payload.sub_total ? formatRs(payload.sub_total) : "",
      bold: true,
    },
  ];

  const chargesTopY = kmTopY - kmH - 14;
  const chargeRowH = 24;
  const splitX = marginX + contentW - 145;

  chargeRows.forEach((row, idx) => {
    const y = chargesTopY - (idx + 1) * chargeRowH;
    page.drawRectangle({
      x: marginX,
      y,
      width: contentW,
      height: chargeRowH,
      borderColor: borderGray,
      borderWidth: 1,
    });
    page.drawLine({
      start: { x: splitX, y },
      end: { x: splitX, y: y + chargeRowH },
      thickness: 1,
      color: borderGray,
    });

    if (row.label) {
      page.drawText(row.label, {
        x: marginX + 8,
        y: y + 8,
        size: 10,
        font: row.bold ? fontBold : fontRegular,
        color: black,
      });
    }
    if (row.amountText) {
      page.drawText(row.amountText, {
        x: splitX + 12,
        y: y + 8,
        size: 10.5,
        font: fontBold,
        color: black,
      });
    }
  });

  // 7. Footer: Cheque Payee & Signed Stamp
  const tableBottomY = chargesTopY - chargeRows.length * chargeRowH;
  const payeeName = safeText(payload.cheque_payee || "V.H.L. Gunasekara");
  page.drawText(`Please arrange cheque in favour of "${payeeName}"`, {
    x: marginX,
    y: tableBottomY - 34,
    size: 10,
    font: fontItalic,
    color: black,
  });

  if (payload.include_stamp !== false) {
    try {
      const stampPath = path.resolve(
        /*turbopackIgnore: true*/ process.cwd(),
        "public",
        "images",
        "chithila-signed-stamp.png"
      );
      const stampBytes = await fs.readFile(stampPath);
      const stampImg = await pdfDoc.embedPng(stampBytes);
      const drawW = 190;
      const drawH = (stampImg.height / stampImg.width) * drawW;
      page.drawImage(stampImg, {
        x: pageW - marginX - drawW + 8,
        y: Math.max(36, tableBottomY - 22 - drawH),
        width: drawW,
        height: drawH,
      });
    } catch (err) {
      console.warn("Could not embed chithila-signed-stamp.png:", err);
    }
  }

  const pdfBytes = await pdfDoc.save();
  const cleanPoTag = safeText(payload.po_numbers)
    .split(/[\n,;]+/)[0]
    ?.replace(/[^a-zA-Z0-9_-]/g, "");
  const cleanRefTag = safeText(payload.transport_ref_no).replace(/[^a-zA-Z0-9_-]/g, "");
  const fileName = cleanPoTag
    ? `Invoice_${cleanPoTag}.pdf`
    : cleanRefTag
      ? `Invoice_${cleanRefTag}.pdf`
      : `Chithila_Invoice_${Date.now()}.pdf`;

  return {
    buffer: Buffer.from(pdfBytes),
    totalBalance,
    fileName,
  };
}
