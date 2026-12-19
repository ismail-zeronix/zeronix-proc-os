import "server-only";
import { parseCsv } from "@/lib/parse/csv";
import { readWorkbook, WorkbookTooBig } from "@/lib/parse/excel-read";
import { UserError } from "@/lib/user-error";
import { KINDS, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, type ImportField, type ImportKind } from "./kinds";
import { cellText, findHeader, guessColumns, isFooter, type Cell } from "./read";

export interface ReadFile {
  sheet: string;
  headers: string[];
  rows: { no: number; cells: string[] }[];
}

/** Text of a CSV: UTF-8, what Excel calls "Unicode text", or the old Arabic Windows encoding. */
export function csvText(buf: Buffer): string {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder("utf-16le").decode(buf);
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder("utf-16be").decode(buf);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf);
  } catch {
    return new TextDecoder("windows-1256").decode(buf);
  }
}

/** The sign between the cells: the one the first lines have most of, outside quotes. */
export function csvDelimiter(text: string): "," | ";" | "\t" {
  const head = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 10).join("\n").replace(/"[^"]*"/g, "");
  const n = (d: string) => head.split(d).length;
  return n("\t") > n(",") && n("\t") >= n(";") ? "\t" : n(";") > n(",") ? ";" : ",";
}

async function grids(file: File): Promise<{ name: string; rows: Cell[][] }[]> {
  if (file.size === 0) throw new UserError("That file is empty.");
  if (file.size > MAX_IMPORT_BYTES) throw new UserError("That file is over 10 MB. Save only the list itself as a new file.");
  const buf = Buffer.from(await file.arrayBuffer());
  // an .xlsx is a zip whatever its name says; the old .xls starts with D0 CF
  if (buf[0] === 0xd0 && buf[1] === 0xcf) throw new UserError("This is the old Excel format (.xls). Open it in Excel and save it as .xlsx.");
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    const wb = await readWorkbook(buf).catch((e: unknown) => {
      if (e instanceof WorkbookTooBig) throw new UserError("That workbook is too large. Copy only the list itself into a new file and save it.");
      throw new UserError("That file could not be read. Open it in Excel and save it as .xlsx.");
    });
    return wb.sheets;
  }
  if (buf.subarray(0, 4000).includes(0) && !(buf[0] === 0xff || buf[0] === 0xfe)) throw new UserError("That is not an Excel or CSV file.");
  const text = csvText(buf);
  return [{ name: "", rows: parseCsv(text, csvDelimiter(text)) }];
}

/** A table with the given fields, every row below its headings as it stands; several sheets that could be it: their names. */
export async function readTable(file: File, fields: readonly ImportField[], sheet?: string): Promise<ReadFile | { sheets: string[] }> {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) throw new UserError("A PDF cannot be read. Download the statement from your bank as Excel or CSV.");
  const all = (await grids(file)).map((g) => ({ ...g, at: findHeader(g.rows, fields) })).filter((g) => g.at >= 0 && g.rows.length > g.at + 1);
  if (!all.length) throw new UserError("No list was found in that file. One row must name the columns, such as Date, Description, Debit, Credit and Balance.");
  if (!sheet && all.length > 1) return { sheets: all.map((g) => g.name) };
  const pick = all.find((g) => g.name === sheet) ?? all[0];
  if (pick.rows.length > MAX_IMPORT_ROWS) throw new UserError(`The file has more than ${MAX_IMPORT_ROWS.toLocaleString("en-US")} rows. Download the statement for a shorter time.`);
  const headers = pick.rows[pick.at].map(cellText);
  while (headers.length && !headers.at(-1)) headers.pop();
  return { sheet: pick.name, headers, rows: pick.rows.slice(pick.at + 1).map((r, i) => ({ no: pick.at + i + 2, cells: headers.map((_, c) => cellText(r[c]).slice(0, 1000)) })) };
}

/**
 * The list in a file: its headings and its rows, without the titles above them and the totals below. Several sheets that
 * could be it: their names, and the person says which.
 */
export async function readList(file: File, kind: ImportKind, fields: readonly ImportField[], sheet?: string): Promise<ReadFile | { sheets: string[] }> {
  const all = (await grids(file)).map((g) => ({ ...g, at: findHeader(g.rows, fields) })).filter((g) => g.at >= 0 && g.rows.length > g.at + 1);
  if (!all.length) throw new UserError(`No list was found in that file. Its first row must name the columns, with the ${KINDS[kind].many} below it.`);
  let pick = all.find((g) => g.name === sheet);
  if (!pick) {
    const fits = all.filter((g) => {
      const c = guessColumns(g.rows[g.at].map(cellText), fields);
      return fields.every((f) => !f.required || c[f.key] !== undefined);
    });
    const few = fits.length ? fits : all;
    if (few.length > 1) return { sheets: few.map((g) => g.name) };
    pick = few[0];
  }
  const headers = pick.rows[pick.at].map(cellText);
  while (headers.length && !headers.at(-1)) headers.pop();
  const rows = pick.rows
    .slice(pick.at + 1)
    .map((r, i) => ({ no: pick.at + i + 2, cells: headers.map((_, c) => cellText(r[c]).slice(0, 4000)) }))
    .filter((r) => !isFooter(r.cells, kind === "trial_balance"));
  if (!rows.length) throw new UserError("The file has headings but nothing below them.");
  if (pick.rows.length > MAX_IMPORT_ROWS) throw new UserError(`The file has more than ${MAX_IMPORT_ROWS.toLocaleString("en-US")} rows. Split it and bring in one part after the other.`);
  return { sheet: pick.name, headers, rows };
}
