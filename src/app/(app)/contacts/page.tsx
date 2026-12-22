import { Plus } from "lucide-react";
import Link from "next/link";
import { ContactButton } from "@/components/contacts/contact-window";
import { ContactsSwitch } from "@/components/contacts/contacts-switch";
import { DataTable } from "@/components/data-table";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { Segmented } from "@/components/segmented";
import { Badge } from "@/components/ui/badge";
import { AvatarStack } from "@/components/user-avatar";
import { requirePage } from "@/lib/access/guard";
import { can, canAny } from "@/lib/auth/session";
import { viewerOf } from "@/lib/auth/visibility";
import { countryName, termsOf } from "@/lib/contacts/country";
import { listAllContacts, type ContactRow, type ContactSort } from "@/lib/contacts/data";
import { SEE_CONTACT } from "@/lib/contacts/guard";
import { param, readList } from "@/lib/list-params";
import { companyBook, companyMoney } from "@/lib/org";
import { DeleteContactsAction } from "../crm/bulk-actions";

export const metadata = { title: "Contacts" };

const PATH = "/contacts";
const VIEWS = [
  { key: "all", label: "All" },
  { key: "customers", label: "Customers" },
  { key: "suppliers", label: "Suppliers" },
  { key: "both", label: "Both" },
  { key: "prospects", label: "Prospects" },
] as const;

const Roles = ({ c }: { c: ContactRow }) => (
  <span className="flex gap-1">
    {c.isCustomer && <Badge variant="secondary">Customer</Badge>}
    {c.isSupplier && <Badge variant="secondary">Supplier</Badge>}
    {!c.isCustomer && !c.isSupplier && <Badge variant="outline">Prospect</Badge>}
  </span>
);

/** Every customer, supplier and prospect in one list: one name, one record, whatever it is to us. */
export default async function ContactsPage({ searchParams }: PageProps<"/contacts">) {
  const access = await requirePage(...SEE_CONTACT);
  const sp = await searchParams;
  const [{ money }, book] = await Promise.all([companyMoney(), companyBook()]);
  const may = { sales: canAny(access, "customers.see", "leads.see"), suppliers: can(access, "suppliers.see") };
  const owes = may.sales && can(access, "invoices.see");
  const owed = may.suppliers && can(access, "bills.see");
  const sorts = ["name", ...(owes ? ["owes"] : []), ...(owed ? ["owed"] : [])];
  const list = readList(sp, sorts, { sort: "name", dir: "asc" });
  const view = VIEWS.find((x) => x.key === param(sp.view))?.key ?? "all";
  const { rows, counts } = await listAllContacts(viewerOf(access), may, { q: list.q, view, sort: list.sort as ContactSort, dir: list.dir, page: list.page, size: list.size });
  // somebody who only buys has no use for views of the sales side, and the other way round
  const views = may.sales && may.suppliers ? VIEWS : VIEWS.filter((x) => (may.sales ? ["all", "customers", "prospects"] : ["all"]).includes(x.key));
  const isAdmin = access.user.role === "admin" && can(access, "customers.cancel");
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={PATH} sp={sp} list={list} align={align} />;
  const amount = (n: number, late: number) => (
    <span className="tabular-nums">
      {n ? money(n) : "-"}
      {late > 0 && <span className="block text-xs font-medium text-danger-fg">{money(late)} late</span>}
    </span>
  );
  const hrefOf = (c: ContactRow) => `${PATH}/${c.id}`;
  const details = (c: ContactRow) => [c.taxNumber ? `${termsOf(c.country).taxId} ${c.taxNumber}` : "", c.region || (c.country && c.country !== book.country ? countryName(c.country) : ""), c.industry].filter(Boolean).join(" · ") || "No details yet";

  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Contacts" meta={<span className="hidden lg:inline">One record for everyone you sell to or buy from</span>}>
        <Segmented
          items={views.map((x) => ({
            href: `${PATH}?${new URLSearchParams({ ...(x.key === "all" ? {} : { view: x.key }), ...(list.q ? { q: list.q } : {}) })}`.replace(/\?$/, ""),
            label: `${x.label} ${counts[x.key]}`,
            title: `Show ${x.label.toLowerCase()}`,
            active: view === x.key,
          }))}
        />
        <ListSearch placeholder="Name, tax number, phone, email" />
        <ContactsSwitch on="contacts" />
        {canAny(access, "customers.make", "leads.make", "suppliers.make") && (
          <ContactButton goTo={PATH} defaultOpen={param(sp.new) === "1"}>
            <Plus /> New contact
          </ContactButton>
        )}
      </PageToolbar>
      <DataTable list="contacts"
        noun="contact"
        total={counts[view]}
        acrossPages={false}
        selectable={isAdmin}
        actions={isAdmin ? <DeleteContactsAction /> : undefined}
        pager={<ListPager path={PATH} sp={sp} list={list} total={counts[view]} />}
        empty={list.q ? "Nobody matches. Check the spelling, or add them with New contact." : view === "all" ? "No contacts yet. Add the first with New contact." : "Nobody in this view."}
        columns={[
          { name: "Name", label: head("Name", "name") },
          { label: "What they are", className: "hidden sm:table-cell" },
          { label: "Phone and email", className: "hidden md:table-cell" },
          ...(may.sales ? [{ label: "Owners", className: "hidden lg:table-cell" }] : []),
          ...(owes ? [{ name: "They owe", label: head("They owe", "owes", "right"), className: "text-right" }] : []),
          ...(owed ? [{ name: "We owe", label: head("We owe", "owed", "right"), className: "text-right" }] : []),
        ]}
        rows={rows.map((c) => ({
          id: c.id,
          href: hrefOf(c),
          cells: [
            <div key="n" className="max-w-96">
              <Link href={hrefOf(c)} title={c.name} className="block truncate font-medium hover:underline">
                {c.name}
              </Link>
              <div className="truncate text-xs text-muted-foreground">{details(c)}</div>
            </div>,
            <Roles key="r" c={c} />,
            <div key="p" className="max-w-56 text-xs">
              <div className="truncate">{c.phone ? <bdi dir="ltr">{c.phone}</bdi> : "-"}</div>
              {c.email && <div className="truncate text-muted-foreground">{c.email}</div>}
            </div>,
            ...(may.sales ? [<AvatarStack key="o" users={c.owners} size={22} max={3} />] : []),
            ...(owes ? [<span key="t">{c.mine ? amount(c.theyOwe, c.theyOweLate) : "-"}</span>] : []),
            ...(owed ? [<span key="w">{amount(c.weOwe, c.weOweLate)}</span>] : []),
          ],
          card: (
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <Link href={hrefOf(c)} className="block truncate text-sm font-medium">
                  {c.name}
                </Link>
                <div className="truncate text-xs text-muted-foreground">{details(c)}</div>
                <div className="mt-1">
                  <Roles c={c} />
                </div>
              </div>
              <div className="text-right text-xs">
                {owes && c.mine && c.theyOwe > 0 && <div>They owe {amount(c.theyOwe, c.theyOweLate)}</div>}
                {owed && c.weOwe > 0 && <div>We owe {amount(c.weOwe, c.weOweLate)}</div>}
              </div>
            </div>
          ),
        }))}
      />
    </div>
  );
}
