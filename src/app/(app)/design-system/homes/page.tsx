import {
  Banknote,
  BarChart3,
  CalendarClock,
  ChartGantt,
  ClipboardCheck,
  FolderOpen,
  Landmark,
  MessagesSquare,
  Package,
  PackageMinus,
  PhoneCall,
  Plus,
  ReceiptText,
  Settings2,
  ShoppingBag,
  SquareCheckBig,
  Target,
  Truck,
} from "lucide-react";
import Link from "next/link";
import { Figure, Figures } from "@/components/app/figures";
import { MoneyWhole } from "@/components/app/money";
import { Block, LinkTabs, Page, PageHead } from "@/components/app/page";
import { TrendPanel } from "@/components/charts/trend-panel";
import { AgeingBar } from "@/components/home/ageing-bar";
import { AppStrip, type StripTile } from "@/components/home/app-strip";
import { AmountList, HomeColumns, NeedsList, type NeedLine } from "@/components/home/home-lists";
import { LatestTabs } from "@/components/home/latest-tabs";
import { StageBar } from "@/components/home/stage-bar";
import { TargetFigure } from "@/components/home/target-ring";
import { TeamTable } from "@/components/home/team-table";
import { TodoList, type TodoRow } from "@/components/home/todo-list";
import { ViewSwitch } from "@/components/home/view-switch";
import { WhoIsIn } from "@/components/home/who-is-in";
import { Button } from "@/components/ui/button";
import { companyCurrency } from "@/lib/org";
import { printersOf } from "@/lib/money";

export const metadata = { title: "Home screens" };

type Role = "owner" | "sales" | "accountant" | "store";
const ROLES: { key: Role; label: string }[] = [
  { key: "owner", label: "Owner" },
  { key: "sales", label: "Sales" },
  { key: "accountant", label: "Accountant" },
  { key: "store", label: "Store" },
];

/* ---------- made-up data, nothing here is read from the company ---------- */

const T = {
  sales: { key: "sales", label: "Sales", href: "/invoices", icon: ShoppingBag, tint: "sales" },
  deals: { key: "deals", label: "Deals", href: "/crm", icon: Target, tint: "crm" },
  purchases: { key: "purchases", label: "Purchases", href: "/bills", icon: Truck, tint: "purchases" },
  items: { key: "items", label: "Items", href: "/items", icon: Package, tint: "inventory" },
  accounting: { key: "accounting", label: "Accounting", href: "/journals", icon: Landmark, tint: "accounts" },
  projects: { key: "projects", label: "Projects", href: "/projects", icon: ChartGantt, tint: "projects" },
  tasks: { key: "tasks", label: "Tasks", href: "/tasks", icon: SquareCheckBig, tint: "tasks" },
  files: { key: "files", label: "Files", href: "/files", icon: FolderOpen, tint: "files" },
  chat: { key: "chat", label: "Team chat", href: "/chat", icon: MessagesSquare, tint: "chat" },
  attendance: { key: "attendance", label: "Attendance", href: "/attendance", icon: CalendarClock, tint: "attendance" },
  reports: { key: "reports", label: "Reports", href: "/reports", icon: BarChart3, tint: "reports" },
  settings: { key: "settings", label: "Settings", href: "/settings", icon: Settings2, tint: "admin" },
} satisfies Record<string, StripTile>;

const STRIPS: Record<Role, StripTile[]> = {
  owner: [
    { ...T.sales, count: 3, tone: "alert", hint: "3 late invoices" },
    { ...T.deals, count: 5, tone: "alert", hint: "5 follow-ups due" },
    { ...T.purchases, count: 2, hint: "2 bills due this week" },
    { ...T.items, count: 1, tone: "alert", hint: "1 item running low" },
    { ...T.accounting, text: "VAT", tone: "alert", hint: "A VAT return is waiting" },
    { ...T.projects, count: 1, tone: "alert", hint: "1 project with a late task" },
    { ...T.tasks, count: 4, hint: "4 tasks due" },
    T.files,
    { ...T.chat, count: 2, hint: "2 unread messages" },
    { ...T.attendance, text: "In", tone: "good" },
    T.reports,
    { ...T.settings, text: "2 left", hint: "2 setup steps left" },
  ],
  sales: [
    { ...T.sales, count: 1, tone: "alert", hint: "1 late invoice" },
    { ...T.deals, count: 5, tone: "alert", hint: "5 follow-ups due" },
    T.items,
    T.projects,
    { ...T.tasks, count: 2, hint: "2 tasks due" },
    T.files,
    { ...T.chat, count: 2, hint: "2 unread messages" },
    { ...T.attendance, text: "In", tone: "good" },
  ],
  accountant: [
    { ...T.sales, count: 3, tone: "alert", hint: "3 late invoices" },
    { ...T.purchases, count: 2, hint: "2 bills due this week" },
    T.items,
    { ...T.accounting, text: "VAT", tone: "alert", hint: "A VAT return is waiting" },
    T.projects,
    T.reports,
    T.tasks,
    T.files,
    T.chat,
    { ...T.attendance, text: "Out" },
  ],
  store: [
    { ...T.items, count: 3, tone: "alert", hint: "3 items running low" },
    { ...T.sales, label: "Orders", href: "/orders", count: 5, hint: "5 orders to deliver" },
    { ...T.tasks, count: 1, hint: "1 task due" },
    T.files,
    T.chat,
    { ...T.attendance, text: "In", tone: "good" },
  ],
};

const NEEDS: Record<string, NeedLine> = {
  late: { key: "late", icon: ReceiptText, tone: "text-danger-fg", text: "3 invoices are late", hint: "Al Noor Trading, Gulf Build and 1 more", href: "/invoices?view=overdue" },
  bills: { key: "bills", icon: Banknote, tone: "text-warning-fg", text: "2 bills are due this week", hint: "Emirates Steel, Bright Light", href: "/bills" },
  vat: { key: "vat", icon: ClipboardCheck, tone: "text-warning-fg", text: "A VAT return is waiting", hint: "Oct–Dec 2026, due 28 January", href: "/vat" },
  deliver: { key: "deliver", icon: Truck, tone: "text-info-fg", text: "5 orders are ready to deliver", hint: "Al Noor Trading, Sky Towers and 3 more", href: "/orders" },
  toInvoice: { key: "toInvoice", icon: ReceiptText, tone: "text-info-fg", text: "1 delivered order has no invoice", hint: "Gulf Build", href: "/orders?view=delivered" },
  deals: { key: "deals", icon: PhoneCall, tone: "text-pending-fg", text: "5 deals wait for a follow-up", hint: "20 laptops, cabling floor 3 and 3 more", href: "/crm" },
  low: { key: "low", icon: PackageMinus, tone: "text-warning-fg", text: "3 items are running low", hint: "Cat6 cable box, HP 26A toner, A4 paper", href: "/stock?view=low" },
  tasks: { key: "tasks", icon: SquareCheckBig, tone: "text-info-fg", text: "1 task is due", hint: "Count the warehouse shelf B", href: "/tasks" },
};

const TREND = ["Jan 26", "Feb 26", "Mar 26", "Apr 26", "May 26", "Jun 26", "Jul 26", "Aug 26", "Sep 26", "Oct 26", "Nov 26", "Dec 26"].map((label, i) => ({
  label,
  sales: [9200, 11800, 10400, 13900, 12600, 15800, 14100, 16900, 15200, 19400, 16400, 18420][i],
  costs: [7100, 8800, 8200, 10100, 9900, 11500, 10900, 12400, 11800, 14200, 12600, 14290][i],
}));

const STAGES = [
  { key: "new", label: "New", count: 4, raw: 9000 },
  { key: "contacted", label: "Contacted", count: 3, raw: 12400 },
  { key: "requirement", label: "Qualified", count: 2, raw: 8100 },
  { key: "sourcing", label: "Pricing", count: 1, raw: 3000 },
  { key: "quoted", label: "Quote sent", count: 3, raw: 28700 },
  { key: "negotiation", label: "Negotiation", count: 1, raw: 0 },
];

const TODO: TodoRow[] = [
  { key: "d1", kind: "follow", title: "20 laptops for the new office", sub: "Al Noor Trading · Ahmed Saleh", chip: { label: "Pricing", tone: "pending" }, due: { label: "Late 2 days", late: true }, href: "/crm" },
  { key: "i1", kind: "late", title: "INV-2026-0040 is late", sub: "Gulf Build Contracting · AED 1,200.00 owed", due: { label: "Late 5 days", late: true }, href: "/invoices", action: { label: "Open", href: "/invoices" } },
  { key: "d2", kind: "follow", title: "Cabling for floor 3", sub: "Gulf Build Contracting · Rania", chip: { label: "Contacted", tone: "info" }, due: { label: "Today", late: false }, href: "/crm" },
  { key: "q1", kind: "quote", title: "QT-2026-0031 has no answer", sub: "Al Noor Trading · AED 12,300.00 · sent 8 days ago", chip: { label: "Sent", tone: "info" }, due: { label: "Runs out Sat", late: false }, href: "/quotes" },
  { key: "t1", kind: "task", title: "Send the catalogue to Omar & Co", sub: "Task from Ismail", due: { label: "Today", late: false }, href: "/tasks", taskId: -1 },
  { key: "d3", kind: "follow", title: "CCTV for the warehouse", sub: "Sky Towers · Mr Khalid", chip: { label: "Quote sent", tone: "info" }, due: { label: "Today", late: false }, href: "/crm" },
  { key: "q2", kind: "quote", title: "QT-2026-0029 runs out soon", sub: "Bright Light Trading · AED 4,850.00", chip: { label: "Sent", tone: "info" }, due: { label: "Runs out Fri", late: false }, href: "/quotes" },
  { key: "o1", kind: "order", title: "SO-2026-0012 delivered, no invoice", sub: "Gulf Build Contracting · AED 3,400.00", due: { label: "2 days", late: false }, href: "/orders", action: { label: "Make invoice", href: "/orders" } },
  { key: "d4", kind: "follow", title: "Printers for the school", sub: "Al Ain Academy · Fatima", chip: { label: "New", tone: "neutral" }, due: { label: "Today", late: false }, href: "/crm" },
];

export default async function HomesSample({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const role: Role = ROLES.some((r) => r.key === q.role) ? (q.role as Role) : "owner";
  const mine = role === "owner" && q.view === "mine";
  const currency = await companyCurrency();
  const p = printersOf(currency);
  const W = (n: number) => <MoneyWhole value={n} currency={currency} />;
  const names = { owner: "Ismail", sales: "Sara", accountant: "Aisha", store: "Omar" };

  const head = (
    <PageHead title={`Good morning, ${names[role]}`} hint="Thursday 18 December">
      {role === "owner" && <ViewSwitch value={mine ? "mine" : "company"} links={{ company: "/design-system/homes?role=owner", mine: "/design-system/homes?role=owner&view=mine" }} />}
    </PageHead>
  );

  const pipeline = (scale = 1) => (
    <Block
      title={scale === 1 ? "Pipeline" : "My pipeline"}
      hint={`${STAGES.reduce((t, s) => t + Math.ceil(s.count * scale), 0)} open deals`}
      flush
      action={
        <Link href="/crm" className="text-xs font-medium text-primary hover:underline">
          All deals
        </Link>
      }
    >
      <StageBar stages={STAGES.map((s) => ({ ...s, count: Math.ceil(s.count * scale), raw: s.raw * scale, value: p.short(s.raw * scale), href: `/crm?stage=${s.key}` }))} />
    </Block>
  );

  const owes = (
    <Block title="Who owes most" hint={currency.code} flush>
      <AmountList
        lines={[
          { id: 1, name: "Al Noor Trading LLC", amount: p.amount(8200), flag: "late", href: "/customers" },
          { id: 2, name: "Gulf Build Contracting", amount: p.amount(6450), flag: "late", href: "/customers" },
          { id: 3, name: "Sky Towers Management", amount: p.amount(3900), href: "/customers" },
          { id: 4, name: "Bright Light Trading", amount: p.amount(2310), href: "/customers" },
          { id: 5, name: "Al Ain Academy", amount: p.amount(2040), href: "/customers" },
        ]}
      />
    </Block>
  );

  const trend = (title: string, months = 12, costs = true) => (
    <TrendPanel
      title={title}
      hint={`${currency.code}, before VAT`}
      format="aed"
      points={TREND.slice(-months)}
      series={[{ key: "sales", label: "Sales", color: "var(--series-1)" }, ...(costs ? [{ key: "costs", label: "All costs", color: "var(--series-2)" }] : [])]}
    />
  );

  let body: React.ReactNode;
  if (role === "sales" || mine) {
    body = (
      <>
        <Figures>
          <TargetFigure pct={74} sold={p.whole(18400)} target={p.whole(25000)} left={p.whole(6600)} daysLeft={13} />
          <Figure label="Quotes waiting" hint="1 runs out within 3 days" href="/quotes?status=sent">
            4 <span className="text-sm font-normal text-muted-foreground">· {p.short(12300)}</span>
          </Figure>
          <Figure label="Open deals" hint="2 hot" href="/crm">
            9 <span className="text-sm font-normal text-muted-foreground">· {p.short(41000)}</span>
          </Figure>
          <Figure className="@max-3xl:col-span-2" label="My customers owe" hint={<span className="text-danger-fg">{p.whole(1200)} late</span>} href="/invoices?view=unpaid">
            {W(6800)}
          </Figure>
        </Figures>
        <HomeColumns
          main={
            <TodoList
              rows={TODO}
              empty={
                <span className="flex flex-wrap items-center gap-2">
                  Nothing waiting. Add a lead or a quote.
                </span>
              }
            />
          }
          side={
            <>
              <Block title="Quick make">
                <div className="grid grid-cols-2 gap-2">
                  {[
                    ["Lead", "/crm/new"],
                    ["Quote", "/quotes/new"],
                    ["Invoice", "/invoices/new"],
                    ["Payment in", "/payments-in?new=1"],
                  ].map(([label, href]) => (
                    <Button key={label} variant="outline" size="sm" className="justify-start" nativeButton={false} render={<Link href={href} />}>
                      <Plus /> {label}
                    </Button>
                  ))}
                </div>
              </Block>
              {pipeline(0.5)}
              {trend("My sales by month", 6, false)}
            </>
          }
        />
      </>
    );
  } else if (role === "owner") {
    body = (
      <>
        <Figures>
          <Figure label="Sold this month" hint={<span className="text-success-fg">▲ 12% on last month so far</span>} href="/reports">
            {W(18420)}
          </Figure>
          <Figure label="Profit this month" hint="22% of income" href="/reports">
            {W(4130)}
          </Figure>
          <Figure label="Customers owe you" hint={<span className="text-danger-fg">{p.whole(6100)} late</span>} href="/invoices?view=unpaid">
            {W(22900)}
          </Figure>
          <Figure label="You owe suppliers" hint={`${p.whole(2400)} this week`} href="/bills">
            {W(9310)}
          </Figure>
          <Figure label="In bank and cash" hint="from the books" href="/reports">
            {W(31050)}
          </Figure>
          <Figure label="Open deals" hint="3 hot" href="/crm">
            14 <span className="text-sm font-normal text-muted-foreground">· {p.short(61200)}</span>
          </Figure>
        </Figures>
        <HomeColumns
          sideFirstOnPhone
          main={
            <>
              {trend("Sales and costs by month")}
              <Block title="Team this month" hint="sold before VAT" flush>
                <TeamTable
                  rows={[
                    { id: 1, name: "Sara Khan", sold: p.whole(18400), pct: 74, quotes: 4, late: 1, href: "/invoices" },
                    { id: 2, name: "Omar Haddad", sold: p.whole(9100), pct: 38, quotes: 2, late: 3, href: "/invoices" },
                    { id: 3, name: "Layla Nasser", sold: p.whole(26300), pct: 105, quotes: 6, late: 0, href: "/invoices" },
                    { id: 4, name: "Ismail Thasreef", sold: p.whole(2000), pct: null, quotes: 0, late: 0, href: "/invoices" },
                  ]}
                />
              </Block>
              {pipeline()}
              <LatestTabs
                lists={[
                  {
                    key: "invoices",
                    label: "Invoices",
                    all: "/invoices?view=all",
                    rows: [
                      { id: 1, number: "INV-2026-0042", name: "Al Noor Trading LLC", date: "18 Dec 2026", state: { label: "Sent", tone: "info" }, amount: p.amount(4200), href: "/invoices" },
                      { id: 2, number: "INV-2026-0041", name: "Sky Towers Management", date: "17 Dec 2026", state: { label: "Paid", tone: "success" }, amount: p.amount(1890), href: "/invoices" },
                      { id: 3, number: "INV-2026-0040", name: "Gulf Build Contracting", date: "12 Dec 2026", state: { label: "Late", tone: "danger" }, amount: p.amount(1200), href: "/invoices" },
                      { id: 4, number: "INV-2026-0039", name: "Bright Light Trading", date: "10 Dec 2026", state: { label: "Part paid", tone: "warning" }, amount: p.amount(5600), href: "/invoices" },
                      { id: 5, number: "INV-2026-0038", name: "Al Ain Academy", date: "8 Dec 2026", state: { label: "Paid", tone: "success" }, amount: p.amount(2040), href: "/invoices" },
                    ],
                  },
                  {
                    key: "quotes",
                    label: "Quotes",
                    all: "/quotes",
                    rows: [
                      { id: 1, number: "QT-2026-0031", name: "Al Noor Trading LLC", date: "10 Dec 2026", state: { label: "Sent", tone: "info" }, amount: p.amount(12300), href: "/quotes" },
                      { id: 2, number: "QT-2026-0030", name: "Sky Towers Management", date: "9 Dec 2026", state: { label: "Accepted", tone: "success" }, amount: p.amount(8800), href: "/quotes" },
                    ],
                  },
                  {
                    key: "receipts",
                    label: "Payments in",
                    all: "/payments-in",
                    rows: [{ id: 1, number: "RCPT-2026-0018", name: "Sky Towers Management", date: "17 Dec 2026", state: { label: "Bank", tone: "neutral" }, amount: p.amount(1890), href: "/payments-in" }],
                  },
                ]}
              />
            </>
          }
          side={
            <>
              <Block title="What needs you" flush>
                <NeedsList lines={[NEEDS.late, NEEDS.bills, NEEDS.vat, NEEDS.deliver, NEEDS.deals]} />
              </Block>
              {owes}
              <Block title="Today" hint="attendance" flush>
                <WhoIsIn
                  inside={[
                    { id: 1, name: "Sara Khan" },
                    { id: 2, name: "Layla Nasser" },
                    { id: 3, name: "Omar Haddad" },
                    { id: 4, name: "Aisha Rahman" },
                  ]}
                  away={[{ id: 5, name: "Yusuf Ali" }]}
                  off={[{ id: 6, name: "Mariam Saeed" }]}
                />
              </Block>
            </>
          }
        />
      </>
    );
  } else if (role === "accountant") {
    const age = (xs: number[]) => ["Not due", "1–30 days", "31–60 days", "61–90 days", "Over 90"].map((label, i) => ({ key: String(i), label, raw: xs[i], value: p.short(xs[i]) }));
    body = (
      <>
        <Figures>
          <Figure label="In bank and cash" hint="from the books" href="/reports">
            {W(31050)}
          </Figure>
          <Figure label="Customers owe you" hint={<span className="text-danger-fg">{p.whole(6100)} late</span>} href="/invoices?view=unpaid">
            {W(22900)}
          </Figure>
          <Figure label="You owe suppliers" hint={`${p.whole(2400)} this week`} href="/bills">
            {W(9310)}
          </Figure>
          <Figure label="VAT return" hint={<span className="text-warning-fg">due 28 January</span>} href="/vat">
            Oct–Dec
          </Figure>
          <Figure label="Sold this month" hint={<span className="text-success-fg">▲ 12% on last month so far</span>} href="/reports">
            {W(18420)}
          </Figure>
          <Figure label="Profit this month" hint="22% of income" href="/reports">
            {W(4130)}
          </Figure>
        </Figures>
        <HomeColumns
          sideFirstOnPhone
          main={
            <>
              <div className="grid gap-3 xl:grid-cols-2">
                <Block title="Customers owe, by how late" hint={currency.code} flush>
                  <AgeingBar href="/reports?r=aged-ar" buckets={age([16800, 3900, 1450, 750, 0])} />
                </Block>
                <Block title="You owe suppliers, by how late" hint={currency.code} flush>
                  <AgeingBar href="/reports?r=aged-ap" buckets={age([6910, 2400, 0, 0, 0])} />
                </Block>
              </div>
              {trend("Sales and costs by month")}
              <Block
                title="Bills due soon"
                flush
                action={
                  <Link href="/bills" className="text-xs font-medium text-primary hover:underline">
                    All bills
                  </Link>
                }
              >
                <AmountList
                  lines={[
                    { id: 1, name: "Emirates Steel Trading", hint: "BL-2026-0021 · due Sat 20 Dec", amount: p.amount(1650), href: "/bills", action: { label: "Pay", href: "/bills" } },
                    { id: 2, name: "Bright Light Supplies", hint: "BL-2026-0019 · due Mon 22 Dec", amount: p.amount(750), href: "/bills", action: { label: "Pay", href: "/bills" } },
                    { id: 3, name: "Gulf Cables FZE", hint: "BL-2026-0017 · due Fri 2 Jan", amount: p.amount(4200), href: "/bills", action: { label: "Pay", href: "/bills" } },
                  ]}
                />
              </Block>
            </>
          }
          side={
            <>
              <Block title="What needs you" flush>
                <NeedsList lines={[NEEDS.late, NEEDS.bills, NEEDS.vat, NEEDS.toInvoice]} />
              </Block>
              {owes}
            </>
          }
        />
      </>
    );
  } else {
    body = (
      <>
        <Figures>
          <Figure label="Orders to deliver" hint="confirmed, still here" href="/orders">
            5
          </Figure>
          <Figure label="Delivered today" hint="2 delivery notes" href="/orders?view=delivered">
            2
          </Figure>
          <Figure label="Items running low" hint={<span className="text-danger-fg">below your own level</span>} href="/stock?view=low">
            3
          </Figure>
          <Figure label="Items in stock" hint="with something on the shelf" href="/stock">
            118
          </Figure>
        </Figures>
        <HomeColumns
          main={
            <>
              <Block
                title="To deliver"
                hint="oldest first"
                flush
                action={
                  <Link href="/orders" className="text-xs font-medium text-primary hover:underline">
                    All orders
                  </Link>
                }
              >
                <AmountList
                  lines={[
                    { id: 1, name: "Al Noor Trading LLC", hint: "SO-2026-0009 · 4 lines · ordered 11 Dec", amount: "7 days", flag: "waiting", href: "/orders", action: { label: "Deliver", href: "/orders" } },
                    { id: 2, name: "Sky Towers Management", hint: "SO-2026-0011 · 2 lines · ordered 15 Dec", amount: "3 days", href: "/orders", action: { label: "Deliver", href: "/orders" } },
                    { id: 3, name: "Al Ain Academy", hint: "SO-2026-0013 · 6 lines · ordered 16 Dec", amount: "2 days", href: "/orders", action: { label: "Deliver", href: "/orders" } },
                    { id: 4, name: "Bright Light Trading", hint: "SO-2026-0014 · 1 line · ordered 17 Dec", amount: "1 day", href: "/orders", action: { label: "Deliver", href: "/orders" } },
                    { id: 5, name: "Gulf Build Contracting", hint: "SO-2026-0015 · 3 lines · ordered today", amount: "today", href: "/orders", action: { label: "Deliver", href: "/orders" } },
                  ]}
                />
              </Block>
              <Block title="Delivered lately" flush>
                <AmountList
                  lines={[
                    { id: 1, name: "Gulf Build Contracting", hint: "DN-2026-0012 · from SO-2026-0012", amount: "today", href: "/orders" },
                    { id: 2, name: "Sky Towers Management", hint: "DN-2026-0011 · from SO-2026-0010", amount: "today", href: "/orders" },
                    { id: 3, name: "Al Noor Trading LLC", hint: "DN-2026-0010 · from SO-2026-0008", amount: "16 Dec", href: "/orders" },
                  ]}
                />
              </Block>
            </>
          }
          side={
            <>
              <Block title="Stock to watch" hint="below your own level is red" flush>
                <AmountList
                  lines={[
                    { id: 1, name: "Cat6 cable box 305 m", hint: "keep at least 10", amount: "2 box", flag: "low", href: "/stock" },
                    { id: 2, name: "HP 26A toner", hint: "keep at least 6", amount: "4 pc", flag: "low", href: "/stock" },
                    { id: 3, name: "A4 paper, 5 reams", hint: "keep at least 20", amount: "12 ctn", flag: "low", href: "/stock" },
                    { id: 4, name: "Dell 24\" monitor", hint: "keep at least 5", amount: "7 pc", href: "/stock" },
                  ]}
                />
              </Block>
              <Block title="What needs you" flush>
                <NeedsList lines={[NEEDS.deliver, NEEDS.low, NEEDS.tasks]} />
              </Block>
            </>
          }
        />
      </>
    );
  }

  return (
    <Page>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-dashed bg-surface-sunken px-3 py-1.5 text-xs text-muted-foreground">
        <span className="font-medium text-heading">Sample home screens, made-up numbers</span>
        <LinkTabs value={role} label="Whose home" options={ROLES.map((r) => ({ key: r.key, label: r.label, href: `/design-system/homes?role=${r.key}` }))} />
        {role === "owner" && (
          <span>
            Owner view:{" "}
            <Link className="font-medium text-primary hover:underline" href={`/design-system/homes?role=owner&view=${mine ? "company" : "mine"}`}>
              {mine ? "show Company" : "show Mine"}
            </Link>
          </span>
        )}
      </div>
      {head}
      <AppStrip tiles={STRIPS[role === "owner" && mine ? "sales" : role]} />
      {body}
    </Page>
  );
}
