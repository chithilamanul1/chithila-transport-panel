import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { PORequestRecord, TripHireRecord } from "./types";

export interface StatementItem {
  id: string;
  date: string;
  ref_no: string;
  po_number: string;
  invoice_number?: string | null;
  vehicle_no: string;
  destination: string;
  billed_amount: number;
  received_amount: number;
  balance_due: number;
  days_overdue: number;
  status: string;
}

export interface StatementPdfOptions {
  client_name?: string;
  statement_date?: string;
  title?: string;
  items: StatementItem[];
  bank_details?: {
    account_name?: string;
    bank_name?: string;
    account_no?: string;
    branch?: string;
  };
}

function formatRs(num: number): string {
  if (num === 0) return "RS 0.00";
  return `RS ${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function safeText(v: string | null | undefined): string {
  return String(v ?? "")
    .replace(/[^\x20-\x7E]/g, " ")
    .trim();
}

export async function generateStatementOfAccountPdf(
  options: StatementPdfOptions
): Promise<{ buffer: Buffer; totalDue: number; fileName: string }> {
  const pdfDoc = await PDFDocument.create();
  const pageW = 595.28;
  const pageH = 841.89;

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontOblique = await pdfDoc.embedFont(StandardFonts.HelveticaOblique);

  const black = rgb(0.06, 0.06, 0.06);
  const grayText = rgb(0.35, 0.35, 0.35);
  const primaryNavy = rgb(0.08, 0.22, 0.42);
  const borderGray = rgb(0.75, 0.78, 0.82);
  const rowShade = rgb(0.96, 0.97, 0.99);
  const alertRed = rgb(0.75, 0.1, 0.1);

  const marginX = 40;
  const contentW = pageW - marginX * 2;

  const clientName = options.client_name || "Advantis Free Zone / Hayleys";
  const statementDate = options.statement_date || new Date().toISOString().slice(0, 10);
  const items = options.items || [];

  const totalBilled = items.reduce((s, i) => s + (i.billed_amount || 0), 0);
  const totalReceived = items.reduce((s, i) => s + (i.received_amount || 0), 0);
  const totalDue = items.reduce((s, i) => s + (i.balance_due || 0), 0);

  // Pagination support: 18 items per page
  const itemsPerPage = 18;
  const pageCount = Math.max(1, Math.ceil(items.length / itemsPerPage));

  for (let pageIdx = 0; pageIdx < pageCount; pageIdx++) {
    const page = pdfDoc.addPage([pageW, pageH]);
    let currentY = pageH - 40;

    // Header banner on first page
    if (pageIdx === 0) {
      // Company Title
      page.drawText("CHITHILA TRANSPORT SERVICE", {
        x: marginX,
        y: currentY,
        size: 16,
        font: fontBold,
        color: primaryNavy,
      });

      page.drawText("NO. 20 A, AMUNA ROAD, SEEDUWA, SRI LANKA", {
        x: marginX,
        y: currentY - 14,
        size: 8.5,
        font: fontRegular,
        color: grayText,
      });

      page.drawText("TEL: 077 341 0449 / 071 812 0449  |  TAX REG NO: WHT-CTS-01", {
        x: marginX,
        y: currentY - 26,
        size: 8,
        font: fontRegular,
        color: grayText,
      });

      // Statement Title (Right aligned)
      const docTitle = "STATEMENT OF ACCOUNT";
      const docTitleW = fontBold.widthOfTextAtSize(docTitle, 14);
      page.drawText(docTitle, {
        x: pageW - marginX - docTitleW,
        y: currentY,
        size: 14,
        font: fontBold,
        color: primaryNavy,
      });

      const subTitle = "OUTSTANDING BALANCES";
      const subTitleW = fontBold.widthOfTextAtSize(subTitle, 9);
      page.drawText(subTitle, {
        x: pageW - marginX - subTitleW,
        y: currentY - 14,
        size: 9,
        font: fontBold,
        color: alertRed,
      });

      currentY -= 40;

      // Divider line
      page.drawLine({
        start: { x: marginX, y: currentY },
        end: { x: pageW - marginX, y: currentY },
        thickness: 1.5,
        color: primaryNavy,
      });

      currentY -= 15;

      // Account Info Cards (Client Info Box + Summary Box)
      const boxW = (contentW - 16) / 2;
      const boxH = 65;

      // Left Box: Client Info
      page.drawRectangle({
        x: marginX,
        y: currentY - boxH,
        width: boxW,
        height: boxH,
        borderColor: borderGray,
        borderWidth: 1,
        color: rgb(0.98, 0.98, 0.99),
      });

      page.drawText("STATEMENT ISSUED TO:", {
        x: marginX + 10,
        y: currentY - 15,
        size: 8,
        font: fontBold,
        color: grayText,
      });
      page.drawText(safeText(clientName), {
        x: marginX + 10,
        y: currentY - 28,
        size: 11,
        font: fontBold,
        color: black,
      });
      page.drawText("Hayleys Advantis Limited / Free Zone Operations", {
        x: marginX + 10,
        y: currentY - 42,
        size: 8,
        font: fontRegular,
        color: grayText,
      });
      page.drawText(`Date of Issue: ${statementDate}`, {
        x: marginX + 10,
        y: currentY - 55,
        size: 8,
        font: fontOblique,
        color: black,
      });

      // Right Box: Outstanding Due Summary
      page.drawRectangle({
        x: marginX + boxW + 16,
        y: currentY - boxH,
        width: boxW,
        height: boxH,
        borderColor: alertRed,
        borderWidth: 1.5,
        color: rgb(1, 0.97, 0.97),
      });

      page.drawText("TOTAL OUTSTANDING DUE:", {
        x: marginX + boxW + 26,
        y: currentY - 16,
        size: 8,
        font: fontBold,
        color: alertRed,
      });
      page.drawText(formatRs(totalDue), {
        x: marginX + boxW + 26,
        y: currentY - 36,
        size: 14,
        font: fontBold,
        color: alertRed,
      });
      page.drawText(
        `Total Items: ${items.length} | Overdue: ${items.filter((i) => i.days_overdue > 30).length} items > 30 days`,
        {
          x: marginX + boxW + 26,
          y: currentY - 52,
          size: 7.5,
          font: fontRegular,
          color: black,
        }
      );

      currentY -= boxH + 18;
    } else {
      // Continuation Header
      page.drawText("CHITHILA TRANSPORT SERVICE - STATEMENT OF ACCOUNT (Continued)", {
        x: marginX,
        y: currentY,
        size: 9,
        font: fontBold,
        color: primaryNavy,
      });
      page.drawText(`Page ${pageIdx + 1} of ${pageCount}`, {
        x: pageW - marginX - 60,
        y: currentY,
        size: 8,
        font: fontRegular,
        color: grayText,
      });
      currentY -= 12;
      page.drawLine({
        start: { x: marginX, y: currentY },
        end: { x: pageW - marginX, y: currentY },
        thickness: 0.5,
        color: borderGray,
      });
      currentY -= 15;
    }

    // Table Header
    const colX = [
      marginX,             // 0: # (20)
      marginX + 20,        // 1: Date (52)
      marginX + 72,        // 2: Ref No (55)
      marginX + 127,       // 3: PO No / Inv (80)
      marginX + 207,       // 4: Vehicle (58)
      marginX + 265,       // 5: Route (90)
      marginX + 355,       // 6: Billed (52)
      marginX + 407,       // 7: Paid (48)
      marginX + 455,       // 8: Balance (60)
    ];

    const tableH = 18;
    page.drawRectangle({
      x: marginX,
      y: currentY - tableH,
      width: contentW,
      height: tableH,
      color: primaryNavy,
    });

    const drawTh = (txt: string, x: number) => {
      page.drawText(txt, {
        x,
        y: currentY - 13,
        size: 7.5,
        font: fontBold,
        color: rgb(1, 1, 1),
      });
    };

    drawTh("#", colX[0] + 3);
    drawTh("Date", colX[1] + 2);
    drawTh("Ref No", colX[2] + 2);
    drawTh("PO / Invoice", colX[3] + 2);
    drawTh("Vehicle", colX[4] + 2);
    drawTh("Route / Dest", colX[5] + 2);
    drawTh("Billed (LKR)", colX[6] + 2);
    drawTh("Paid (LKR)", colX[7] + 2);
    drawTh("Balance (LKR)", colX[8] + 2);

    currentY -= tableH;

    // Table Rows for this page
    const pageItems = items.slice(pageIdx * itemsPerPage, (pageIdx + 1) * itemsPerPage);
    const rowHeight = 19;

    pageItems.forEach((item, rIdx) => {
      const globalIdx = pageIdx * itemsPerPage + rIdx + 1;
      const isEven = rIdx % 2 === 0;

      if (isEven) {
        page.drawRectangle({
          x: marginX,
          y: currentY - rowHeight,
          width: contentW,
          height: rowHeight,
          color: rowShade,
        });
      }

      // Border bottom
      page.drawLine({
        start: { x: marginX, y: currentY - rowHeight },
        end: { x: pageW - marginX, y: currentY - rowHeight },
        thickness: 0.5,
        color: borderGray,
      });

      const isOld = item.days_overdue >= 30;
      const rowTextColor = isOld ? alertRed : black;

      const drawCell = (txt: string, x: number, bold = false, customColor = rowTextColor) => {
        page.drawText(safeText(txt), {
          x,
          y: currentY - 13,
          size: 7,
          font: bold ? fontBold : fontRegular,
          color: customColor,
        });
      };

      drawCell(String(globalIdx), colX[0] + 3, false, grayText);
      drawCell(item.date || "-", colX[1] + 2);
      drawCell(item.ref_no || "-", colX[2] + 2, true, primaryNavy);
      drawCell(
        item.po_number || item.invoice_number ? `${item.po_number || ""}${item.invoice_number ? ` / ${item.invoice_number}` : ""}` : "-",
        colX[3] + 2,
        Boolean(item.po_number)
      );
      drawCell(item.vehicle_no || "-", colX[4] + 2);
      drawCell(item.destination?.slice(0, 16) || "-", colX[5] + 2);
      drawCell(
        item.billed_amount > 0 ? item.billed_amount.toLocaleString("en-US") : "-",
        colX[6] + 2
      );
      drawCell(
        item.received_amount > 0 ? item.received_amount.toLocaleString("en-US") : "0",
        colX[7] + 2,
        false,
        item.received_amount > 0 ? rgb(0.1, 0.5, 0.2) : grayText
      );
      drawCell(
        item.balance_due > 0 ? item.balance_due.toLocaleString("en-US") : "0",
        colX[8] + 2,
        true,
        alertRed
      );

      currentY -= rowHeight;
    });

    // If last page, draw Total & Payment Settlement instructions
    if (pageIdx === pageCount - 1) {
      currentY -= 12;

      // Summary Bar
      const summaryH = 26;
      page.drawRectangle({
        x: marginX,
        y: currentY - summaryH,
        width: contentW,
        height: summaryH,
        color: rgb(0.92, 0.94, 0.98),
        borderColor: primaryNavy,
        borderWidth: 1,
      });

      page.drawText("TOTAL OUTSTANDING SUMMARY:", {
        x: marginX + 12,
        y: currentY - 17,
        size: 8.5,
        font: fontBold,
        color: primaryNavy,
      });

      const billedStr = `Billed: ${formatRs(totalBilled)}`;
      page.drawText(billedStr, {
        x: marginX + 190,
        y: currentY - 17,
        size: 8,
        font: fontRegular,
        color: black,
      });

      const recStr = `Received: ${formatRs(totalReceived)}`;
      page.drawText(recStr, {
        x: marginX + 310,
        y: currentY - 17,
        size: 8,
        font: fontRegular,
        color: rgb(0.1, 0.5, 0.2),
      });

      const dueStr = `BALANCE DUE: ${formatRs(totalDue)}`;
      page.drawText(dueStr, {
        x: marginX + 415,
        y: currentY - 17,
        size: 9,
        font: fontBold,
        color: alertRed,
      });

      currentY -= summaryH + 18;

      // Bank Details & Payment instructions box
      const bankH = 50;
      page.drawRectangle({
        x: marginX,
        y: currentY - bankH,
        width: contentW,
        height: bankH,
        borderColor: borderGray,
        borderWidth: 0.8,
        color: rgb(0.98, 0.98, 0.99),
      });

      page.drawText("REMITTANCE & PAYMENT INSTRUCTIONS:", {
        x: marginX + 10,
        y: currentY - 14,
        size: 7.5,
        font: fontBold,
        color: primaryNavy,
      });

      const bankName = options.bank_details?.bank_name || "Commercial Bank of Ceylon / Seeduwa Branch";
      const acctName = options.bank_details?.account_name || "Chithila Transport Service";
      const acctNo = options.bank_details?.account_no || "1000123456 (LKR)";

      page.drawText(`Beneficiary Name: ${acctName}   |   Bank: ${bankName}   |   Account No: ${acctNo}`, {
        x: marginX + 10,
        y: currentY - 28,
        size: 7.5,
        font: fontRegular,
        color: black,
      });

      page.drawText(
        "Please email payment confirmation / bank remittance advice to info@chithilatransport.com quoting Ref No or PO No.",
        {
          x: marginX + 10,
          y: currentY - 42,
          size: 7,
          font: fontOblique,
          color: grayText,
        }
      );

      // Signature lines
      currentY -= bankH + 30;
      page.drawLine({
        start: { x: marginX + 15, y: currentY },
        end: { x: marginX + 140, y: currentY },
        thickness: 0.8,
        color: borderGray,
      });
      page.drawText("Prepared By (Accounts)", {
        x: marginX + 25,
        y: currentY - 12,
        size: 7.5,
        font: fontRegular,
        color: grayText,
      });

      page.drawLine({
        start: { x: pageW - marginX - 140, y: currentY },
        end: { x: pageW - marginX - 15, y: currentY },
        thickness: 0.8,
        color: borderGray,
      });
      page.drawText("Authorized Signature", {
        x: pageW - marginX - 125,
        y: currentY - 12,
        size: 7.5,
        font: fontRegular,
        color: grayText,
      });
    }

    // Page footer
    page.drawText(
      `Generated by Chithila Transport Portal on ${new Date().toLocaleString()} - Confidential & Proprietary`,
      {
        x: marginX,
        y: 18,
        size: 6.5,
        font: fontRegular,
        color: grayText,
      }
    );
    page.drawText(`Page ${pageIdx + 1} of ${pageCount}`, {
      x: pageW - marginX - 45,
      y: 18,
      size: 6.5,
      font: fontRegular,
      color: grayText,
    });
  }

  const pdfBytes = await pdfDoc.save();
  const buffer = Buffer.from(pdfBytes);
  const cleanDate = statementDate.replace(/[^0-9]/g, "");
  const fileName = `Statement_of_Account_${cleanDate}.pdf`;

  return { buffer, totalDue, fileName };
}
