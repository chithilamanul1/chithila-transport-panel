import * as cheerio from "cheerio";

export interface ParsedPORow {
  po_number: string;
  vendor: string;
  ref_no: string;
  cusdec_no: string;
  cusdec_close_on: string;
  vehicle_no: string;
  container_no: string;
  vehicle_size: string;
  seal_no: string;
}

const COLUMN_ALIASES: Array<[keyof ParsedPORow, string[]]> = [
  ["cusdec_close_on", ["cusdec close on", "cusdec close", "close on", "closed on"]],
  ["vehicle_size", ["vehicle size", "truck size", "size"]],
  ["po_number", ["po number", "po no", "po#"]],
  ["vendor", ["vendor", "transporter", "supplier"]],
  ["ref_no", ["ref no", "ref#", "reference no", "reference"]],
  ["cusdec_no", ["cusdec no", "cusdec#", "cusdec"]],
  ["vehicle_no", ["vehicle no", "lorry no", "truck no", "vehicle"]],
  ["container_no", ["container no", "cntr no", "container"]],
  ["seal_no", ["seal no", "seal#", "seal"]],
];

function cleanCell(text: string): string {
  return text.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function matchHeaderColumn(headerText: string): keyof ParsedPORow | null {
  const normalized = cleanCell(headerText).toLowerCase().replace(/[:.]/g, "");
  // Pass 1: exact match first
  for (const [field, aliases] of COLUMN_ALIASES) {
    if (aliases.some((alias) => normalized === alias)) {
      return field;
    }
  }
  // Pass 2: specific-to-general substring match
  for (const [field, aliases] of COLUMN_ALIASES) {
    if (aliases.some((alias) => normalized.includes(alias))) {
      return field;
    }
  }
  return null;
}

function parsePlainTextPOTable(text: string): ParsedPORow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const results: ParsedPORow[] = [];
  const seen = new Set<string>();
  let columnMap: Partial<Record<number, keyof ParsedPORow>> = {};
  let delimiter: RegExp | null = null;
  let foundHeader = false;

  for (const line of lines) {
    if (!foundHeader) {
      const delim = line.includes("\t") ? /\t+/ : line.includes("|") ? /\s*\|\s*/ : null;
      if (!delim) continue;
      const cells = line.split(delim).map((c) => c.trim()).filter((_, idx, arr) => !(line.startsWith("|") && idx === 0) && !(line.endsWith("|") && idx === arr.length - 1));
      const candidateMap: Partial<Record<number, keyof ParsedPORow>> = {};
      let matchedCount = 0;
      cells.forEach((cell, idx) => {
        const matched = matchHeaderColumn(cell);
        if (matched) {
          candidateMap[idx] = matched;
          matchedCount += 1;
        }
      });
      if (matchedCount >= 3 && Object.values(candidateMap).includes("po_number")) {
        columnMap = candidateMap;
        delimiter = delim;
        foundHeader = true;
      }
      continue;
    }

    if (!delimiter || /^[-|+:\s]+$/.test(line)) continue;
    const cells = line.split(delimiter).map((c) => cleanCell(c)).filter((_, idx, arr) => !(line.startsWith("|") && idx === 0) && !(line.endsWith("|") && idx === arr.length - 1));
    const rowData: ParsedPORow = {
      po_number: "",
      vendor: "CHITHILA TRANSPORT",
      ref_no: "",
      cusdec_no: "",
      cusdec_close_on: "",
      vehicle_no: "",
      container_no: "",
      vehicle_size: "",
      seal_no: "",
    };
    cells.forEach((val, idx) => {
      const key = columnMap[idx];
      if (key && val) rowData[key] = val;
    });
    const poClean = rowData.po_number.replace(/\s+/g, "");
    if (!poClean || !/\d{5,}/.test(poClean) || seen.has(poClean)) continue;
    seen.add(poClean);
    rowData.po_number = poClean;
    results.push(rowData);
  }

  return results;
}

/**
 * Extracts all PO rows from an Advantis / Hayleys HTML email body.
 * Works for initial reports AND quoted reminder replies ("2nd Reminder!!!!").
 */
export function parseAdvantisEmailHtml(html: string): ParsedPORow[] {
  if (!html?.trim()) return [];

  const $ = cheerio.load(html);
  const results: ParsedPORow[] = [];
  const seenPoNumbers = new Set<string>();

  $("table").each((_, tableEl) => {
    const directRows = $(tableEl)
      .children("tr")
      .add($(tableEl).children("thead, tbody, tfoot").children("tr"));
    const rows = directRows.length >= 2 ? directRows : $(tableEl).find("tr");
    if (rows.length < 2) return;

    let columnMap: Partial<Record<number, keyof ParsedPORow>> = {};
    let headerRowIndex = -1;

    // Locate the header row inside this table
    rows.each((rowIdx, rowEl) => {
      if (headerRowIndex !== -1) return;
      const cells = $(rowEl).children("th, td");
      const targetCells = cells.length ? cells : $(rowEl).find("th, td");
      const candidateMap: Partial<Record<number, keyof ParsedPORow>> = {};
      let matchedCount = 0;

      targetCells.each((colIdx, cellEl) => {
        const matched = matchHeaderColumn($(cellEl).text());
        if (matched) {
          candidateMap[colIdx] = matched;
          matchedCount += 1;
        }
      });

      if (matchedCount >= 3 && Object.values(candidateMap).includes("po_number")) {
        columnMap = candidateMap;
        headerRowIndex = rowIdx;
      }
    });

    if (headerRowIndex === -1) return;

    // Extract every data row below the matched header
    rows.each((rowIdx, rowEl) => {
      if (rowIdx <= headerRowIndex) return;
      const directCells = $(rowEl).children("td, th");
      const cells = directCells.length ? directCells : $(rowEl).find("td, th");
      if (cells.length < 3) return;

      const rowData: ParsedPORow = {
        po_number: "",
        vendor: "CHITHILA TRANSPORT",
        ref_no: "",
        cusdec_no: "",
        cusdec_close_on: "",
        vehicle_no: "",
        container_no: "",
        vehicle_size: "",
        seal_no: "",
      };

      cells.each((colIdx, cellEl) => {
        const key = columnMap[colIdx];
        if (!key) return;
        const val = cleanCell($(cellEl).text());
        if (val) rowData[key] = val;
      });

      // Validate PO number looks like an actual PO identifier (digits/alphanumeric, not header)
      const poClean = rowData.po_number.replace(/\s+/g, "");
      if (!poClean || !/\d{5,}/.test(poClean)) return;

      rowData.po_number = poClean;
      if (seenPoNumbers.has(poClean)) return;
      seenPoNumbers.add(poClean);
      results.push(rowData);
    });
  });

  if (results.length === 0) {
    return parsePlainTextPOTable($("pre").text() || $.text());
  }

  return results;
}

export function detectIsReminderEmail(subject: string, htmlOrText: string): boolean {
  const combined = `${subject}\n${htmlOrText.slice(0, 1500)}`.toLowerCase();
  return (
    /reminder/.test(combined) ||
    /^re:/i.test(subject.trim()) ||
    /follow[\s-]*up/.test(combined)
  );
}

export function parseEmailAddresses(raw: string | string[] | undefined): string[] {
  if (!raw) return [];
  const joined = Array.isArray(raw) ? raw.join(",") : raw;
  const matches = joined.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g) || [];
  return Array.from(new Set(matches.map((m) => m.trim().toLowerCase())));
}
