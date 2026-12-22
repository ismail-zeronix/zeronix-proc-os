import { eq } from "drizzle-orm";
import { CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Block, LinkTabs, Page, PageHead } from "@/components/app/page";
import { Pager, pageParam } from "@/components/pager";
import { Button } from "@/components/ui/button";
import { schema } from "@/db";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { totalsOf } from "@/lib/import-center/check";
import { columnFields, KINDS } from "@/lib/import-center/kinds";
import { checkBatch, getBatch, mayImport } from "@/lib/import-center/load";
import type { ImportKind } from "@/lib/import-center/kinds";
import { companyMoney, withOrg } from "@/lib/org";
import { ColumnChoice, ImportButton, Options, RowsTable, SkipBad, ThrowAway } from "./check-ui";
import { Progress } from "@/components/ui/progress";

export const metadata = { title: "Check the file" };

const SIZE = 50;
const SHOW = ["all", "bad", "note", "skip"] as const;
type Show = (typeof SHOW)[number];

/** One file before it is brought in: which column is what, every row as it will be saved, and what is wrong with it. */
export default async function CheckPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const access = await requirePage("books.edit", "customers.make", "suppliers.make", "items.make");
  const id = Number((await params).id);
  const sp = await searchParams;
  if (!Number.isInteger(id) || id < 1) notFound();
  const found = await withOrg(access.orgId, async (tx) => {
    const [b] = await tx.select({ kind: schema.importBatches.kind, status: schema.importBatches.status }).from(schema.importBatches).where(eq(schema.importBatches.id, id));
    if (!b || !mayImport(access, b.kind as ImportKind)) return null;
    if (b.status !== "open") return "done" as const;
    return checkBatch(tx, access, await getBatch(tx, access, id));
  });
  if (!found) notFound();
  if (found === "done") redirect("/import");

  const { batch, fields, missing, rows, ctx } = found;
  const def = KINDS[batch.kind];
  const { amount } = await companyMoney();
  const count = (s: string) => rows.filter((r) => r.state === s).length;
  const counts = { all: rows.length, bad: count("bad"), note: count("note"), skip: count("skip") };
  const asked = SHOW.find((s) => s === sp.show) ?? "all";
  // the last red row was put right: show the rest again
  const show: Show = asked !== "all" && !counts[asked] ? "all" : asked;
  const list = show === "all" ? rows : rows.filter((r) => r.state === show);
  const page = Math.min(pageParam(sp.page), Math.max(1, Math.ceil(list.length / SIZE)));
  const shown = list.slice((page - 1) * SIZE, page * SIZE);

  // only the columns that say something: in the file, needed, or with something to put right
  const told = new Set(rows.flatMap((r) => [...r.problems, ...r.notes].map((p) => p.field)));
  const columns = fields.filter((f) => f.required || f.type === "account" || batch.columns[f.key] !== undefined || told.has(f.key));
  const ready = rows.filter((r) => r.out && r.does !== "none").length;
  const totals = totalsOf(batch.kind, rows, ctx.book.decimals);
  const dated = fields.some((f) => f.type === "date" && batch.columns[f.key] !== undefined);
  const path = `/import/${id}`;
  const tab = (key: Show, label: string, alert = false) => ({ key, label, href: key === "all" ? path : `${path}?show=${key}`, count: counts[key], alert });

  return (
    <Page>
      <PageHead
        title={`Check ${def.label.charAt(0).toLowerCase()}${def.label.slice(1)}`}
        hint={`${batch.fileName}${batch.sheet ? `, sheet ${batch.sheet}` : ""}`}
        back={{ href: "/import", label: "your files" }}
      >
        <ThrowAway id={id} />
        <ImportButton id={id} kind={batch.kind} many={ready === 1 ? def.one : def.many} ready={ready} bad={counts.bad} missing={missing.length > 0} />
      </PageHead>

      {counts.all > 0 && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Progress value={ready} max={counts.all} label={`${ready} of ${counts.all} rows ready`} tone={counts.bad ? "warn" : "good"} className="max-w-64" />
          <span className="tabular-nums">
            {ready} of {counts.all} rows ready{counts.bad > 0 && ` · ${counts.bad} to fix`}
          </span>
        </div>
      )}
      <ColumnChoice
        key={missing.length ? "open" : "shut"}
        id={id}
        headers={batch.headers}
        columns={batch.columns}
        missing={missing}
        fields={columnFields(fields).map(({ key, label, hint, required }) => ({ key, label, hint, required }))}
      />

      {!missing.length && (
        <>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <LinkTabs value={show} label="Rows" options={[tab("all", "All"), ...(counts.bad ? [tab("bad", "To fix", true)] : []), ...(counts.note ? [tab("note", "Look at")] : []), ...(counts.skip ? [tab("skip", "Skipped")] : [])]} />
            {counts.bad > 0 && <SkipBad id={id} count={counts.bad} />}
            <Options id={id} dates={dated ? (batch.options.dates ?? "dmy") : null} update={batch.kind === "items" && can(access, "items.edit") ? !!batch.options.update : null} />
            <div className="ms-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-sm max-sm:ms-0">
              {totals.map((t) => (
                <span key={t.label} className="text-muted-foreground">
                  {t.label} <strong className="font-semibold text-heading tabular-nums">{amount(t.amount)}</strong>
                </span>
              ))}
            </div>
          </div>
          <Block flush>
            {rows.length ? (
              <RowsTable
                id={id}
                fields={columns.map(({ key, label, type }) => ({ key, label, type }))}
                rows={shown.map(({ id: rowId, no, values, state, does, problems, notes }) => ({ id: rowId, no, values, state, does, problems, notes }))}
                accounts={ctx.accounts.map((a) => ({ id: a.id, name: `${a.code} ${a.name}` }))}
              />
            ) : (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">There are no rows in this file.</p>
            )}
          </Block>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {counts.bad === 0 && ready > 0 ? (
                <span className="inline-flex items-center gap-1 text-success-fg">
                  <CheckCircle2 className="size-3.5" /> Nothing left to fix.{totals.length > 0 && " Compare the totals with your old system, then import."}
                </span>
              ) : (
                "Change a cell by clicking it. Your own file stays as it is."
              )}
            </p>
            <Pager path={path} params={{ show: show === "all" ? undefined : show }} page={page} total={list.length} pageSize={SIZE} showSingle />
          </div>
        </>
      )}
      {missing.length > 0 && (
        <p className="text-sm text-muted-foreground">
          The rows show here once the needed columns are chosen. Is it the wrong file?{" "}
          <Button variant="link" className="h-auto p-0" nativeButton={false} render={<Link href="/import" />}>
            Go back
          </Button>
        </p>
      )}
    </Page>
  );
}
