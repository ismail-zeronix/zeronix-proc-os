"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2, CircleHelp, ClipboardPen, FileText, Handshake, House, Package, Plus, ReceiptText, Search, Settings2, Truck, User, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Command, CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { useMoney } from "@/components/app/company-context";
import { useHelp } from "@/components/help/help-panel";
import { findHelp } from "@/lib/help";
import { orderStatusLabel } from "@/lib/invoicing";
import { quoteStatusLabel } from "@/lib/quotation";
import { stageLabel } from "@/lib/sales";
import { createsFor, pagesFor, type Holds } from "@/modules/menu";

interface Doc {
  id: number;
  number: string;
  status: string;
  total: number | null;
  companyName: string;
}
interface Hits {
  companies: { id: number; name: string; region: string; industry: string }[];
  contacts: { id: number; name: string; email: string; companyId: number; companyName: string }[];
  deals: { id: number; title: string; stage: string; companyName: string }[];
  quotes: Doc[];
  orders: Doc[];
  invoices: Doc[];
  suppliers: { id: number; name: string }[];
  purchaseOrders: { id: number; number: string; payee: string; total: number | null }[];
  bills: { id: number; number: string; payee: string; total: number }[];
  items: { id: number; sku: string; name: string }[];
}

interface Line {
  id: string;
  icon: LucideIcon;
  title: string;
  hint?: string;
  side?: string;
  href: string;
}

/** Ctrl/⌘+K (or "/") anywhere: go to a page, make something new, or find a customer, a document or an item. */
export function FrameSearch({ holds, settings }: { holds: Holds; /** May open the settings. */ settings: boolean }) {
  const { money } = useMoney();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [asked, setAsked] = useState("");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = /^(input|textarea|select)$/i.test((e.target as HTMLElement)?.tagName ?? "") || (e.target as HTMLElement)?.isContentEditable;
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
    };
  }, []);
  useEffect(() => {
    const t = setTimeout(() => setAsked(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);

  const find = useQuery<Hits>({
    queryKey: ["frame-search", asked],
    queryFn: async () => {
      const r = await fetch(`/api/search?kind=all&q=${encodeURIComponent(asked)}`);
      if (!r.ok) throw new Error("Search did not answer.");
      return r.json();
    },
    enabled: open && asked.length >= 2,
    staleTime: 30_000,
  });

  const help = useHelp(open).data;

  const words = q.trim().toLowerCase();
  const hit = (...texts: (string | undefined)[]) => !words || words.split(/\s+/).every((w) => texts.some((t) => t?.toLowerCase().includes(w)));
  const all: Line[] = [
    { id: "home", icon: House, title: "Home", href: "/" },
    ...pagesFor(holds).map((p) => ({ id: p.href, icon: p.icon, title: p.label, hint: [p.groupLabel, p.words].join(" "), href: p.href })),
    { id: "help", icon: CircleHelp, title: "Help", hint: "how to guide support", href: "/help" },
    ...(settings ? [{ id: "settings", icon: Settings2, title: "Settings", hint: "company logo numbers people roles features tax", href: "/settings" }] : []),
  ];
  const pages = all.filter((p) => hit(p.title, p.hint));
  const makes: Line[] = createsFor(holds)
    .filter((c) => words && hit(`new ${c.label}`, `create ${c.label}`, `add ${c.label}`))
    .map((c) => ({ id: `new-${c.key}`, icon: Plus, title: `New ${c.label.toLowerCase()}`, href: c.href }));

  const answers: Line[] = words.length >= 3 && help ? findHelp(help, words).slice(0, 4).map((a) => ({ id: `help-${a.slug}`, icon: CircleHelp, title: a.title, href: `/help/${a.slug}` })) : [];

  const d = asked.length >= 2 && words ? find.data : undefined;
  const doc = (kind: string, icon: LucideIcon, status?: (s: string) => string) => (x: Doc): Line => ({ id: `${kind}${x.id}`, icon, title: x.number, hint: [x.companyName, status?.(x.status)].filter(Boolean).join(" · "), side: x.total == null ? undefined : money(x.total), href: `/${kind}/${x.id}` });
  const crmOnly = !holds.rights.has("customers.see");
  const found: { heading: string; lines: Line[] }[] = d
    ? [
        { heading: "Customers", lines: d.companies.map((c) => ({ id: `c${c.id}`, icon: Building2, title: c.name, hint: [c.region, c.industry].filter(Boolean).join(" · "), href: crmOnly ? `/contacts/${c.id}` : `/customers/${c.id}` })) },
        { heading: "People", lines: d.contacts.map((p) => ({ id: `p${p.id}`, icon: User, title: p.name, hint: p.companyName, href: holds.rights.has("leads.see") ? `/contacts/${p.companyId}` : `/customers/${p.companyId}` })) },
        { heading: "Invoices", lines: d.invoices.map(doc("invoices", ReceiptText, (s) => (s === "cancelled" ? "cancelled" : ""))) },
        { heading: "Quotes", lines: d.quotes.map(doc("quotes", FileText, quoteStatusLabel)) },
        { heading: "Orders", lines: d.orders.map(doc("orders", FileText, orderStatusLabel)) },
        { heading: "Deals", lines: d.deals.map((x) => ({ id: `d${x.id}`, icon: Handshake, title: x.title, hint: `${x.companyName} · ${stageLabel(x.stage)}`, href: `/crm/deals/${x.id}` })) },
        { heading: "Suppliers", lines: d.suppliers.map((s) => ({ id: `s${s.id}`, icon: Truck, title: s.name, href: `/suppliers/${s.id}` })) },
        { heading: "Purchase orders", lines: d.purchaseOrders.map((p) => ({ id: `po${p.id}`, icon: ClipboardPen, title: p.number, hint: p.payee, side: p.total == null ? undefined : money(p.total), href: `/purchase-orders/${p.id}` })) },
        { heading: "Bills", lines: d.bills.map((b) => ({ id: `b${b.id}`, icon: ReceiptText, title: b.number, hint: b.payee, side: money(b.total), href: `/bills/${b.id}` })) },
        { heading: "Items", lines: d.items.map((i) => ({ id: `i${i.id}`, icon: Package, title: i.name, hint: i.sku, href: holds.rights.has("stock.see") ? `/items/${i.id}` : `/items?q=${encodeURIComponent(i.sku)}` })) },
      ]
    : [];
  const groups = [...found, { heading: "Make new", lines: makes }, { heading: "Go to", lines: pages }, { heading: "How to", lines: answers }].filter((g) => g.lines.length);
  const busy = words.length >= 2 && (asked !== q.trim() || find.isFetching);

  const go = (href: string) => {
    setOpen(false);
    setQ("");
    router.push(href);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Search (Ctrl K)"
        className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-lg border border-input bg-background px-2.5 text-sm text-muted-foreground outline-none hover:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:max-w-80"
      >
        <Search className="size-4 shrink-0" />
        <span className="truncate">Search or go to…</span>
        <kbd className="ms-auto hidden rounded border bg-card px-1.5 text-[11px] sm:block">Ctrl K</kbd>
      </button>
      <CommandDialog open={open} onOpenChange={setOpen} title="Search" description="Find a record by name or number, or go to a page">
        <Command shouldFilter={false}>
          <CommandInput value={q} onValueChange={setQ} placeholder="Name, number or page…" />
          <CommandList>
            {groups.map((g) => (
              <CommandGroup key={g.heading} heading={g.heading}>
                {g.lines.map((l) => (
                  <CommandItem key={l.id} value={l.id} onSelect={() => go(l.href)}>
                    <l.icon />
                    <span className="truncate font-medium">{l.title}</span>
                    {l.hint && g.heading !== "Go to" && <span className="min-w-0 truncate text-xs text-muted-foreground">{l.hint}</span>}
                    {l.side && <span className="ms-auto shrink-0 text-xs text-muted-foreground tabular-nums">{l.side}</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
            {!groups.length && <CommandEmpty>{find.isError ? "Search did not answer. Try again." : busy ? "Searching…" : `Nothing matches “${q.trim()}”.`}</CommandEmpty>}
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
