import "server-only";
import { asc, count, desc, eq, sql, sum } from "drizzle-orm";
import { Lock } from "lucide-react";
import Link from "next/link";
import { DocTemplateEditor } from "@/components/doc-template-ui";
import { Block } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { db, schema } from "@/db";
import { companyFeatures, orgPlan } from "@/lib/access/plan";
import type { Access } from "@/lib/auth/session";
import { billingState, supportEmail } from "@/lib/billing";
import { getBrand, getDocBrand } from "@/lib/brand";
import { dubaiToday } from "@/lib/dates";
import { listSeries } from "@/lib/doc-numbers";
import { parseDocStyles } from "@/lib/doc-style";
import { stockStartInfo } from "@/lib/inventory/data";
import { openInvites } from "@/lib/invites";
import { listTaxCodes } from "@/lib/ledger/data";
import { ledgerInUse, ledgerStart } from "@/lib/ledger/documents";
import { openingEntry } from "@/lib/ledger/opening-data";
import { MAPPABLE_KEYS } from "@/lib/ledger/settings-rules";
import { ensureLedger } from "@/lib/ledger/setup";
import { ruleConfigs, RULES } from "@/lib/notifications/rules";
import { orgProfile, withOrg } from "@/lib/org";
import { platformMailReady } from "@/lib/platform-mail";
import { PRODUCT } from "@/lib/product";
import { longDay } from "@/lib/quotation";
import { quoteBrand } from "@/lib/quote-view";
import { getSetting } from "@/lib/settings";
import { regimeFor } from "@/lib/tax/regime";
import { roleLabel } from "@/modules/roles";
import type { PartKey, SettingsCard } from "@/modules/settings";
import { UndoStartButton } from "@/app/(app)/stock/stock-ui";
import { AlertsPart } from "./alerts-part";
import { BanksPart, LockDatePart, PostingPart } from "./books-parts";
import { DataPart } from "./data-part";
import { FeaturesPart } from "./features-part";
import { HistoryPart } from "./history-part";
import { ImagesPart } from "./images-part";
import { NumbersPart } from "./numbers-part";
import { PeoplePart, type OwnRole } from "./people-part";
import { ProjectTypesPart } from "./project-types-part";
import { RolesPart } from "./roles-part";
import { SignaturePart } from "./signature-part";
import { companyMoney } from "@/lib/org";

/**
 * The cards of Settings that are more than rows. Each reads what it needs on the server and draws its own block; which
 * page they stand on is said in src/modules/settings.ts.
 */
interface Ctx {
  access: Access;
  /** This person may change it. */
  edit: boolean;
  card: SettingsCard;
  query: Record<string, string | string[] | undefined>;
}

const time = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });

function Fixed({ rows, why }: { rows: [string, string][]; why?: string }) {
  return (
    <div className="divide-y text-sm">
      {rows.map(([label, value]) => (
        <p key={label} className="flex justify-between gap-4 px-3 py-2">
          <span className="font-medium text-heading">{label}</span>
          <span>{value}</span>
        </p>
      ))}
      {why && (
        <p className="flex items-center gap-1 px-3 py-1.5 text-xs text-muted-foreground">
          <Lock className="size-3 shrink-0" /> {why}
        </p>
      )}
    </div>
  );
}

async function Country({ access, card }: Ctx) {
  const org = await orgProfile(access.orgId);
  const name = (type: "region" | "currency", code: string) => new Intl.DisplayNames(["en"], { type }).of(code) ?? code;
  return (
    <Block title={card.title} flush>
      <Fixed
        rows={[
          ["Country", name("region", org.country)],
          ["Currency", `${name("currency", org.baseCurrency)} (${org.baseCurrency})`],
          ["Time zone", org.timezone.replace("_", " ")],
        ]}
        why={`Set by ${PRODUCT.name}. All your books are in this currency, so it cannot change once you have issued a document.`}
      />
    </Block>
  );
}

async function Images({ edit }: Ctx) {
  const [brand, doc] = await Promise.all([getBrand(), getDocBrand()]);
  return <ImagesPart edit={edit} src={{ logo: brand.hasLogo ? `/api/brand/logo?v=${brand.version}` : null, logoDark: doc.logoDarkSrc, signature: doc.signatureSrc, stamp: doc.stampSrc }} />;
}

async function Features({ access, edit }: Ctx) {
  const [states, plan] = await Promise.all([companyFeatures(access.orgId), orgPlan(access.orgId)]);
  return <FeaturesPart states={states} showMore={plan.showMore} support={supportEmail()} edit={edit} />;
}

const ownRoles = (): Promise<OwnRole[]> => db.select({ id: schema.roles.id, name: schema.roles.name, base: schema.roles.base, changes: schema.roles.changes }).from(schema.roles).orderBy(asc(schema.roles.name));

async function People({ access, edit }: Ctx) {
  const U = schema.users;
  const [people, roles, invites, plan] = await Promise.all([
    db
      .select({ id: U.id, name: U.name, email: U.email, jobTitle: U.jobTitle, role: U.role, roleId: U.roleId, dataScope: U.dataScope, monthlyTarget: U.monthlyTarget, isActive: U.isActive })
      .from(U)
      .orderBy(desc(U.isActive), sql`array_position(ARRAY['owner','admin','accountant','sales','store'], ${U.role})`, asc(U.name)),
    ownRoles(),
    openInvites(),
    orgPlan(access.orgId),
  ]);
  return (
    <PeoplePart
      people={people}
      roles={roles}
      invites={invites.map((i) => ({ id: i.id, email: i.email, name: i.name, role: i.ownRole ?? roleLabel(i.role), until: time(i.expiresAt) }))}
      limit={plan.userLimit}
      meId={access.user.id}
      edit={edit}
      mail={platformMailReady()}
    />
  );
}

async function Roles({ access }: Ctx) {
  const U = schema.users;
  const [own, people] = await Promise.all([ownRoles(), db.select({ role: U.role, roleId: U.roleId }).from(U).where(eq(U.isActive, true))]);
  const counts: Record<string, number> = {};
  for (const p of people) counts[p.roleId ? `own:${p.roleId}` : p.role] = (counts[p.roleId ? `own:${p.roleId}` : p.role] ?? 0) + 1;
  return <RolesPart own={own} counts={counts} features={[...access.features]} owner={access.role.key === "owner"} />;
}

/** What the platform's own people did in this company. The database shows this company's rows only, and nobody here can change them. */
async function Support() {
  const A = schema.platformAuditLog;
  const rows = (await db.select().from(A).orderBy(desc(A.at)).limit(40)).filter((r) => r.action.startsWith("support.") || r.action.startsWith("tenant.")).slice(0, 8);
  return (
    <Block title={`Visits by ${PRODUCT.name}`} hint="When we opened your account to help, and why" flush>
      {rows.length ? (
        <ul className="divide-y text-sm">
          {rows.map((v) => (
            <li key={v.id} className="px-3 py-1.5">
              <span className="text-heading">{v.summary}</span>
              <span className="block text-xs text-muted-foreground">
                {time(v.at)}
                {v.reason && `. Reason: ${v.reason}`}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-3 py-2 text-sm text-muted-foreground">We have not opened your account.</p>
      )}
    </Block>
  );
}

async function Paper({ edit }: Ctx) {
  const [saved, base, b] = await Promise.all([getSetting("doc_style"), quoteBrand(), getBrand()]);
  // the preview redraws at once: it gets our details with the plain brand colour, not today's own colour of the paper
  return <DocTemplateEditor key={saved} initial={parseDocStyles(saved)} brand={{ ...base, color: b.color, style: undefined }} edit={edit} />;
}

async function Numbers({ access, edit }: Ctx) {
  const list = (await listSeries()).filter((s) => !s.feature || access.features.has(s.feature as never));
  return <NumbersPart list={list} edit={edit} />;
}

async function Signature({ access, card, edit }: Ctx) {
  const brand = await getBrand();
  return <SignaturePart title={card.title!} hint={card.hint} brand={brand} logoSrc={`/api/brand/logo?v=${brand.version}`} sample={{ name: access.user.name, email: access.user.email }} edit={edit} />;
}

async function TaxCodes({ access, card }: Ctx) {
  await withOrg(access.orgId, (tx) => ensureLedger(tx, access.orgId));
  const [rows, org] = await Promise.all([listTaxCodes(access.orgId), orgProfile(access.orgId)]);
  const hints = new Map(regimeFor(org.taxRegime).codes.map((c) => [c.code, c.hint]));
  const boxes = (b: string[]) => (b.length ? b.join(" + ") : "–");
  return (
    <Block title={card.title} hint={card.hint} flush>
      <table className="w-full text-sm">
        <thead className="text-xs text-muted-foreground">
          <tr className="border-b">
            <th className="px-3 py-1.5 text-start font-medium">Code</th>
            <th className="px-2 py-1.5 text-end font-medium">Rate</th>
            <th className="px-2 py-1.5 text-start font-medium">Box, sales</th>
            <th className="px-3 py-1.5 text-start font-medium">Box, purchases</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="px-3 py-1.5">
                <span className="font-medium text-heading">{r.code}</span> {r.label}
                <span className="block text-xs text-muted-foreground">{hints.get(r.code)}</span>
              </td>
              <td className="px-2 py-1.5 text-end tabular-nums">{r.ratePct}%</td>
              <td className="px-2 py-1.5 tabular-nums">{boxes(r.saleBoxes)}</td>
              <td className="px-3 py-1.5 tabular-nums">{boxes(r.purchaseBoxes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Block>
  );
}

async function StockStart({ access, card }: Ctx) {
  const [s, { money }] = await Promise.all([stockStartInfo(access.orgId), companyMoney()]);
  const may = access.rights.has("books.edit");
  return (
    <Block title={card.title}>
      {s.stockStart ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p className="min-w-56 flex-1">
            Bills and invoices move stock from {longDay(s.stockStart)}.{" "}
            {s.opening ? (
              <>
                The first count is{" "}
                <Link href={`/adjustments/${s.opening.id}`} className="font-medium text-primary hover:underline">
                  {s.opening.number}
                </Link>
                , worth {money(s.opening.totalValue)}.
              </>
            ) : (
              "It started with empty shelves."
            )}
          </p>
          {may && <UndoStartButton />}
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p className="min-w-56 flex-1 text-muted-foreground">Stock has not started. Count what is on the shelf once; from that day on bills add to it and invoices take from it, at average cost.</p>
          {may ? (
            <Button size="sm" nativeButton={false} render={<Link href="/stock/start" />}>
              Count and start
            </Button>
          ) : (
            <span className="text-muted-foreground">The owner, an admin or the accountant does this.</span>
          )}
        </div>
      )}
    </Block>
  );
}

async function LockDate({ access, card }: Ctx) {
  const A = schema.accountingSettings;
  const [s] = await db.select({ lockDate: A.lockDate }).from(A).where(eq(A.organizationId, access.orgId));
  return <LockDatePart key={s?.lockDate ?? ""} title={card.title!} hint={card.hint} lockDate={s?.lockDate ?? null} />;
}

async function Banks({ access, card }: Ctx) {
  const b = schema.bankAccounts;
  const a = schema.ledgerAccounts;
  const rows = await withOrg(access.orgId, async (tx) => {
    await ensureLedger(tx, access.orgId);
    return tx
      .select({
        id: b.id,
        name: b.name,
        kind: b.kind,
        bankName: b.bankName,
        accountNumber: b.accountNumber,
        iban: b.iban,
        swift: b.swift,
        holderName: b.holderName,
        isDefault: b.isDefault,
        isActive: b.isActive,
        accountCode: a.code,
        balance: sql<number>`coalesce((SELECT sum(l.debit - l.credit) FROM journal_lines l WHERE l.account_id = ${b.accountId}), 0)::float`,
      })
      .from(b)
      .innerJoin(a, eq(a.id, b.accountId))
      .where(eq(b.organizationId, access.orgId))
      .orderBy(desc(b.isActive), asc(a.code));
  });
  return <BanksPart title={card.title!} hint={card.hint} rows={rows} />;
}

async function Posting({ access, card }: Ctx) {
  const { accounts, map } = await withOrg(access.orgId, async (tx) => {
    await ensureLedger(tx, access.orgId);
    const a = schema.ledgerAccounts;
    const list = await tx.select({ id: a.id, code: a.code, name: a.name, type: a.type, isGroup: a.isGroup, isActive: a.isActive, systemKey: a.systemKey }).from(a).where(eq(a.organizationId, access.orgId)).orderBy(asc(a.code));
    const [s] = await tx.select({ m: schema.accountingSettings.accountMap }).from(schema.accountingSettings).where(eq(schema.accountingSettings.organizationId, access.orgId));
    return { accounts: list, map: s?.m ?? {} };
  });
  const rows = MAPPABLE_KEYS.map((k) => ({ ...k, accountId: map[k.key] ?? null, usualId: accounts.find((a) => a.systemKey === k.key)?.id ?? null }));
  return <PostingPart title={card.title!} hint={card.hint} rows={rows} accounts={accounts.filter((a) => a.isActive)} />;
}

async function Opening({ access, card }: Ctx) {
  const { start, opening, used } = await withOrg(access.orgId, async (tx) => {
    await ensureLedger(tx, access.orgId);
    return { start: await ledgerStart(tx, access.orgId), opening: await openingEntry(tx, access.orgId), used: await ledgerInUse(tx, access.orgId) };
  });
  return (
    <Block
      title={card.title}
      flush
      action={
        <span className="flex gap-2">
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/import" />}>
            Bring in your data
          </Button>
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/journals/opening" />}>
            {start && used ? "Look" : "Set up"}
          </Button>
        </span>
      }
    >
      <Fixed
        rows={[
          ["Books start on", start ? longDay(start) : "Not set yet"],
          ["Opening balances", opening ? `${opening.number}, ${longDay(opening.date)}` : "None"],
        ]}
      />
    </Block>
  );
}

async function ProjectTypes({ edit }: Ctx) {
  const T = schema.projectTypes;
  const [types, templates] = await Promise.all([db.select().from(T).orderBy(asc(T.position), asc(T.label)), db.select().from(schema.projectTaskTemplates)]);
  return <ProjectTypesPart types={types} templates={templates} edit={edit} />;
}

async function Alerts({ access, edit }: Ctx) {
  const configs = ruleConfigs(await getSetting("notify_rules"));
  return <AlertsPart rules={RULES.filter((r) => !("feature" in r) || !r.feature || access.features.has(r.feature))} configs={configs} edit={edit} mailReady={platformMailReady()} />;
}

async function Plan({ access }: Ctx) {
  const O = schema.organizations;
  const [plan, [org], [users], [files]] = await Promise.all([
    orgPlan(access.orgId),
    db.select({ plan: O.plan, trialEndsOn: O.trialEndsOn, paidUntil: O.paidUntil, priceMonthly: O.priceMonthly }).from(O).where(eq(O.id, access.orgId)),
    db.select({ n: count() }).from(schema.users).where(eq(schema.users.isActive, true)),
    db.select({ bytes: sum(schema.files.size).mapWith(Number) }).from(schema.files),
  ]);
  const state = billingState(org, dubaiToday());
  const gb = (mb: number) => (mb >= 1024 ? `${Math.round((mb / 1024) * 10) / 10} GB` : `${Math.round(mb)} MB`);
  const usedMb = (files?.bytes ?? 0) / 1024 / 1024;
  const meters = [
    { label: "People", used: users.n, of: plan.userLimit, text: plan.userLimit == null ? `${users.n}` : `${users.n} of ${plan.userLimit}` },
    { label: "Files", used: usedMb, of: plan.storageMb, text: plan.storageMb == null ? gb(usedMb) : `${gb(usedMb)} of ${gb(plan.storageMb)}` },
  ];
  const name = plan.package ? `${plan.package[0].toUpperCase()}${plan.package.slice(1).replace(/_/g, " ")} package` : "Your package";
  return (
    <Block title={name} hint={<span className={state.tone === "bad" ? "text-danger-fg" : state.tone === "warn" ? "text-warning-fg" : ""}>{state.label}</span>}>
      <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {meters.map((m) => (
          <div key={m.label} className="text-sm">
            <p className="flex justify-between">
              <span className="text-muted-foreground">{m.label}</span>
              <span className="font-medium text-heading">{m.text}</span>
            </p>
            {m.of != null && (
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className={`h-full rounded-full ${m.used >= m.of ? "bg-danger" : "bg-primary-solid"}`} style={{ width: `${Math.min(100, (m.used / Math.max(m.of, 1)) * 100)}%` }} />
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">
        To change the package or pay, write to{" "}
        <a href={`mailto:${supportEmail()}`} className="font-medium text-primary hover:underline">
          {supportEmail()}
        </a>
        .
      </p>
    </Block>
  );
}

async function Data({ access, card }: Ctx) {
  const U = schema.users;
  const [people, org] = await Promise.all([db.select({ id: U.id, name: U.name }).from(U).where(eq(U.isActive, true)).orderBy(asc(U.name)), orgProfile(access.orgId)]);
  return <DataPart title={card.title!} people={people.filter((p) => p.id !== access.user.id)} support={supportEmail()} company={org.name} />;
}

const PARTS: Record<PartKey, (c: Ctx) => React.ReactNode | Promise<React.ReactNode>> = {
  country: Country,
  images: Images,
  features: Features,
  people: People,
  roles: Roles,
  support: Support,
  paper: Paper,
  numbers: Numbers,
  signature: Signature,
  taxCodes: TaxCodes,
  stockStart: StockStart,
  lockDate: LockDate,
  banks: Banks,
  posting: Posting,
  opening: Opening,
  projectTypes: ProjectTypes,
  alerts: Alerts,
  plan: Plan,
  data: Data,
  history: ({ query }) => <HistoryPart query={query} />,
};

export function SettingsPart({ part, ...ctx }: Ctx & { part: PartKey }) {
  const Part = PARTS[part];
  return <Part {...ctx} />;
}
