import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Figure, Figures } from "@/components/app/figures";
import { Block, Columns, DENSE, LinkTabs, Page, PageHead } from "@/components/app/page";
import { StatusPill } from "@/components/app/status-pill";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BooksHealth } from "@/components/books-health";
import { billingState } from "@/lib/billing";
import { currencyFormat } from "@/lib/currency";
import { dubaiToday } from "@/lib/dates";
import { FEATURES, featureDef } from "@/modules";
import { isRoleKey, roleLabel } from "@/modules/roles";
import { SETTINGS } from "@/modules/settings";
import { companySettings, getAccess } from "@/platform/access";
import { listPackages } from "@/platform/packages";
import { requirePlatform } from "@/platform/session";
import { getTenant, listTenants } from "@/platform/tenants";
import { AccessEditor } from "./access-editor";
import { BillingBox, CloseBox, InviteBox, StatusBox, SupportBox } from "./company-boxes";
import { LocksEditor, type LockRow } from "./locks-editor";

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "access", label: "Apps and features" },
  { key: "settings", label: "Settings" },
  { key: "billing", label: "Billing" },
  { key: "people", label: "People" },
  { key: "history", label: "History" },
] as const;

/** Pages whose settings belong to the company's books and papers: changed only in a support visit, never fixed here. */
const OWN = new Set(["company", "tax", "accounting"]);

const when = (d: Date | string | null) => (d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" }) : "Never");
const size = (b: number) => (b < 1024 * 1024 ? `${Math.round(b / 1024)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

export async function generateMetadata({ params }: PageProps<"/platform/tenants/[id]">): Promise<Metadata> {
  const t = await getTenant(Number((await params).id));
  return { title: t?.org.name ?? "Company" };
}

/** One company as the platform sees it: what it has, what is fixed, its billing, people and history. */
export default async function CompanyPage({ params, searchParams }: PageProps<"/platform/tenants/[id]">) {
  await requirePlatform();
  const id = Number((await params).id);
  if (!Number.isInteger(id) || id < 1) notFound();
  const asked = (await searchParams).tab;
  const tab = TABS.find((x) => x.key === asked)?.key ?? "overview";
  const [t, [numbers], access, packs] = await Promise.all([getTenant(id), listTenants(id), getAccess(id), listPackages()]);
  if (!t || !numbers) notFound();
  const { org } = t;
  const today = dubaiToday();
  const billing = billingState(org, today);
  const pack = packs.find((p) => p.key === access.package);
  const active = t.people.filter((p) => p.isActive).length;
  const hasOwner = t.people.some((p) => p.isActive && p.role === "owner");

  let body: React.ReactNode = null;
  if (tab === "overview") {
    body = (
      <>
        <Figures>
          <Figure label="Package" hint={pack ? `USD ${pack.price} a month` : "None yet"}>
            {pack?.name ?? "None"}
          </Figure>
          <Figure label="People" hint={access.userLimit ? `of ${access.userLimit}` : "No limit"}>
            {active}
          </Figure>
          <Figure label="Invoices" hint={`${numbers.quotes} quotes`}>
            {numbers.invoices}
          </Figure>
          <Figure label="Files">{size(numbers.storage)}</Figure>
          <Figure label="Last sign-in">{numbers.last_login ? new Date(numbers.last_login).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "Asia/Dubai" }) : "Never"}</Figure>
        </Figures>
        <Columns
          blocks={[
            ...(t.books ? [{ key: "books", size: t.books.checks.length + 1, node: <BooksHealth checks={t.books.checks} currency={currencyFormat(org.baseCurrency)} hint={`checked ${when(t.books.checkedAt)}`} /> }] : []),
            { key: "support", size: 4, node: <SupportBox orgId={id} active={org.status === "active"} /> },
            { key: "status", size: 2, node: <StatusBox orgId={id} status={org.status} /> },
            { key: "close", size: 5, node: <CloseBox orgId={id} name={org.name} paused={org.status !== "active"} deleteAfter={org.deleteAfter} due={!!org.deleteAfter && org.deleteAfter <= today} nobodyJoined={t.people.length === 0} /> },
          ]}
        />
      </>
    );
  } else if (tab === "access" || tab === "settings") {
    const values = await companySettings(id);
    if (tab === "access") {
      const all = await listTenants();
      body = (
        <AccessEditor
          key={access.updatedAt.toISOString()}
          orgId={id}
          company={org.name}
          packs={packs.map((p) => ({ key: p.key, name: p.name, price: p.price, features: p.features, userLimit: p.userLimit, storageMb: p.storageMb, emailsPerDay: p.emailsPerDay, isActive: p.isActive }))}
          now={{ package: access.package, features: access.features, exceptions: access.exceptions, showMore: access.showMore, userLimit: access.userLimit, storageMb: access.storageMb, emailsPerDay: access.emailsPerDay }}
          off={FEATURES.filter((f) => values[`feature.${f.key}`] === "off").map((f) => f.key)}
          today={today}
          others={all.filter((o) => o.id !== id && o.package).map((o) => ({ id: o.id, name: o.name }))}
        />
      );
    } else {
      const rows: LockRow[] = SETTINGS.filter((p) => !OWN.has(p.key)).flatMap((p) =>
        p.cards.flatMap((c) =>
          (c.settings ?? []).map((s) => {
            const f = s.feature ?? c.feature ?? p.feature;
            return { key: s.key, label: s.label, page: p.label, type: s.type, unit: s.unit, ...(s.options ? { options: s.options.map((o) => ({ value: o.value, label: o.label })) } : {}), now: values[s.key] ?? "", ...(f ? { feature: featureDef(f).label } : {}) };
          }),
        ),
      );
      body = <LocksEditor key={access.updatedAt.toISOString()} orgId={id} rows={rows} locks={access.locks} />;
    }
  } else if (tab === "billing") {
    body = <BillingBox orgId={id} plan={org.plan} trialEndsOn={org.trialEndsOn} paidUntil={org.paidUntil} priceMonthly={org.priceMonthly} note={org.billingNote} stateLabel={billing.label} tone={billing.tone} pausedUnpaid={org.status !== "active" && org.pausedReason === "unpaid"} />;
  } else if (tab === "people") {
    body = (
      <>
        <Block flush>
          <Table className={DENSE}>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Email</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Joined</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {t.people.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium text-heading">{p.name}</TableCell>
                  <TableCell>{p.email}</TableCell>
                  <TableCell>{p.ownRole ?? (isRoleKey(p.role) ? roleLabel(p.role) : p.role)}</TableCell>
                  <TableCell>{p.isActive ? <StatusPill tone="success">Active</StatusPill> : <StatusPill tone="neutral">Switched off</StatusPill>}</TableCell>
                  <TableCell className="text-muted-foreground">{when(p.createdAt)}</TableCell>
                </TableRow>
              ))}
              {t.invites.map((i, n) => (
                <TableRow key={`i${n}`} className="text-muted-foreground">
                  <TableCell>Invitation</TableCell>
                  <TableCell>{i.email}</TableCell>
                  <TableCell>{isRoleKey(i.role) ? roleLabel(i.role) : i.role}</TableCell>
                  <TableCell>{i.usedAt ? "Used" : i.expired ? "Expired" : <StatusPill tone="pending">Open</StatusPill>}</TableCell>
                  <TableCell>{i.usedAt ? when(i.usedAt) : `Until ${when(i.expiresAt)}`}</TableCell>
                </TableRow>
              ))}
              {!t.people.length && !t.invites.length && (
                <TableRow>
                  <TableCell colSpan={5} className="text-muted-foreground">
                    Nobody has joined yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Block>
        <InviteBox orgId={id} hasOwner={hasOwner} />
      </>
    );
  } else {
    body = (
      <Block flush>
        <Table className={DENSE}>
          <TableHeader>
            <TableRow>
              <TableHead className="w-40">When</TableHead>
              <TableHead className="w-32">Who</TableHead>
              <TableHead>What</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {t.visits.map((v) => (
              <TableRow key={v.id} className="align-top">
                <TableCell className="text-muted-foreground tabular-nums">{when(v.at)}</TableCell>
                <TableCell>{v.adminName}</TableCell>
                <TableCell className="whitespace-normal">
                  {v.summary}
                  {v.reason && <span className="block text-xs text-muted-foreground">Why: {v.reason}</span>}
                </TableCell>
              </TableRow>
            ))}
            {!t.visits.length && (
              <TableRow>
                <TableCell colSpan={3} className="text-muted-foreground">
                  Nothing yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Block>
    );
  }

  return (
    <Page>
      <PageHead
        back={{ href: "/platform", label: "Companies" }}
        title={
          <>
            {org.name}
            {org.status === "active" ? <StatusPill tone="success">Active</StatusPill> : <StatusPill tone="danger">{org.pausedReason === "unpaid" ? "Paused: not paid" : "Paused"}</StatusPill>}
          </>
        }
        hint={[org.country, org.baseCurrency, `${active}${access.userLimit ? ` of ${access.userLimit}` : ""} people`, billing.label].join(" · ")}
      />
      <LinkTabs label="Company" value={tab} options={TABS.map((x) => ({ key: x.key, label: x.label, href: x.key === "overview" ? `/platform/tenants/${id}` : `/platform/tenants/${id}?tab=${x.key}` }))} />
      {body}
    </Page>
  );
}
