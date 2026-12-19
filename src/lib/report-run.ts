import "server-only";
import { can, type Access } from "@/lib/auth/session";
import { LEDGER_REPORTS, runLedgerReport } from "@/lib/ledger/reports/data";
import { registerRunner } from "@/lib/ledger/reports/registers";
import { companyVat } from "@/lib/org";
import { reportDef, type ReportParams } from "@/lib/report-centre";
import { isReport, withoutVat, type Report } from "@/lib/reports";
import { runReport } from "@/lib/reports-data";

/** Runs any report of the report centre: from the ledger, from the documents, or one of the earlier document reports. */
export async function runCentreReport(p: ReportParams): Promise<Report> {
  const r = await run(p);
  return (await companyVat()) ? r : withoutVat(r);
}

async function run(p: ReportParams): Promise<Report> {
  if (LEDGER_REPORTS.has(p.key)) return runLedgerReport(p);
  const reg = registerRunner(p.key);
  if (reg) return reg(p);
  if (isReport(p.key)) return runReport(p.key, p.from, p.to, p.label);
  throw new Error(`Unknown report ${p.key}`);
}

/** May this person open this report? Some need a further right, or a feature the company has. */
export function canOpenReport(key: string, access: Access): boolean {
  const r = reportDef(key);
  return can(access, "reports.see") && (!r?.right || can(access, r.right)) && (!r?.feature || access.features.has(r.feature));
}
