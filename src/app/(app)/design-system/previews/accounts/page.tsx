import { Download, Mail, MoreHorizontal, Plus, Printer, Search } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PageToolbar } from "@/components/page-toolbar";
import { StatStrip } from "@/components/stat-strip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { aed, INVOICES } from "../../data";
import { DsNav } from "../../ds-nav";

const LINES = [
  { d: "Dell Latitude 5450 laptop, Core i7, 16 GB, 512 GB", q: 3, p: 4850 },
  { d: "HP LaserJet Pro M404dn printer", q: 1, p: 1250 },
  { d: "Microsoft 365 Business Standard, 1 year", q: 3, p: 690 },
];

export default function AccountsPreview() {
  const sub = LINES.reduce((s, l) => s + l.q * l.p, 0);
  return (
    <AppShell app="accounts" activeHref="/accounts/invoices" badges={{ overdue: 3, billsDue: 1 }}>
      <div className="-mx-3 -mt-3 mb-3 md:-mx-4 md:-mt-4">
        <DsNav current="/design-system/previews/accounts" />
      </div>
      <div className="grid gap-4">
        <StatStrip
          items={[
            { label: "Outstanding", value: aed(42745.5), hint: "4 invoices" },
            { label: "Overdue", value: aed(20191.5), hint: "3 invoices" },
            { label: "Collected in November", value: aed(49965), hint: "3 receipts" },
            { label: "VAT due (Q4)", value: aed(6212.4), hint: "file by 28 Jan" },
          ]}
        />

        <PageToolbar title="Invoices" meta="6 this year">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="h-8 w-56 pl-8" placeholder="Search number, customer, PO" />
          </div>
          <Tabs defaultValue="unpaid">
            <TabsList>
              <TabsTrigger value="unpaid">Not paid 4</TabsTrigger>
              <TabsTrigger value="overdue">Overdue 3</TabsTrigger>
              <TabsTrigger value="paid">Paid 2</TabsTrigger>
              <TabsTrigger value="all">All 6</TabsTrigger>
            </TabsList>
          </Tabs>
          <Button size="sm">
            <Plus /> New invoice
          </Button>
        </PageToolbar>

        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Due</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Owed</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="w-8" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {INVOICES.map((v) => (
                <TableRow key={v.number}>
                  <TableCell>
                    <div className="font-mono text-[13px] font-medium text-heading">{v.number}</div>
                    <div className="text-xs text-muted-foreground">{v.date}</div>
                  </TableCell>
                  <TableCell className="font-medium">{v.customer}</TableCell>
                  <TableCell className="text-muted-foreground">{v.due}</TableCell>
                  <TableCell className="text-right">{aed(v.total)}</TableCell>
                  <TableCell className={`text-right ${v.owed ? "font-medium text-heading" : "text-muted-foreground"}`}>{v.owed ? aed(v.owed) : "None"}</TableCell>
                  <TableCell>
                    <Badge variant={v.tone}>{v.status}</Badge>
                  </TableCell>
                  <TableCell>
                    <Button variant="ghost" size="icon-xs" aria-label="More">
                      <MoreHorizontal />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <section className="grid gap-3 rounded-xl border bg-card p-4">
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h2 className="font-mono text-base font-semibold text-heading">INV-00004</h2>
                <Badge variant="success">Paid</Badge>
              </div>
              <p className="text-xs text-muted-foreground">Desert Rose Hospitality · issued 4 Nov 2026 · 30 days · order ZSO-2026-0004</p>
            </div>
            <div className="flex gap-1.5">
              <Button variant="outline" size="sm">
                <Printer /> Print
              </Button>
              <Button variant="outline" size="sm">
                <Download /> PDF
              </Button>
              <Button variant="outline" size="sm">
                <Mail /> Email
              </Button>
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Item</TableHead>
                <TableHead className="text-right">Qty</TableHead>
                <TableHead className="text-right">Price</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {LINES.map((l) => (
                <TableRow key={l.d}>
                  <TableCell>{l.d}</TableCell>
                  <TableCell className="text-right">{l.q}</TableCell>
                  <TableCell className="text-right">{aed(l.p)}</TableCell>
                  <TableCell className="text-right">{aed(l.q * l.p)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={3} className="text-right text-muted-foreground">
                  Subtotal
                </TableCell>
                <TableCell className="text-right">{aed(sub)}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell colSpan={3} className="text-right text-muted-foreground">
                  VAT 5%
                </TableCell>
                <TableCell className="text-right">{aed(sub * 0.05)}</TableCell>
              </TableRow>
              <TableRow>
                <TableCell colSpan={3} className="text-right font-semibold text-heading">
                  Total
                </TableCell>
                <TableCell className="text-right font-semibold text-heading">{aed(sub * 1.05)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </section>
      </div>
    </AppShell>
  );
}
