/**
 * CSV that opens cleanly in Excel and Google Sheets: UTF-8 with a byte-order mark, CRLF lines,
 * quoted where needed. Cells that start like a formula (= + - @, tab, CR) get a leading apostrophe
 * so a crafted form answer can't run as a formula when the file is opened.
 */
export function csvCell(value: unknown): string {
  if (value == null) return "";
  let text = value instanceof Date ? value.toISOString() : Array.isArray(value) ? value.join("; ") : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return "﻿" + [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** A safe download filename like "job-seekers-2026-11-27.csv". */
export function csvFilename(base: string, now: Date = new Date()): string {
  const slug = base.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "export";
  return `${slug}-${now.toISOString().slice(0, 10)}.csv`;
}
