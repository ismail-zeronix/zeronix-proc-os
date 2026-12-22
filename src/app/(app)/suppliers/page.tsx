import { Plus } from "lucide-react";
import Link from "next/link";
import { DataTable } from "@/components/data-table";
import { ExportActions } from "@/components/list-actions";
import { ListPager, SortHead } from "@/components/list-controls";
import { LIST_PAGE } from "@/components/list-page";
import { ContactButton } from "@/components/contacts/contact-window";
import { ContactsSwitch } from "@/components/contacts/contacts-switch";
import { can } from "@/lib/auth/session";
import { ListSearch } from "@/components/list-search";
import { ImportLink } from "@/components/import-link";
import { PageToolbar } from "@/components/page-toolbar";
import { requirePage } from "@/lib/access/guard";
import { importKinds } from "@/lib/import-center/load";
import { termsLabel } from "@/lib/invoicing";
import { matching, pageOf, readList, sortRows } from "@/lib/list-params";
import { supplierBalances } from "@/lib/purchases-data";
import { longDay } from "@/lib/quotation";
import { companyMoney, companyWords } from "@/lib/org";
import { ContactSheetView } from "@/components/contacts/contact-sheet";
import { sheetHref } from "@/lib/sheet-href";

export const metadata = { title: "Suppliers" };

const PATH = "/suppliers";

/** Every contact we buy from: what we owe each one, and how late. */
export default async function AccountsSuppliersPage({ searchParams }: PageProps<"/suppliers">) {
  const access = await requirePage("suppliers.see");
  const [{ money }, words] = await Promise.all([companyMoney(), companyWords()]);
  const sp = await searchParams;
  const list = readList(sp, ["name", "bills", "owed", "overdue", "paid"], { sort: "overdue", dir: "desc" });
  const everyone = await supplierBalances();
  const all = matching(everyone, list.q, (s) => [s.name]);
  const sorted = list.sort === "overdue" && list.dir === "desc" ? all : sortRows(all, { name: (s) => s.name, bills: (s) => s.bills, owed: (s) => s.owed, overdue: (s) => s.overdue, paid: (s) => s.lastPaid }, list);
  const rows = pageOf(sorted, list);
  const head = (label: string, col: string, align?: "right") => <SortHead label={label} col={col} path={PATH} sp={sp} list={list} align={align} />;
  return (
    <div className={LIST_PAGE}>
      <PageToolbar title="Suppliers" meta={`${everyone.length} suppliers · we owe ${money(everyone.reduce((s, r) => s + r.owed, 0))}`}>
        <ListSearch placeholder="Search supplier" />
        <ContactsSwitch on="suppliers" />
        {importKinds(access).includes("suppliers") && <ImportLink kind="suppliers" />}
        {can(access, "suppliers.make") && (
          <ContactButton role="supplier" goTo="/suppliers" defaultOpen={sp.new === "1"}>
            <Plus /> New supplier
          </ContactButton>
        )}
      </PageToolbar>
      <DataTable list="suppliers"
        noun="supplier"
        total={all.length}
        acrossPages={false}
        actions={<ExportActions list="suppliers" />}
        pager={<ListPager path={PATH} sp={sp} list={list} total={all.length} />}
        empty="No suppliers yet. Press New supplier, or add one from a new bill."
        columns={[
          { name: "Supplier", label: head("Supplier", "name") },
          { label: "Terms", className: "hidden md:table-cell" },
          { name: "Bills", label: head("Bills", "bills", "right"), className: "hidden text-right sm:table-cell" },
          { name: "We owe", label: head("We owe", "owed", "right"), className: "text-right" },
          { name: "Overdue", label: head("Overdue", "overdue", "right"), className: "text-right" },
          { name: "Last paid", label: head("Last paid", "paid"), className: "hidden lg:table-cell" },
        ]}
        rows={rows.map((s) => ({
          id: s.id,
          href: sheetHref(PATH, sp, "contact", s.id),
          cells: [
            <div key="n" className="max-w-72">
              <Link href={`/suppliers/${s.id}`} title={s.name} className="block truncate font-medium hover:underline">
                {s.name}
              </Link>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {s.trn ? `${words.taxId} ${s.trn}` : "no tax number"}
              </div>
            </div>,
            <span key="t" className="text-xs">
              {s.termsDays === null ? "Usual" : termsLabel(s.termsDays)}
            </span>,
            <span key="b" className="tabular-nums">
              {s.bills || "-"}
            </span>,
            <div key="o" className="font-medium tabular-nums">
              {s.owed ? money(s.owed) : "-"}
              {s.advance > 0 && <div className="text-xs font-normal text-muted-foreground">{money(s.advance)} in advance</div>}
            </div>,
            <span key="v" className={`tabular-nums ${s.overdue ? "font-medium text-danger-fg" : ""}`}>
              {s.overdue ? money(s.overdue) : "-"}
            </span>,
            <span key="p" className="text-xs">
              {s.lastPaid ? longDay(s.lastPaid) : "-"}
            </span>,
          ],
        }))}
      />
      {Number(sp.contact) > 0 && <ContactSheetView access={access} contactId={Number(sp.contact)} side="supplier" closeHref={sheetHref(PATH, sp, "contact")} />}
    </div>
  );
}
