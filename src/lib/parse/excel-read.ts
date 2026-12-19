import "server-only";
import ExcelJS from "exceljs";
import JSZip from "jszip";

export type Cell = string | number | null;
export interface SheetGrid {
  name: string;
  /** rows[0] is Excel row 1; rows[r][0] is column A. */
  rows: Cell[][];
}

const MAX_SHEETS = 40;
/** More than any list that is taken in (lib/import-center/kinds.ts), so a longer file is refused, never cut short. */
const MAX_ROWS = 5200;
const MAX_COLS = 120;

function cellValue(v: ExcelJS.CellValue): Cell {
  if (v == null) return null;
  if (typeof v === "number" || typeof v === "string") return v;
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if ("result" in v) return cellValue(v.result as ExcelJS.CellValue);
  if ("richText" in v) return v.richText.map((r) => r.text).join("");
  if ("text" in v) return String(v.text);
  return null;
}

export interface WorkbookFile {
  sheets: SheetGrid[];
  hiddenSheets: string[];
  /** The workbook's last-saved date, used as the default "received on". */
  modified: Date | null;
}

/**
 * An .xlsx is a zip: a few MB can open to gigabytes, by accident or on purpose, and the reader needs about twelve times
 * that in memory. A list of 5,000 rows and 30 columns opens to 4 MB.
 */
const MAX_TEXT = 15_000_000;
const MAX_OTHER = 30_000_000;
const MAX_PARTS = 2_000;

export class WorkbookTooBig extends Error {}

/** Opens every part only to count it, and stops at the limit: the sizes written in the file itself can lie. */
async function assertFits(buffer: Buffer | ArrayBuffer): Promise<void> {
  const parts = Object.values((await JSZip.loadAsync(buffer)).files).filter((f) => !f.dir);
  if (parts.length > MAX_PARTS) throw new WorkbookTooBig();
  const left = { text: MAX_TEXT, other: MAX_OTHER };
  for (const f of parts) {
    const kind = /\.(xml|rels|vml)$/i.test(f.name) ? "text" : "other";
    await new Promise<void>((done, fail) => {
      const stream = f.nodeStream();
      stream.on("data", (chunk: Buffer) => {
        left[kind] -= chunk.length;
        if (left[kind] >= 0) return;
        // paused and let go: the rest of this part is never opened
        stream.pause();
        fail(new WorkbookTooBig());
      });
      stream.on("end", done);
      stream.on("error", fail);
    });
  }
}

let line: Promise<unknown> = Promise.resolve();

/** Turns an .xlsx into plain grids of strings and numbers. Formulas give their cached result. One file at a time. */
export function readWorkbook(buffer: Buffer | ArrayBuffer): Promise<WorkbookFile> {
  const mine = line.then(() => read(buffer));
  line = mine.catch(() => {});
  return mine;
}

async function read(buffer: Buffer | ArrayBuffer): Promise<WorkbookFile> {
  await assertFits(buffer);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as ArrayBuffer);
  const sheets: SheetGrid[] = [];
  const hiddenSheets: string[] = [];
  for (const ws of wb.worksheets.slice(0, MAX_SHEETS)) {
    if (ws.state !== "visible") {
      hiddenSheets.push(ws.name);
      continue;
    }
    const rows: Cell[][] = [];
    const lastRow = Math.min(ws.rowCount, MAX_ROWS);
    for (let r = 1; r <= lastRow; r++) {
      const row = ws.getRow(r);
      const cells: Cell[] = [];
      const lastCol = Math.min(Math.max(row.cellCount, row.actualCellCount), MAX_COLS);
      for (let c = 1; c <= lastCol; c++) cells.push(cellValue(row.getCell(c).value));
      rows.push(cells);
    }
    sheets.push({ name: ws.name, rows });
  }
  return { sheets, hiddenSheets, modified: wb.modified instanceof Date ? wb.modified : null };
}
