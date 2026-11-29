import { CircleDollarSign, FileText, Plus, TrendingUp, Users } from "lucide-react";
import { AppIcon } from "@/components/app-icon";
import { ArcRings, BlockGrid, BrandMark, DotPattern, GrowthCurves, NodeNetwork, PartialRing } from "@/components/brand/graphics";
import { TrendPanel } from "@/components/charts/trend-panel";
import { EmptyState } from "@/components/empty-state";
import { Delta, KpiTile } from "@/components/kpi-tile";
import { PortalHeader } from "@/components/portal-header";
import { StatStrip } from "@/components/stat-strip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AvatarStack } from "@/components/user-avatar";
import { appByKey } from "@/lib/apps";
import { contrastRatio } from "@/lib/contrast";
import { ELEVATION, REVENUE, SAAS_APPS, SCALE_STEPS, SCALES, STATUSES, SURFACES } from "./data";
import { DsNav } from "./ds-nav";
import { ButtonsDemo, FeedbackDemo, FormsDemo, NavDemo, OverlaysDemo, StatusRow, SurfaceSwatch } from "./showcase";

function Section({ id, title, hint, children }: { id: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section id={id} className="grid gap-3 scroll-mt-20">
      <div>
        <h2 className="text-base font-semibold text-heading">{title}</h2>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-xl border bg-card p-4 ${className}`}>{children}</div>;
}

const people = [
  { id: 1, name: "Aisha Rahman" },
  { id: 2, name: "Sara Khan" },
  { id: 3, name: "Omar Haddad" },
];

export default function DesignSystemPage() {
  return (
    <>
      <PortalHeader />
      <DsNav current="/design-system" />
      <main className="mx-auto grid w-full max-w-[1400px] gap-8 p-3 pb-24 md:p-6">
        <header className="relative overflow-hidden rounded-xl bg-sidebar px-6 py-8 text-white md:px-10">
          <ArcRings className="pointer-events-none absolute -top-24 -right-16 w-[26rem] text-white/70" accent="#49CA96" />
          <div className="relative max-w-xl">
            <p className="text-xs font-medium tracking-wide text-sidebar-foreground uppercase">Design system</p>
            <h1 className="brand-heading mt-1 text-3xl font-semibold text-white!">One look for every app</h1>
            <p className="mt-2 text-sm text-sidebar-foreground">
              Indigo sets the identity, emerald and teal mark progress and money, and status colours always mean the same thing. Compact by default: lists first,
              few cards, 4 px spacing, 6 to 12 px corners.
            </p>
          </div>
        </header>

        <Section id="colours" title="Colour families" hint="Nine families, 50 to 950, each a Tailwind colour (bg-royal-700, text-jade-600). ★ marks the brand's own value. Screens use the semantic tokens below; the families feed them, the charts and the illustrations.">
          <div className="grid gap-3">
            {SCALES.map((s) => (
              <div key={s.name} className="grid gap-1.5">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="text-sm font-medium text-heading">{s.name}</span>
                  <code className="text-[11px] text-muted-foreground">{s.key}-50 … {s.key}-950</code>
                  <span className="text-xs text-muted-foreground">{s.note}</span>
                </div>
                <div className="grid grid-cols-6 overflow-hidden rounded-lg border sm:grid-cols-11">
                  {s.hex.map((h, i) => (
                    <div
                      key={h}
                      className="flex h-12 flex-col justify-end p-1.5 text-[10px] leading-tight"
                      style={{ background: h, color: (contrastRatio(h, "#19164D") ?? 0) >= (contrastRatio(h, "#FFFFFF") ?? 0) ? "#19164D" : "#FFFFFF" }}
                    >
                      <span className="font-semibold">
                        {SCALE_STEPS[i]}
                        {s.star === i ? " ★" : ""}
                      </span>
                      <span className="opacity-80">{h}</span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </Section>

        <Section id="elevation" title="Surfaces and depth" hint="Four levels. Light mode separates them with white and hairline borders; dark mode by lifting each level a step lighter, never by tinting it purple.">
          <div className="grid gap-3 rounded-xl border p-4" style={{ background: "var(--background)" }}>
            <div className="grid gap-3 sm:grid-cols-4">
              {ELEVATION.map((e) => (
                <div key={e.token} className="grid h-24 content-end gap-0.5 rounded-lg border p-3" style={{ background: `var(${e.token})`, boxShadow: e.shadow }}>
                  <span className="text-sm font-medium text-heading">{e.label}</span>
                  <code className="text-[11px] text-muted-foreground">{e.token}</code>
                  <span className="text-xs text-muted-foreground">{e.note}</span>
                </div>
              ))}
            </div>
          </div>
        </Section>

        <Section id="tokens" title="Surfaces and text" hint="Live values of the semantic tokens, with their measured contrast (switch light/dark in the header).">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SURFACES.map((s) => (
              <SurfaceSwatch key={s.label} {...s} />
            ))}
          </div>
        </Section>

        <Section id="status" title="Status colours" hint="Same meaning in every app and for every company. The words always say the status too.">
          <Panel className="py-1">
            {STATUSES.map((s) => (
              <StatusRow key={s.key} k={s.key} label={s.label} use={s.use} />
            ))}
          </Panel>
        </Section>

        <Section id="apps" title="App icons" hint="Lucide glyphs on a light tint of each app's own colour; one stroke weight everywhere.">
          <Panel>
            <div className="grid grid-cols-3 gap-4 sm:grid-cols-5 lg:grid-cols-9">
              {SAAS_APPS.map((k) => {
                const a = appByKey(k);
                return (
                  <div key={k} className="grid justify-items-center gap-2 text-center">
                    <AppIcon app={a} className="size-12 rounded-xl" iconClassName="size-6" />
                    <div className="flex items-center gap-1.5">
                      <AppIcon app={a} className="size-8 rounded-lg" iconClassName="size-4" />
                      <AppIcon app={a} className="size-6 rounded-md" iconClassName="size-3.5" />
                    </div>
                    <span className="text-xs font-medium">{a.label}</span>
                  </div>
                );
              })}
            </div>
          </Panel>
        </Section>

        <Section id="type" title="Typography" hint="Plus Jakarta Sans for brand headings (login, onboarding, changelog); Inter for the app; tabular figures for money.">
          <div className="grid gap-3 lg:grid-cols-2">
            <Panel className="grid gap-3">
              <p className="brand-heading text-3xl font-semibold">Run the whole business in one place</p>
              <p className="brand-heading text-xl font-semibold">Brand heading · Plus Jakarta Sans</p>
              <p className="text-sm text-muted-foreground">Used sparingly: auth pages, onboarding, the changelog and marketing pages.</p>
            </Panel>
            <Panel className="grid gap-1.5">
              <p className="text-xl font-semibold text-heading">Page title · 20 / semibold</p>
              <p className="text-base font-semibold text-heading">Section title · 16 / semibold</p>
              <p className="text-sm font-medium text-heading">Toolbar title · 14 / medium</p>
              <p className="text-sm">Body · 14 / regular · Inter. Tables and forms use 13 to 14 px.</p>
              <p className="text-xs text-muted-foreground">Caption · 12 / muted</p>
              <div className="mt-2 grid grid-cols-2 gap-x-6 text-sm tabular">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="text-right">AED 17,715.71</span>
                <span className="text-muted-foreground">VAT 5%</span>
                <span className="text-right">AED 885.79</span>
                <span className="font-semibold text-heading">Total</span>
                <span className="text-right font-semibold text-heading">AED 18,601.50</span>
              </div>
              <code className="mt-1 font-mono text-xs text-muted-foreground">INV-ZRNX0117448 · ZQ-2026-0012</code>
            </Panel>
          </div>
        </Section>

        <Section id="space" title="Spacing, corners and depth" hint="A 4 px grid. Corners 6 to 12 px. Borders first, one soft shadow at most.">
          <div className="grid gap-3 lg:grid-cols-3">
            <Panel className="grid gap-2">
              {[1, 2, 3, 4, 6, 8].map((n) => (
                <div key={n} className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="w-10 tabular">{n * 4} px</span>
                  <span className="h-2 rounded-sm bg-primary" style={{ width: n * 4 * 2 }} />
                </div>
              ))}
            </Panel>
            <Panel className="flex flex-wrap items-end gap-3">
              {[
                ["sm", "rounded-sm"],
                ["md", "rounded-md"],
                ["lg", "rounded-lg"],
                ["xl", "rounded-xl"],
                ["2xl", "rounded-2xl"],
              ].map(([n, c]) => (
                <div key={n} className="grid justify-items-center gap-1 text-xs text-muted-foreground">
                  <div className={`size-12 border-2 border-primary bg-accent ${c}`} />
                  {n}
                </div>
              ))}
            </Panel>
            <Panel className="flex items-center gap-4">
              <div className="grid size-20 place-items-center rounded-lg border bg-card text-xs text-muted-foreground">Border</div>
              <div className="grid size-20 place-items-center rounded-lg border bg-card text-xs text-muted-foreground shadow-sm">Raised</div>
              <div className="grid size-20 place-items-center rounded-lg border bg-popover text-xs text-muted-foreground shadow-md">Overlay</div>
            </Panel>
          </div>
        </Section>

        <Section id="buttons" title="Buttons" hint="One primary action per view. Icons from Lucide.">
          <Panel>
            <ButtonsDemo />
          </Panel>
        </Section>

        <Section id="forms" title="Forms and fields">
          <Panel>
            <FormsDemo />
          </Panel>
        </Section>

        <Section id="nav" title="Tabs and breadcrumbs">
          <Panel>
            <NavDemo />
          </Panel>
        </Section>

        <Section id="badges" title="Badges">
          <Panel className="flex flex-wrap items-center gap-2">
            <Badge>Default</Badge>
            <Badge variant="secondary">Secondary</Badge>
            <Badge variant="outline">Outline</Badge>
            <Badge variant="success">Paid</Badge>
            <Badge variant="info">Sent</Badge>
            <Badge variant="pending">Awaiting approval</Badge>
            <Badge variant="warning">Due in 3 days</Badge>
            <Badge variant="danger">Overdue 17 days</Badge>
            <Badge variant="destructive">Cancelled</Badge>
            <Badge variant="ai">Suggested</Badge>
            <Badge variant="analytics">Insight</Badge>
            <AvatarStack users={people} />
          </Panel>
        </Section>

        <Section id="kpi" title="Cards and KPI widgets" hint="A strip of numbers with change against last period (sign and arrow, never colour alone).">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <KpiTile label="Sales this month" icon={<TrendingUp />} value="AED 132.9K" delta={<Delta cur={132900} prev={118400} label="vs Oct" />} spark={REVENUE.map((r) => r.sales)} />
            <KpiTile label="Collected" icon={<CircleDollarSign />} value="AED 104.6K" delta={<Delta cur={104600} prev={97800} label="vs Oct" />} spark={REVENUE.map((r) => r.collected)} />
            <KpiTile label="Overdue" icon={<FileText />} value="AED 20.2K" tone="bad" delta={<Delta cur={20191} prev={9040} goodWhenUp={false} label="vs Oct" />} />
            <KpiTile label="Open deals" icon={<Users />} value="8" delta={<Delta cur={8} prev={6} label="vs Oct" />} hint="AED 225.7K in play" />
          </div>
          <StatStrip
            items={[
              { label: "Outstanding", value: "AED 42,745.50", hint: "4 invoices" },
              { label: "Overdue", value: "AED 20,191.50", hint: "3 invoices" },
              { label: "Collected in November", value: "AED 49,965.00" },
              { label: "VAT due (Q4)", value: "AED 6,212.40", hint: "file by 28 Jan" },
            ]}
          />
        </Section>

        <Section id="charts" title="Charts" hint="Recharts with the --series-N tokens: indigo, emerald, ocean, coral, cyan, violet, amber, slate.">
          <div className="grid gap-3 lg:grid-cols-[2fr_1fr]">
            <div className="h-80">
              <TrendPanel
                title="Sales and collections"
                hint="Last 6 months, AED"
                format="aed"
                points={REVENUE}
                series={[
                  { key: "sales", label: "Invoiced", color: "var(--series-1)" },
                  { key: "collected", label: "Collected", color: "var(--series-2)" },
                ]}
              />
            </div>
            <Panel className="grid content-start gap-2">
              {Array.from({ length: 8 }, (_, i) => (
                <div key={i} className="flex items-center gap-2 text-xs">
                  <span className="h-3 w-8 rounded-sm" style={{ background: `var(--series-${i + 1})` }} />
                  <code className="text-muted-foreground">--series-{i + 1}</code>
                </div>
              ))}
            </Panel>
          </div>
        </Section>

        <Section id="overlays" title="Dialogs, drawers, menus and toasts">
          <Panel>
            <OverlaysDemo />
          </Panel>
        </Section>

        <Section id="feedback" title="Alerts, loading and empty states">
          <FeedbackDemo />
          <Panel>
            <EmptyState
              title="No invoices yet"
              hint="Invoices you issue from an order, or straight to a customer, are listed here."
              action={
                <Button size="sm">
                  <Plus /> New invoice
                </Button>
              }
            />
          </Panel>
        </Section>

        <Section id="graphics" title="Brand graphics" hint="Arcs, rings, blocks, dots, growth curves and nodes. For login, onboarding, empty states and marketing: never inside data screens.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["Arc rings", <ArcRings key="a" className="h-36 text-primary" />],
              ["Node network", <NodeNetwork key="n" className="h-36 text-primary" />],
              ["Modular blocks", <BlockGrid key="b" className="h-28 text-primary" />],
              ["Growth curves", <GrowthCurves key="g" className="h-28 w-full text-primary" />],
              ["Partial ring", <PartialRing key="p" className="size-24 text-primary" value={0.68} />],
              [
                "Mark and dots",
                <div key="m" className="relative flex h-36 w-full items-center justify-center overflow-hidden rounded-lg bg-sidebar">
                  <DotPattern className="absolute inset-0 text-white/40" />
                  <BrandMark className="relative size-16 text-white" accent="#49CA96" />
                </div>,
              ],
            ].map(([label, g]) => (
              <Panel key={label as string} className="grid justify-items-center gap-2">
                {g}
                <span className="text-xs text-muted-foreground">{label}</span>
              </Panel>
            ))}
          </div>
        </Section>
      </main>
    </>
  );
}
