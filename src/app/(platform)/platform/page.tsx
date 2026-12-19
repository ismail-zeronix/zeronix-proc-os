import { Plus } from "lucide-react";
import Link from "next/link";
import { Figure, Figures } from "@/components/app/figures";
import { Block, DENSE, Page, PageHead } from "@/components/app/page";
import { StatusPill } from "@/components/app/status-pill";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { billingState } from "@/lib/billing";
import { dubaiToday } from "@/lib/dates";
import { requirePlatform } from "@/platform/session";
import { listTenants, platformHealth } from "@/platform/tenants";
import { listTrialRequests } from "@/platform/trials";
import { TrialRequests } from "./trial-requests";

export const metadata = { title: "Companies" };

const size = (b: number) => (b < 1024 * 1024 ? `${Math.round(b / 1024)} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);
const day = (d: Date | string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dubai" }) : "Never");

/** Every company on this install, with trial requests waiting on top. */
export default async function Companies() {
  await requirePlatform();
  const [tenants, health, trials] = await Promise.all([listTenants(), platformHealth(), listTrialRequests()]);
  const today = dubaiToday();
  const openTrials = trials.filter((t) => t.status === "new").length;
  return (
    <Page>
      <PageHead title="Companies" hint={`${tenants.length} on this platform`}>
        <Button nativeButton={false} render={<Link href="/platform/new" />}>
          <Plus /> Company
        </Button>
      </PageHead>
      <Figures>
        <Figure label="Companies" hint={health.paused ? `${health.paused} paused` : "All active"}>
          {health.orgs}
        </Figure>
        <Figure label="Trial requests" hint={openTrials ? "Waiting for you" : "None waiting"}>
          {openTrials}
        </Figure>
        <Figure label="Errors, last 24 hours" hint={<Link href="/platform/errors" className="hover:underline">See them</Link>}>
          {health.errors}
        </Figure>
        <Figure label="Downloads waiting" hint={health.exports_failed ? `${health.exports_failed} failed today` : "None failed today"}>
          {health.exports_waiting}
        </Figure>
      </Figures>
      {trials.length > 0 && (
        <Block title="Trial requests" hint={openTrials ? `${openTrials} new` : undefined} flush>
          <TrialRequests
            rows={trials.slice(0, openTrials ? Math.max(openTrials, 5) : 5).map((t) => ({
              id: t.id,
              company: t.company,
              contactName: t.contactName,
              email: t.email,
              phone: t.phone,
              teamSize: t.teamSize,
              message: t.message,
              status: t.status,
              orgId: t.orgId,
              createdAt: t.createdAt.toISOString(),
            }))}
          />
        </Block>
      )}
      <Block flush>
        <Table className={DENSE}>
          <TableHeader>
            <TableRow>
              <TableHead>Company</TableHead>
              <TableHead>Package</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Billing</TableHead>
              <TableHead className="text-end">People</TableHead>
              <TableHead>Last sign-in</TableHead>
              <TableHead>Books</TableHead>
              <TableHead className="text-end">Invoices</TableHead>
              <TableHead className="text-end">Files</TableHead>
              <TableHead>Since</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tenants.map((t) => {
              const b = billingState({ plan: t.plan, trialEndsOn: t.trial_ends_on, paidUntil: t.paid_until }, today);
              return (
                <TableRow key={t.id}>
                  <TableCell>
                    <Link href={`/platform/tenants/${t.id}`} className="font-medium text-heading hover:underline">
                      {t.name}
                    </Link>
                  </TableCell>
                  <TableCell>{t.package || <span className="text-muted-foreground">None</span>}</TableCell>
                  <TableCell>{t.status === "active" ? <StatusPill tone="success">Active</StatusPill> : <StatusPill tone="danger">{t.paused_reason === "unpaid" ? "Paused: unpaid" : "Paused"}</StatusPill>}</TableCell>
                  <TableCell className={`text-xs ${b.tone === "bad" ? "text-danger-fg" : b.tone === "warn" ? "text-warning-fg" : "text-muted-foreground"}`}>{b.label}</TableCell>
                  <TableCell className="text-end tabular-nums">
                    {t.users}
                    {t.user_limit ? <span className="text-muted-foreground"> / {t.user_limit}</span> : ""}
                  </TableCell>
                  <TableCell>{day(t.last_login)}</TableCell>
                  <TableCell title={t.books_since ? `Since ${day(t.books_since)}` : undefined}>
                    {t.books_off === null ? <span className="text-muted-foreground">Not checked</span> : t.books_off ? <StatusPill tone="danger">{t.books_off} off</StatusPill> : <span className="text-muted-foreground">Agree</span>}
                  </TableCell>
                  <TableCell className="text-end tabular-nums">{t.invoices}</TableCell>
                  <TableCell className="text-end tabular-nums">{size(t.storage)}</TableCell>
                  <TableCell className="text-muted-foreground">{day(t.created_at)}</TableCell>
                </TableRow>
              );
            })}
            {!tenants.length && (
              <TableRow>
                <TableCell colSpan={10} className="text-muted-foreground">
                  No company yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Block>
    </Page>
  );
}
