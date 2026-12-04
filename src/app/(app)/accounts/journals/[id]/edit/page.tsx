import { and, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { JournalForm } from "@/components/ledger-ui";
import { db, schema } from "@/db";
import { requireFinance } from "@/lib/auth/session";
import { dubaiToday } from "@/lib/dates";
import { getJournal, partyOptions, postableAccounts } from "@/lib/ledger/data";
import { currentOrgId } from "@/lib/org";
import { param } from "@/lib/sales-base";

export async function generateMetadata({ params }: PageProps<"/accounts/journals/[id]/edit">) {
  await requireFinance();
  const j = await getJournal(await currentOrgId(), Number((await params).id)).catch(() => null);
  return { title: `Edit ${j?.number ?? "journal"} · Zeronix Accounts` };
}

/** An admin corrects a journal typed by hand (updateJournal): the old one is reversed, the corrected one gets a new number. */
export default async function EditJournalPage({ params, searchParams }: PageProps<"/accounts/journals/[id]/edit">) {
  const access = await requireFinance();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const requestId = Number(param((await searchParams).request)) || 0;
  if (access.user.role !== "admin") redirect(`/accounts/journals/${id}`);
  const orgId = await currentOrgId();
  const j = await getJournal(orgId, id);
  if (!j) notFound();
  if (j.sourceType !== "manual" || j.reversedBy || j.reversalOf) redirect(`/accounts/journals/${id}`);
  const c = schema.changeRequests;
  const [accounts, parties, [request]] = await Promise.all([
    postableAccounts(orgId),
    partyOptions(orgId),
    requestId
      ? db.select({ id: c.id, note: c.note, byName: schema.users.name }).from(c).leftJoin(schema.users, eq(schema.users.id, c.requestedBy)).where(and(eq(c.id, requestId), eq(c.docType, "journal"), eq(c.docId, id), eq(c.status, "pending")))
      : Promise.resolve([]),
  ]);
  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-3">
        <BackButton fallback={`/accounts/journals/${id}`} />
        <h1 className="text-sm font-semibold">Edit {j.number}</h1>
        <span className="text-xs text-muted-foreground">Saving reverses {j.number} on its own date and posts the corrected journal under a new number.</span>
      </div>
      <JournalForm
        accounts={accounts}
        parties={parties}
        today={dubaiToday()}
        edit={{ id: j.id, number: j.number, date: j.date, memo: j.memo, rows: j.lines.map((l) => ({ accountId: l.accountId, partyId: l.partyId, description: l.description, debit: l.debit, credit: l.credit })), request: request ?? null }}
      />
    </div>
  );
}
