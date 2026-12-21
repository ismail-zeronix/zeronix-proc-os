"use client";

import { Bell, CircleCheck, Download, Home, Info, Plus, Search, ShoppingBag, Trash2, TriangleAlert, Truck, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Key } from "@/components/key-hints";
import { ZiPattern } from "@/components/brand/graphics";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { contrastRatio } from "@/lib/contrast";

/** The scales of theme-saas.css (layer 1), by name: the hex is read from the CSS, so this page never disagrees with it. */
const SCALES: { name: string; note: string; steps: string[]; star?: string }[] = [
  { name: "cobalt", note: "The logo's blue: main button, links, marked rows, home band", steps: ["25", "50", "75", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"], star: "600" },
  { name: "ink", note: "The logo's dark and every grey made from it", steps: ["0", "25", "50", "100", "150", "200", "300", "400", "500", "600", "700", "800", "900", "950"], star: "950" },
  { name: "night", note: "Dark-mode surfaces, lowest first", steps: ["0", "1", "2", "3", "4", "5", "6", "7", "head", "cobalt"] },
  { name: "mist", note: "Text on dark", steps: ["50", "100", "200", "300", "400", "500", "600"] },
  { name: "green", note: "Success: paid, done, money in", steps: ["50", "300", "500", "700"] },
  { name: "amber", note: "Warning: due soon, check this", steps: ["50", "300", "500", "700"] },
  { name: "red", note: "Danger: late, refused, delete", steps: ["50", "300", "500", "700", "800"] },
  { name: "teal", note: "Information (was a second blue)", steps: ["50", "300", "500", "700"] },
  { name: "violet", note: "Waiting: draft, sent, waits for a bill", steps: ["50", "300", "500", "700"] },
  { name: "plum", note: "Automatic and AI", steps: ["50", "300", "500", "700"] },
];

/** Roles: [label, background token, text token]. Shown in both panes with the measured contrast. */
const ROLES: [string, string, string][] = [
  ["Page", "--background", "--foreground"],
  ["Sunken area", "--surface-sunken", "--muted-foreground"],
  ["Card", "--card", "--heading"],
  ["Popover, dialog", "--popover", "--popover-foreground"],
  ["Muted text", "--card", "--muted-foreground"],
  ["Faint text", "--card", "--text-faint"],
  ["Link", "--card", "--link"],
  ["Main button", "--primary-solid", "--primary-solid-foreground"],
  ["Main button, hover", "--primary-hover", "--primary-solid-foreground"],
  ["Soft button", "--button-soft", "--button-soft-fg"],
  ["Selected row", "--selected", "--foreground"],
  ["Marked by arrows", "--option-marked", "--heading"],
  ["Table head", "--table-head", "--table-head-fg"],
  ["Total row", "--total-row", "--heading"],
  ["Disabled", "--disabled", "--disabled-fg"],
  ["Tooltip", "--tooltip", "--tooltip-fg"],
  ["Menu", "--sidebar", "--sidebar-foreground"],
  ["Menu, current page", "--sidebar-accent", "--sidebar-accent-foreground"],
  ["Home band", "--hero-to", "--hero-fg"],
  ["Success", "--success-subtle", "--success-fg"],
  ["Warning", "--warning-subtle", "--warning-fg"],
  ["Danger", "--danger-subtle", "--danger-fg"],
  ["Information", "--info-subtle", "--info-fg"],
  ["Waiting", "--pending-subtle", "--pending-fg"],
  ["Automatic", "--ai-subtle", "--ai-fg"],
];

/** Reads custom properties once the pane is on screen (colour-mix values come back resolved as rgb). */
function useVars(ref: React.RefObject<HTMLElement | null>, names: string[]): Record<string, string> {
  const [vals, setVals] = useState<Record<string, string>>({});
  const key = names.join(",");
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const probe = document.createElement("span");
    el.appendChild(probe);
    const out: Record<string, string> = {};
    for (const n of key.split(",")) {
      probe.style.color = `var(${n})`;
      out[n] = getComputedStyle(probe).color;
    }
    probe.remove();
    setVals(out);
  }, [ref, key]);
  return vals;
}

/** rgb(…) or color(srgb 0-1 …) as #RRGGBB. */
function toHex(c: string | undefined): string {
  if (!c) return "";
  const unit = c.startsWith("color(");
  const m = c.replace(/^color\(srgb/, "").match(/[\d.]+/g);
  if (!m || m.length < 3) return "";
  return "#" + m.slice(0, 3).map((x) => Math.round(Number(x) * (unit ? 255 : 1)).toString(16).padStart(2, "0")).join("").toUpperCase();
}

export function Scales() {
  const ref = useRef<HTMLDivElement>(null);
  const names = SCALES.flatMap((s) => s.steps.map((st) => `--${s.name}-${st}`));
  const v = useVars(ref, names);
  return (
    <div ref={ref} className="grid gap-3">
      {SCALES.map((s) => (
        <div key={s.name} className="grid gap-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="text-sm font-semibold text-heading capitalize">{s.name}</span>
            <span className="text-xs text-muted-foreground">{s.note}</span>
          </div>
          <div className="flex overflow-hidden rounded-lg border">
            {s.steps.map((st) => {
              const hex = toHex(v[`--${s.name}-${st}`]);
              const dark = hex && (contrastRatio(hex, "#FFFFFF") ?? 0) > (contrastRatio(hex, "#0B1531") ?? 0);
              return (
                <div key={st} className="flex h-12 min-w-0 flex-1 flex-col justify-end p-1 text-[10px] leading-tight" style={{ background: `var(--${s.name}-${st})`, color: dark ? "#FFFFFF" : "#0B1531" }}>
                  <span className="font-semibold">
                    {st}
                    {s.star === st ? " ★" : ""}
                  </span>
                  <span className="truncate opacity-80">{hex}</span>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

function RolesList() {
  const ref = useRef<HTMLDivElement>(null);
  const v = useVars(ref, [...new Set(ROLES.flatMap(([, b, f]) => [b, f]))]);
  return (
    <div ref={ref} className="grid gap-1">
      {ROLES.map(([label, bg, fg]) => {
        const r = contrastRatio(toHex(v[fg]), toHex(v[bg]));
        return (
          <div key={label} className="flex h-8 items-center justify-between gap-2 rounded-md border px-2.5 text-xs" style={{ background: `var(${bg})`, color: `var(${fg})` }}>
            <span className="font-medium">{label}</span>
            <span className="tabular opacity-90">
              {toHex(v[bg])} · {r ? `${r.toFixed(1)}:1` : ""} {label === "Disabled" ? "(no rule)" : r && r < 4.5 ? "✗" : ""}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-2">
      <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{title}</p>
      {children}
    </div>
  );
}

/** Every element, drawn with the real components. Rendered once per pane. */
function Elements() {
  return (
    <div className="grid gap-4">
      <Group title="Header and menu">
        <div className="flex overflow-hidden rounded-lg border">
          <div className="grid w-36 shrink-0 content-start gap-0.5 p-1.5" style={{ background: "var(--sidebar)" }}>
            <p className="px-2 pt-1 pb-0.5 text-[10px] font-semibold tracking-wide uppercase" style={{ color: "var(--sidebar-muted)" }}>
              Business
            </p>
            {[
              [Home, "Home", false],
              [ShoppingBag, "Sales", true],
              [Truck, "Purchases", false],
              [Users, "Contacts", false],
            ].map(([I, l, on]) => {
              const Icon = I as typeof Home;
              return (
                <div
                  key={l as string}
                  className="relative flex h-7 items-center gap-2 rounded-md px-2 text-xs"
                  style={{ background: on ? "var(--sidebar-accent)" : undefined, color: on ? "var(--sidebar-accent-foreground)" : "var(--sidebar-foreground)" }}
                >
                  {on && <span className="absolute inset-y-1.5 left-0 w-0.5 rounded-full" style={{ background: "var(--sidebar-indicator)" }} />}
                  <Icon className="size-3.5" />
                  {l as string}
                </div>
              );
            })}
            <div className="flex h-7 items-center gap-2 rounded-md px-2 text-xs" style={{ background: "var(--sidebar-hover)", color: "var(--sidebar-foreground)" }}>
              <Bell className="size-3.5" /> Hover
            </div>
          </div>
          <div className="sheet-header flex h-10 flex-1 items-center justify-end gap-2 px-3">
            <Search className="size-4 text-muted-foreground" />
            <Button size="sm">
              <Plus /> New
            </Button>
          </div>
        </div>
      </Group>

      <Group title="Home band">
        <div className="relative overflow-hidden rounded-lg px-4 py-3" style={{ background: "linear-gradient(110deg, var(--hero-from), var(--hero-to))", color: "var(--hero-fg)" }}>
          <ZiPattern className="pointer-events-none absolute inset-0 size-full" style={{ color: "var(--hero-pattern)" }} scale={0.5} />
          <div className="relative flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-base font-semibold">Good morning, Sara</p>
              <p className="text-xs" style={{ color: "var(--hero-sub)" }}>
                Monday 21 December
              </p>
            </div>
            <div className="flex gap-1.5">
              <span className="rounded-md bg-white px-2.5 py-1 text-xs font-medium" style={{ color: "var(--cobalt-700)" }}>
                + Invoice
              </span>
              <span className="rounded-md px-2.5 py-1 text-xs font-medium" style={{ background: "var(--hero-chip)" }}>
                + Quote
              </span>
            </div>
          </div>
        </div>
      </Group>

      <Group title="Buttons">
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm">Issue invoice</Button>
          <Button size="sm" variant="secondary">
            Save draft
          </Button>
          <Button size="sm" variant="outline">
            <Download /> Download
          </Button>
          <Button size="sm" variant="ghost">
            Cancel
          </Button>
          <Button size="sm" variant="destructive">
            <Trash2 /> Remove
          </Button>
          <Button size="sm" data-danger-solid="">
            Delete for good
          </Button>
          <Button size="sm" variant="link">
            A link
          </Button>
          <Button size="sm" disabled>
            Disabled
          </Button>
        </div>
      </Group>

      <Group title="Fields">
        <div className="grid grid-cols-2 gap-2">
          <Input placeholder="Customer name" />
          <Input defaultValue="Focused" data-focus="" />
          <Input defaultValue="10039876" aria-invalid />
          <Input defaultValue="AED" disabled />
          <NativeSelect defaultValue="d">
            <NativeSelectOption value="d">Dubai</NativeSelectOption>
          </NativeSelect>
          <div className="flex items-center gap-3 text-xs">
            <label className="flex items-center gap-1.5">
              <Checkbox defaultChecked /> On
            </label>
            <label className="flex items-center gap-1.5">
              <Checkbox /> Off
            </label>
            <Switch defaultChecked />
            <Switch />
          </div>
        </div>
      </Group>

      <Group title="Table">
        <div className="overflow-hidden rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Number</TableHead>
                <TableHead>Customer</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow>
                <TableCell>INV-00041</TableCell>
                <TableCell>Al Noor Trading</TableCell>
                <TableCell>
                  <Badge variant="success">Paid</Badge>
                </TableCell>
                <TableCell className="text-right tabular">4,200.00</TableCell>
              </TableRow>
              <TableRow data-state="selected">
                <TableCell>INV-00042</TableCell>
                <TableCell>Gulf Build (ticked)</TableCell>
                <TableCell>
                  <Badge variant="danger">Late 5 days</Badge>
                </TableCell>
                <TableCell className="text-right tabular">1,200.00</TableCell>
              </TableRow>
              <TableRow style={{ background: "var(--row-hover)" }}>
                <TableCell>INV-00043</TableCell>
                <TableCell>Marina Bay (hover)</TableCell>
                <TableCell>
                  <Badge variant="pending">Sent</Badge>
                </TableCell>
                <TableCell className="text-right tabular">860.50</TableCell>
              </TableRow>
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell colSpan={3}>Total</TableCell>
                <TableCell className="text-right tabular">6,260.50</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        </div>
      </Group>

      <Group title="List while typing (arrow keys)">
        <div className="overflow-hidden rounded-lg border" style={{ background: "var(--popover)" }}>
          {["Dell 24 inch monitor P2425H", "Dell Latitude 5450 laptop", "Logitech MK270 keyboard"].map((t, i) => (
            <div key={t} role="option" aria-selected={i === 1} data-marked={i === 1 ? "" : undefined} className="relative flex h-8 items-center px-3 text-xs text-foreground" style={i === 1 ? { background: "var(--option-marked)" } : undefined}>
              {i === 1 && <span className="absolute inset-y-0 left-0 w-0.5" style={{ background: "var(--option-marked-bar)" }} />}
              {t}
            </div>
          ))}
          <div className="flex items-center gap-2 border-t bg-surface-sunken px-3 py-1.5 text-[11px] text-muted-foreground">
            <Key>↑</Key>
            <Key>↓</Key> move <Key>Enter</Key> choose <Key>Esc</Key> close
          </div>
        </div>
      </Group>

      <Group title="Tabs and switch">
        <div className="flex flex-wrap items-center gap-3">
          <Tabs defaultValue="a">
            <TabsList variant="line">
              <TabsTrigger value="a">Invoices</TabsTrigger>
              <TabsTrigger value="b">Credit notes</TabsTrigger>
            </TabsList>
          </Tabs>
          <div data-slot="segmented" className="inline-flex rounded-lg border p-0.5 text-xs font-medium">
            <span aria-current="true" className="rounded-md px-2.5 py-1 shadow-sm">
              Company
            </span>
            <span className="px-2.5 py-1 text-muted-foreground">Mine</span>
          </div>
        </div>
      </Group>

      <Group title="Badges">
        <div className="flex flex-wrap gap-1.5">
          <Badge variant="success">Paid</Badge>
          <Badge variant="warning">Due soon</Badge>
          <Badge variant="danger">Late</Badge>
          <Badge variant="info">Note</Badge>
          <Badge variant="pending">Waiting</Badge>
          <Badge variant="ai">Automatic</Badge>
          <Badge variant="neutral">Draft</Badge>
          <Badge>New</Badge>
        </div>
      </Group>

      <Group title="Alerts, toast, tooltip, loading">
        <div className="grid gap-2">
          <Alert tone="success">
            <CircleCheck /> Invoice INV-00042 is issued.
          </Alert>
          <Alert tone="warning">
            <TriangleAlert /> 3 sold lines wait for a supplier bill.
          </Alert>
          <Alert tone="info">
            <Info /> VAT return Q4 is due on 28 January.
          </Alert>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex items-center gap-2 overflow-hidden rounded-lg border py-2 pr-3 pl-3.5 text-xs shadow-sm" style={{ background: "var(--popover)" }}>
              <span className="absolute inset-y-0 left-0 w-1" style={{ background: "var(--success)" }} />
              <CircleCheck className="size-4" style={{ color: "var(--success)" }} /> Saved
            </div>
            <span className="sheet-tooltip rounded-md px-2.5 py-1 text-xs">Tooltip text</span>
            <div className="sheet-skeleton h-3 w-24 rounded" />
          </div>
        </div>
      </Group>

      <Group title="Charts">
        <div className="flex h-16 items-end gap-1.5">
          {[60, 85, 45, 70, 35, 55, 75, 40].map((h, i) => (
            <div key={i} className="flex-1 rounded-t" style={{ height: `${h}%`, background: `var(--series-${i + 1})` }} title={`series ${i + 1}`} />
          ))}
        </div>
      </Group>
    </div>
  );
}

/** One theme pane: the new roles in light or in dark. */
export function Pane({ dark }: { dark?: boolean }) {
  return (
    <div className={`${dark ? "pane-dark dark" : "pane-light"} bg-background text-foreground grid gap-4 rounded-xl border p-4`}>
      <p className="text-sm font-semibold text-heading">{dark ? "Dark" : "Light"}</p>
      <Elements />
    </div>
  );
}

export function RolesPane({ dark }: { dark?: boolean }) {
  return (
    <div className={`${dark ? "pane-dark dark" : "pane-light"} bg-background text-foreground grid gap-2 rounded-xl border p-3`}>
      <p className="text-sm font-semibold text-heading">{dark ? "Dark" : "Light"}</p>
      <RolesList />
    </div>
  );
}
