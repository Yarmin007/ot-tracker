// Reading a list of holidays from a CSV or Excel file: one row per holiday,
// with a date and (optionally) a name, in any column order. Header rows and
// rows without a recognisable date are skipped.

export type ImportedHoliday = { date: string; name: string };

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** "YYYY-MM-DD" if y/m/d is a real calendar date. */
function ymd(y: number, m: number, d: number): string | null {
  if (y < 100) y += 2000;
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}

/**
 * A date from a spreadsheet cell: an Excel date, an Excel day number, or text
 * such as 2027-01-01, 01/01/2027 (day first, as used in the Maldives),
 * 1-1-27, "1 Jan 2027" or "Jan 1, 2027".
 */
export function parseDateCell(value: unknown): string | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : ymd(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate());
  }
  if (typeof value === 'number') {
    // Excel counts days from 30 Dec 1899.
    if (value < 36000 || value > 80000) return null;
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(value) * 86400000);
    return ymd(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
  }
  if (typeof value !== 'string') return null;
  const v = value.trim();
  let m = v.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return ymd(+m[1], +m[2], +m[3]);
  m = v.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/);
  if (m) return ymd(+m[3], +m[2], +m[1]);
  m = v.match(/^(\d{1,2})(?:st|nd|rd|th)?[\s-]+([a-z]{3,})\.?,?[\s-]+(\d{2}|\d{4})$/i);
  if (m && MONTHS.includes(m[2].slice(0, 3).toLowerCase())) return ymd(+m[3], MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1, +m[1]);
  m = v.match(/^([a-z]{3,})\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{2}|\d{4})$/i);
  if (m && MONTHS.includes(m[1].slice(0, 3).toLowerCase())) return ymd(+m[3], MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, +m[2]);
  return null;
}

/** Rows of a CSV file (quoted fields allowed; comma, semicolon or tab separated). */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, '');
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const count = (ch: string) => firstLine.split(ch).length - 1;
  const sep = count('\t') > count(',') && count('\t') > count(';') ? '\t' : count(';') > count(',') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === sep) {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && clean[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * Holidays found in the rows: the first cell with a date gives the date, the
 * first other text cell the name. The same date twice keeps the first name.
 */
export function rowsToHolidays(rows: unknown[][]): { holidays: ImportedHoliday[]; skipped: number } {
  const byDate = new Map<string, string>();
  let skipped = 0;
  rows.forEach((cells, index) => {
    const filled = cells.filter((c) => c !== null && c !== undefined && String(c).trim() !== '');
    if (!filled.length) return;
    const dateCell = filled.find((c) => parseDateCell(c));
    if (!dateCell) {
      // The first row is usually the column titles: not counted as skipped.
      if (index > 0) skipped++;
      return;
    }
    const date = parseDateCell(dateCell)!;
    const name = filled.find((c) => c !== dateCell && typeof c === 'string' && !parseDateCell(c));
    if (!byDate.has(date)) byDate.set(date, String(name ?? '').trim().slice(0, 80));
  });
  const holidays = [...byDate.entries()].map(([date, name]) => ({ date, name })).sort((a, b) => a.date.localeCompare(b.date));
  return { holidays, skipped };
}
