import "server-only";
import { booksState, openCostText } from "@/lib/accounts-dashboard";
import { LEDGER_REPORTS, ledgerIsOn, runLedgerReport } from "@/lib/ledger/reports/data";
import { registerRunner } from "@/lib/ledger/reports/registers";
import { currentOrgId } from "@/lib/org";
import { reportDef, type ReportParams } from "@/lib/report-centre";
import { isReport, type Report } from "@/lib/reports";
import { runReport } from "@/lib/reports-data";

/** "Profit from documents" was for before the ledger. With the ledger on there is one profit, so it opens Profit and loss. */
export const liveReport = async (p: ReportParams): Promise<ReportParams> => (p.key === "pnl" && (await ledgerIsOn()) ? { ...p, key: "pl" } : p);

/** Runs any report of the report centre: from the ledger, from the documents, or one of the earlier document reports. */
export async function runCentreReport(asked: ReportParams): Promise<Report> {
  const p = await liveReport(asked);
  if (LEDGER_REPORTS.has(p.key)) {
    const report = await runLedgerReport(p);
    if (p.key !== "pl" || report.notice) return report;
    const orgId = await currentOrgId();
    const open = (await booksState(orgId)).on ? await openCostText(orgId, p.from, p.to) : null;
    return open ? { ...report, notice: `${open}, so this profit is too high. They are listed in Sold without a cost.` } : report;
  }
  const reg = registerRunner(p.key);
  if (reg) return reg(p);
  if (isReport(p.key)) return runReport(p.key, p.from, p.to, p.label);
  throw new Error(`Unknown report ${p.key}`);
}

/** May this person open this report? Audit-type reports need the Accountant switch. */
export const canOpenReport = (key: string, access: { finance: boolean; accountant: boolean }) => access.finance && (!reportDef(key)?.accountant || access.accountant);
