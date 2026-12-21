"use client";

import { DateField } from "@/components/date-field";
import { Eye, TriangleAlert } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Block, DENSE } from "@/components/app/page";
import { SaveBar } from "@/components/app/save-bar";
import { SideMenu } from "@/components/app/side-menu";
import { SidePanel } from "@/components/app/side-panel";
import { StatusPill } from "@/components/app/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { featureStates, rightsOf, workingFeatures, type FeatureState, type Grant } from "@/lib/access/resolve";
import type { FeatureStop } from "@/lib/access/open-work";
import { addDays } from "@/lib/billing";
import { featureDef, FEATURES, MODULES } from "@/modules";
import { menuFor, settingsEntry } from "@/modules/menu";
import { ROLES, type RoleKey } from "@/modules/roles";
import { copyAccessAction, hidesAction, setAccessAction } from "../../actions";
import { PRODUCT } from "@/lib/product";

export interface PackChoice {
  key: string;
  name: string;
  price: number;
  features: string[];
  userLimit: number | null;
  storageMb: number | null;
  emailsPerDay: number | null;
  isActive: boolean;
}

export interface AccessNow {
  package: string;
  features: string[];
  exceptions: Record<string, Grant>;
  showMore: boolean;
  userLimit: number | null;
  storageMb: number | null;
  emailsPerDay: number | null;
}

type Choice = "package" | "on" | "trial" | "off";
const choiceOf = (g?: Grant): Choice => (!g ? "package" : g.to === "off" ? "off" : g.until ? "trial" : "on");
const txt = (n: number | null) => (n == null ? "" : String(n));
const num = (t: string) => (t.trim() ? Number(t) : null);
const same = (a?: Grant, b?: Grant) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function Sees({ s }: { s: FeatureState }) {
  if (s.on) return <StatusPill tone="success">{s.why === "trial" ? `In use until ${s.until}` : "In use"}</StatusPill>;
  if (!s.allowed) return <StatusPill tone="neutral">Nothing</StatusPill>;
  if (s.why === "needs" && s.needs) return <StatusPill tone="warning">Waits for {featureDef(s.needs).label}</StatusPill>;
  return <StatusPill tone="info">Switched off by them</StatusPill>;
}

/** Package, exceptions for this company and its limits, with what its people would see before it is saved. */
export function AccessEditor({ orgId, company, packs, now, off, today, others }: { orgId: number; company: string; packs: PackChoice[]; now: AccessNow; /** Features the owner switched off. */ off: string[]; today: string; others: { id: number; name: string }[] }) {
  const [pack, setPack] = useState(now.package);
  const [grants, setGrants] = useState<Record<string, Grant>>(now.exceptions);
  const [limits, setLimits] = useState({ people: txt(now.userLimit), storage: txt(now.storageMb), emails: txt(now.emailsPerDay) });
  const [showMore, setShowMore] = useState(now.showMore);
  const [why, setWhy] = useState("");
  const [eyes, setEyes] = useState<RoleKey | null>(null);
  const [hides, setHides] = useState<{ label: string; stop: FeatureStop }[] | null>(null);
  const [from, setFrom] = useState("");
  const [pending, start] = useTransition();

  const p = packs.find((x) => x.key === pack);
  const given = pack === now.package ? now.features : (p?.features ?? []);
  const states = featureStates({ package: pack, features: given, exceptions: grants, locks: {}, userLimit: null }, new Set(off), today);
  const working = workingFeatures(states);
  const limitsNow = { people: txt(now.userLimit), storage: txt(now.storageMb), emails: txt(now.emailsPerDay) };
  const count =
    (pack !== now.package ? 1 : 0) +
    FEATURES.filter((f) => !same(grants[f.key], now.exceptions[f.key])).length +
    (Object.keys(limits) as (keyof typeof limits)[]).filter((k) => limits[k] !== limitsNow[k]).length +
    (showMore !== now.showMore ? 1 : 0);

  const choosePack = (k: string) => {
    setPack(k);
    const c = k === now.package ? now : packs.find((x) => x.key === k)!;
    setLimits({ people: txt(c.userLimit), storage: txt(c.storageMb), emails: txt(c.emailsPerDay) });
  };
  const choose = (key: string, c: Choice) => {
    const next = { ...grants };
    if (c === "package") delete next[key];
    else next[key] = c === "off" ? { to: "off" } : c === "on" ? { to: "on" } : { to: "on", until: grants[key]?.until ?? addDays(today, 30) };
    setGrants(next);
  };
  const discard = () => {
    setPack(now.package);
    setGrants(now.exceptions);
    setLimits(limitsNow);
    setShowMore(now.showMore);
    setWhy("");
    setHides(null);
  };
  const save = (sure: boolean) =>
    start(async () => {
      if (!sure) {
        const h = await hidesAction(orgId, { package: pack, exceptions: grants });
        if (!h.ok) return void toast.error(h.error);
        if (h.hides.length) return void setHides(h.hides);
      }
      const r = await setAccessAction(orgId, { package: pack, exceptions: grants, showMore, userLimit: num(limits.people), storageMb: num(limits.storage), emailsPerDay: num(limits.emails), reason: why });
      if (!r.ok) return void toast.error(r.error);
      setHides(null);
      setWhy("");
      toast.success("Saved. Their screens follow at once.");
    });
  const copy = () =>
    start(async () => {
      if (why.trim().length < 3) return void toast.error("Write the reason first, below.");
      const r = await copyAccessAction(orgId, Number(from), why);
      if (!r.ok) return void toast.error(r.error);
      setWhy("");
      toast.success("Copied. Their screens follow at once.");
    });

  const preview = eyes && rightsOf(eyes, null, working);
  return (
    <>
      <Block
        title="Package"
        hint="What the company gets. Below, exceptions for this company only."
        action={
          <div className="flex flex-wrap items-center gap-1.5">
            {others.length > 0 && (
              <>
                <NativeSelect size="sm" aria-label="Copy from another company" value={from} onChange={(e) => setFrom(e.target.value)}>
                  <NativeSelectOption value="">Copy from…</NativeSelectOption>
                  {others.map((o) => (
                    <NativeSelectOption key={o.id} value={String(o.id)}>
                      {o.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
                {from && (
                  <Button size="sm" variant="outline" pending={pending} onClick={copy}>
                    Copy
                  </Button>
                )}
              </>
            )}
            <Button size="sm" variant="outline" onClick={() => setEyes("owner")}>
              <Eye /> What they see
            </Button>
          </div>
        }
      >
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Package">
          {packs
            .filter((x) => x.isActive || x.key === now.package)
            .map((x) => {
              const on = x.key === pack;
              return (
                <button key={x.key} type="button" role="radio" aria-checked={on} onClick={() => choosePack(x.key)} className={`rounded-lg border px-3 py-2 text-start outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${on ? "border-primary bg-selected" : "hover:bg-muted/50"}`}>
                  <span className="flex items-center justify-between gap-2 text-sm font-semibold text-heading">
                    {x.name}
                    <span className="font-normal text-muted-foreground">USD {x.price}</span>
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {x.features.length === FEATURES.length ? "Everything" : x.features.length ? `Accounts and ${x.features.length} features` : "Invoicing and full accounts"}
                    {x.userLimit ? `, ${x.userLimit} people` : ", any number of people"}
                  </span>
                </button>
              );
            })}
        </div>
      </Block>

      <Block flush>
        <Table className={DENSE}>
          <TableHeader>
            <TableRow>
              <TableHead>App and feature</TableHead>
              <TableHead>In the package</TableHead>
              <TableHead className="w-72">This company</TableHead>
              <TableHead>They see</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {MODULES.filter((m) => FEATURES.some((f) => f.module === m.key)).flatMap((m) => [
              <TableRow key={m.key} className="bg-surface-sunken hover:bg-surface-sunken">
                <TableCell colSpan={4} className="py-1! text-xs font-medium text-muted-foreground">
                  {m.label}
                </TableCell>
              </TableRow>,
              ...FEATURES.filter((f) => f.module === m.key).map((f) => {
                const g = grants[f.key];
                const c = choiceOf(g);
                const s = states.find((x) => x.key === f.key)!;
                return (
                  <TableRow key={f.key}>
                    <TableCell>
                      <span className="flex items-center gap-2 font-medium text-heading">
                        {f.label}
                        {!same(g, now.exceptions[f.key]) && <span className="size-1.5 rounded-full bg-pending" title="Not saved yet" />}
                      </span>
                      <span className="block text-xs text-muted-foreground">{f.adds}</span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{given.includes(f.key) ? "Yes" : "No"}</TableCell>
                    <TableCell>
                      <div className="flex gap-1.5">
                        <NativeSelect size="sm" aria-label={`${f.label} for this company`} value={c} onChange={(e) => choose(f.key, e.target.value as Choice)} className={`w-full ${c === "package" ? "" : "font-medium text-primary"}`}>
                          <NativeSelectOption value="package">As in the package</NativeSelectOption>
                          <NativeSelectOption value="on">On for this company</NativeSelectOption>
                          <NativeSelectOption value="trial">On until a day (trial)</NativeSelectOption>
                          <NativeSelectOption value="off">Off for this company</NativeSelectOption>
                        </NativeSelect>
                        {c === "trial" && <DateField aria-label={`${f.label}: the last day`} min={today} value={g?.until ?? ""} onChange={(e) => e.target.value && setGrants({ ...grants, [f.key]: { to: "on", until: e.target.value } })} className="h-7 w-36" />}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Sees s={s} />
                    </TableCell>
                  </TableRow>
                );
              }),
            ])}
          </TableBody>
        </Table>
      </Block>

      <Block title="Limits" hint="Empty means no limit. Choosing a package fills in its own.">
        <div className="grid gap-x-4 gap-y-2 sm:grid-cols-3">
          {(
            [
              ["people", "Active people", p?.userLimit],
              ["storage", "File storage, MB", p?.storageMb],
              ["emails", "Emails a day", p?.emailsPerDay],
            ] as const
          ).map(([k, label, inPack]) => (
            <label key={k} className="grid gap-1 text-sm">
              <span className="flex items-center gap-2 font-medium text-heading">
                {label}
                {limits[k] !== limitsNow[k] && <span className="size-1.5 rounded-full bg-pending" title="Not saved yet" />}
              </span>
              <Input inputMode="numeric" value={limits[k]} placeholder="No limit" onChange={(e) => setLimits({ ...limits, [k]: e.target.value.replace(/\D/g, "") })} />
              <span className="text-xs text-muted-foreground">In the package: {inPack ?? "no limit"}</span>
            </label>
          ))}
        </div>
        <label className="mt-3 flex items-center justify-between gap-3 border-t pt-2.5 text-sm">
          <span>
            <span className="font-medium text-heading">Show what it could add</span>
            <span className="block text-xs text-muted-foreground">Features it does not have appear in its Settings with “Ask for this”.</span>
          </span>
          <Switch checked={showMore} onCheckedChange={setShowMore} />
        </label>
      </Block>
      <p className="text-xs text-muted-foreground">Invoices, payments, bills, expenses and the books are always on. Taking a feature away deletes nothing; it comes back as it was.</p>

      {hides && (
        <Block
          title={
            <span className="flex items-center gap-2 text-warning-fg">
              <TriangleAlert className="size-4" /> This hides open work at {company}
            </span>
          }
        >
          <ul className="grid gap-2 text-sm">
            {hides.map((h) => (
              <li key={h.label}>
                <span className="font-medium text-heading">{h.label}:</span> {h.stop.why}
                <span className="block text-xs text-muted-foreground">
                  {h.stop.list.map((x) => x.label).join(", ")}
                  {h.stop.more > 0 && ` and ${h.stop.more} more`}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted-foreground">Nothing is deleted. They cannot see or finish it until the feature is back.</p>
          <div className="mt-2 flex gap-2">
            <Button variant="destructive" pending={pending} onClick={() => save(true)}>
              Save anyway
            </Button>
            <Button variant="ghost" onClick={() => setHides(null)}>
              Go back
            </Button>
          </div>
        </Block>
      )}

      <SaveBar count={count} pending={pending} disabled={why.trim().length < 3} onDiscard={discard} onSave={() => save(false)}>
        <Input value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Reason (kept in the history)" aria-label="Reason for the change" className="w-full sm:w-72" />
      </SaveBar>

      {eyes && preview && (
        <SidePanel open onClose={() => setEyes(null)} title="What they see" hint={count ? "With the changes not saved yet." : "As it is now."}>
          <div className="grid gap-3">
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Role">
              {ROLES.map((r) => (
                <button key={r.key} type="button" role="radio" aria-checked={eyes === r.key} onClick={() => setEyes(r.key)} className={`h-7 rounded-full border px-2.5 text-xs outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${eyes === r.key ? "border-primary bg-selected font-medium text-primary" : "hover:bg-muted"}`}>
                  {r.label}
                </button>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">The ready role. A role the company made itself can have a little more or less.</p>
            <div className="mx-auto h-[32rem] w-[12.5rem] overflow-hidden rounded-lg border" inert>
              <SideMenu key={eyes} product={PRODUCT.name} company={company} entries={menuFor({ rights: preview, features: working })} bottom={settingsEntry({ rights: preview, features: working })} current="" />
            </div>
          </div>
        </SidePanel>
      )}
    </>
  );
}
