import { Plus } from "lucide-react";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { ContactButton } from "@/components/contacts/contact-window";
import { ContactsSwitch } from "@/components/contacts/contacts-switch";
import { ImportLink } from "@/components/import-link";
import { PageToolbar } from "@/components/page-toolbar";
import { Segmented } from "@/components/segmented";
import { listCustomers, type CustomerRow } from "@/lib/accounts-data";
import { requirePage } from "@/lib/access/guard";
import { can } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { dubaiToday } from "@/lib/dates";
import { importKinds } from "@/lib/import-center/load";
import { pageOf, readList, sortRows, param } from "@/lib/list-params";
import { addDays } from "@/lib/quotation";
import { customerOwnerUsers } from "@/lib/sales-data";
import { CustomersTable, type Flag } from "./customers-table";
import { ContactSheetView } from "@/components/contacts/contact-sheet";
import { sheetHref } from "@/lib/sheet-href";
import { companyMoney } from "@/lib/org";

export const metadata = { title: "Customers" };

const VIEWS: readonly { key: string; label: string; match: (c: CustomerRow, me: number) => boolean; money?: boolean }[] = [
  { key: "all", label: "All", match: () => true },
  { key: "mine", label: "Mine", match: (c: CustomerRow, me: number) => c.owners.some((o) => o.id === me) },
  { key: "owes", label: "Owe us", match: (c: CustomerRow) => c.owed > 0, money: true },
  { key: "overdue", label: "Overdue", match: (c: CustomerRow) => c.overdue > 0, money: true },
  { key: "active", label: "In progress", match: (c: CustomerRow) => c.openDeals + c.openQuotes + c.toDeliver > 0 },
  { key: "no-trn", label: "No tax number", match: (c: CustomerRow) => !c.trn },
];

/**
 * Customers: every contact we sell to (one becomes a customer with its first order, invoice or payment). Who looks after them, what is in
 * progress, what they bought and what they owe. Biggest overdue first. Right-click a row for its actions and owners.
 */
export default async function CustomersPage({ searchParams: asked }: PageProps<"/customers">) {
  const access = await requirePage("customers.see");
  const { money } = await companyMoney();
  const searchParams = await asked;
  const v = param(searchParams.view);
  // what they bought and owe is for people who may see invoices
  const prices = can(access, "invoices.see");
  const views = VIEWS.filter((x) => prices || !x.money);
  const view = views.find((x) => x.key === v) ?? views[0];
  const [everyone, users] = await Promise.all([listCustomers(viewerOf(access)), customerOwnerUsers()]);
  const all = prices ? everyone : everyone.map((c) => ({ ...c, sales: 0, owed: 0, overdue: 0, advance: 0, openQuotesValue: 0, lastPaid: null }));
  const today = dubaiToday();
  const me = access.user.id;

  // the three biggest buyers are "Top"
  const top = new Set(
    [...all]
      .filter((c) => c.sales > 0)
      .sort((a, b) => b.sales - a.sales)
      .slice(0, 3)
      .map((c) => c.id),
  );
  const monthAgo = addDays(today, -30);
  const flagsOf = (c: CustomerRow): Flag[] =>
    [
      top.has(c.id) && "top",
      c.since && c.since >= monthAgo && "new",
      c.invoices > 1 && "repeat",
      !c.trn && "noTrn",
      !c.contact && "noContact",
    ].filter((f): f is Flag => !!f);

  const path = `/customers`;
  const sheet = Number(param(searchParams.contact)) || 0;
  const list = readList(searchParams, ["name", "sales", "owed", "paid"], { sort: "owed", dir: "desc" });
  const filtered = all.filter((c) => view.match(c, me));
  // the default order is the most overdue first, as the data comes
  const sorted = searchParams.sort ? sortRows(filtered, { name: (c) => c.name, sales: (c) => c.sales, owed: (c) => c.owed, paid: (c) => c.lastPaid }, list) : filtered;
  const rows = pageOf(sorted, list).map((c) => ({ ...c, flags: flagsOf(c) }));
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={path} sp={searchParams} list={list} align={align} />;
  const owed = all.reduce((s, c) => s + c.owed, 0);
  const overdue = all.reduce((s, c) => s + c.overdue, 0);

  return (
    <div className={LIST_PAGE}>
      <PageToolbar
        title="Customers"
        meta={
          <>
            {[`${all.length} customer${all.length === 1 ? "" : "s"}`, owed ? `owe ${money(owed)}` : "", overdue ? `${money(overdue)} overdue` : ""].filter(Boolean).join(" · ")}
            <span className="hidden md:inline"> · right-click a row for more</span>
          </>
        }
      >
        <Segmented
          items={views.map((x) => ({
            href: x.key === "all" ? path : `${path}?view=${x.key}`,
            label: `${x.label} ${all.filter((c) => x.match(c, me)).length}`,
            title: `Show ${x.label.toLowerCase()} customers`,
            active: view.key === x.key,
          }))}
        />
        <ContactsSwitch on="customers" />
        {importKinds(access).includes("customers") && <ImportLink kind="customers" />}
        {can(access, "customers.make") && (
          <ContactButton role="customer" goTo="/customers" defaultOpen={param(searchParams.new) === "1"}>
            <Plus /> New customer
          </ContactButton>
        )}
      </PageToolbar>
      <CustomersTable
        rows={rows}
        users={users}
        canEdit={access.seesAll && can(access, "customers.edit")}
        crm={can(access, "leads.see")}
        quotes={can(access, "quotes.make")}
        prices={prices}
        today={today}
        selectable={can(access, "customers.export")}
        heads={{ name: head("Customer", "name"), sales: head("Sales", "sales", "right"), owed: head("Owes", "owed", "right"), paid: head("Last paid", "paid") }}
        pager={<ListPager path={path} sp={searchParams} list={list} total={filtered.length} />}
        sheetHref={sheetHref(path, searchParams, "contact", "__ID__")}
        empty={all.length ? "No customers in this view." : "No customers yet. A contact becomes a customer with its first order or invoice, or add one with New customer."}
      />
      {sheet > 0 && <ContactSheetView access={access} contactId={sheet} side="customer" closeHref={sheetHref(path, searchParams, "contact")} />}
    </div>
  );
}
