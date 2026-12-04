"use client";

import { KeyRound, LayoutGrid, Plus, UserCheck, UserPlus, UserX } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { PageToolbar } from "@/components/page-toolbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UserAvatar } from "@/components/user-avatar";
import { allowedApps, GRANTABLE_APPS, type AppDef } from "@/lib/apps";
import { Textarea } from "@/components/ui/textarea";
import { QUOTE_EMAIL_FIELDS } from "@/lib/quote-email";
import { createUser, saveQuoteSettings, saveSettings, saveWorkHours, updateUser } from "./actions";
import { errorText } from "@/lib/user-error";

function useAction() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<unknown>, ok: string) =>
    start(async () => {
      try {
        await fn();
        toast.success(ok);
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return [pending, run] as const;
}

/** Price comparison (Procurement): when an offer counts as old, and the USD rate used to rank USD prices. */
export function AdminSettings({ settings }: { settings: { stale_days: string; fx_usd: string } }) {
  const [stale, setStale] = useState(settings.stale_days);
  const [fx, setFx] = useState(settings.fx_usd);
  const [pending, run] = useAction();

  return (
    <Card>
      <CardHeader>
        <CardTitle>Price comparison</CardTitle>
        <CardDescription>How supplier prices are ranked in Procurement and in the quote builder&apos;s Find price.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 md:grid-cols-[200px_200px_auto] md:items-start">
        <div className="grid gap-1.5">
          <Label>Offer is “old” after (days)</Label>
          <Input type="number" min={1} max={365} value={stale} onChange={(e) => setStale(e.target.value)} />
          <p className="text-xs text-muted-foreground">Old offers are greyed and never win “best price”.</p>
        </div>
        <div className="grid gap-1.5">
          <Label>USD to AED rate</Label>
          <Input type="number" min={1} max={10} step={0.0001} value={fx} onChange={(e) => setFx(e.target.value)} />
          <p className="text-xs text-muted-foreground">
            Lets USD distributor prices rank against AED prices. Other currencies are only compared with themselves.
          </p>
        </div>
        <Button className="md:mt-[1.375rem]" pending={pending} onClick={() => run(() => saveSettings({ stale_days: Number(stale), fx_usd: Number(fx) }), "Settings saved")}>
          Save
        </Button>
      </CardContent>
    </Card>
  );
}

export function QuoteSettings({
  settings,
}: {
  settings: {
    quote_margin_pct: string;
    quote_valid_days: string;
    quote_vat_pct: string;
    quote_terms: string;
    quote_email_subject: string;
    quote_email_body: string;
  };
}) {
  const [f, setF] = useState(settings);
  const [pending, run] = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <Card>
      <CardHeader>
        <CardTitle>Quotes</CardTitle>
        <CardDescription>What a new quote starts with. Quotes already made keep the values they were made with.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="grid gap-1.5">
          <Label htmlFor="q-margin">Margin on cost (%)</Label>
          <Input id="q-margin" type="number" min={0} max={300} step={0.5} value={f.quote_margin_pct} onChange={set("quote_margin_pct")} />
          <p className="text-xs text-muted-foreground">Added to the supplier price when a salesperson picks it.</p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="q-days">Valid for (days)</Label>
          <Input id="q-days" type="number" min={1} max={180} value={f.quote_valid_days} onChange={set("quote_valid_days")} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="q-vat">VAT (%)</Label>
          <Input id="q-vat" type="number" min={0} max={30} step={0.5} value={f.quote_vat_pct} onChange={set("quote_vat_pct")} />
        </div>
        <div className="grid gap-1.5 sm:col-span-2 lg:col-span-4">
          <Label htmlFor="q-terms">Terms printed on every quote</Label>
          <Textarea id="q-terms" rows={4} value={f.quote_terms} onChange={set("quote_terms")} />
          <p className="text-xs text-muted-foreground">One line each. The salesperson can change them on a single quote.</p>
        </div>
        <div className="grid gap-1.5 sm:col-span-2 lg:col-span-4">
          <Label htmlFor="q-mail-subject">Quote email: subject</Label>
          <Input id="q-mail-subject" value={f.quote_email_subject} onChange={set("quote_email_subject")} />
        </div>
        <div className="grid gap-1.5 sm:col-span-2 lg:col-span-4">
          <Label htmlFor="q-mail-body">Quote email: message (your signature is added below it)</Label>
          <Textarea id="q-mail-body" rows={10} value={f.quote_email_body} onChange={set("quote_email_body")} />
          <p className="text-xs text-muted-foreground">
            Filled in for each quote:{" "}
            {QUOTE_EMAIL_FIELDS.map((x, i) => (
              <span key={x.key}>
                {i > 0 && ", "}
                <code className="rounded bg-muted px-1">{`{${x.key}}`}</code> {x.meaning}
              </span>
            ))}
            . The quote PDF is attached.
          </p>
        </div>
        <div className="sm:col-span-2 lg:col-span-4">
          <Button pending={pending} onClick={() => run(() => saveQuoteSettings(f), "Quote settings saved")}>
            Save
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

interface UserRow {
  id: number;
  name: string;
  email: string;
  role: "admin" | "sales";
  isActive: boolean;
  /** null = the role's default apps */
  apps: string[] | null;
  /** Which sales records they see: their own deals, or everyone's. */
  dataScope: "own" | "all";
  /** Journals, chart of accounts, reconciliation, VAT filing and the lock date in Accounts. */
  isAccountant: boolean;
  /** Founder: also opens the Strategy app (Zeronix install only). */
  isFounder: boolean;
  jobTitle: string;
}

/** Which apps one user can open: the role's defaults, or a list the admin picks. Admins always see every app. */
function UserApps({ user, disabled, run, founderSwitch }: { user: UserRow; disabled: boolean; run: ReturnType<typeof useAction>[1]; founderSwitch: boolean }) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState(user.apps !== null);
  const [picked, setPicked] = useState<string[]>(user.apps ?? allowedApps({ role: user.role }));
  const [accountant, setAccountant] = useState(user.isAccountant);
  const [founder, setFounder] = useState(user.isFounder);
  if (user.role === "admin") return <span className="text-sm text-muted-foreground">All apps</span>;
  const count =
    (user.apps === null ? "Role defaults" : `${user.apps.length} app${user.apps.length === 1 ? "" : "s"}`) + (user.isAccountant ? " · Accountant" : "") + (founderSwitch && user.isFounder ? " · Founder" : "");
  const toggle = (key: string, on: boolean) => setPicked(on ? [...picked, key] : picked.filter((k) => k !== key));
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button variant="outline" size="sm" disabled={disabled} />}>
        <LayoutGrid /> {count}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64">
        <label className="flex items-center gap-2 text-sm font-medium">
          <Checkbox checked={!custom} onCheckedChange={(v) => setCustom(!v)} /> Use role defaults
        </label>
        <div className="grid gap-1.5 border-t pt-2">
          {GRANTABLE_APPS.map((a) => (
            <label key={a.key} className="flex items-center gap-2 text-sm aria-disabled:opacity-50" aria-disabled={!custom}>
              <Checkbox
                disabled={!custom}
                checked={custom ? picked.includes(a.key) : allowedApps({ role: user.role }).includes(a.key)}
                onCheckedChange={(v) => toggle(a.key, !!v)}
              />
              {a.label}
              {(a as AppDef).status === "soon" && <span className="text-xs text-muted-foreground">(coming soon)</span>}
            </label>
          ))}
        </div>
        {(() => {
          const hasAccounts = custom ? picked.includes("accounts") : allowedApps({ role: user.role }).includes("accounts");
          return (
            <label
              className="flex items-start gap-2 border-t pt-2 text-sm aria-disabled:opacity-50"
              aria-disabled={!hasAccounts}
              title="Journals, chart of accounts, bank reconciliation, VAT returns and the lock date. Needs the Accounts app."
            >
              <Checkbox className="mt-0.5" disabled={!hasAccounts} checked={hasAccounts && accountant} onCheckedChange={(v) => setAccountant(!!v)} />
              <span className="grid leading-tight">
                Accountant
                <span className="text-xs text-muted-foreground">Journals, reconciliation, VAT filing, lock date</span>
              </span>
            </label>
          );
        })()}
        {founderSwitch && (
          <label className="flex items-start gap-2 border-t pt-2 text-sm" title="Opens the Strategy app: the founders' plan, owners, progress and the business pulse. Nothing else changes.">
            <Checkbox className="mt-0.5" checked={founder} onCheckedChange={(v) => setFounder(!!v)} />
            <span className="grid leading-tight">
              Founder
              <span className="text-xs text-muted-foreground">Opens Strategy: the plan and how the business is doing</span>
            </span>
          </label>
        )}
        <Button
          size="sm"
          onClick={() => {
            const hasAccounts = custom ? picked.includes("accounts") : allowedApps({ role: user.role }).includes("accounts");
            run(() => updateUser(user.id, { apps: custom ? picked : null, isAccountant: hasAccounts && accountant, ...(founderSwitch ? { isFounder: founder } : {}) }), "Apps saved");
            setOpen(false);
          }}
        >
          Save
        </Button>
      </PopoverContent>
    </Popover>
  );
}

/** What the Users table says about someone's day: green dot when punched in. */
export interface TodayInfo {
  punchedIn: boolean;
  label: string;
}

export function AdminUsers({ users, meId, today, founderSwitch }: { users: UserRow[]; meId: number; today: Record<number, TodayInfo>; founderSwitch: boolean }) {
  const [pending, run] = useAction();

  return (
    <div className="grid gap-3">
      <PageToolbar title="Users" meta={`${users.filter((u) => u.isActive).length} active · ${users.length} in total`}>
        <AddUserDialog run={run} pending={pending} founderSwitch={founderSwitch} />
      </PageToolbar>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <Table cards>
          <TableHeader>
            <TableRow className="text-xs">
              <TableHead>Person</TableHead>
              <TableHead className="hidden sm:table-cell">Today</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="hidden md:table-cell">Apps</TableHead>
              <TableHead className="hidden md:table-cell" title="Which sales records they see">
                Data
              </TableHead>
              <TableHead className="hidden md:table-cell">Status</TableHead>
              <TableHead className="w-24 text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((u) => {
              const t = today[u.id];
              return (
                <TableRow key={u.id} className={u.isActive ? "" : "opacity-60"}>
                  <TableCell className="py-1.5">
                    <Link href={`/admin/users/${u.id}`} className="group flex min-w-0 items-center gap-2.5">
                      <UserAvatar name={u.name} size={28} />
                      <span className="grid min-w-0 leading-tight">
                        <span className="truncate font-medium group-hover:underline">
                          {u.name} {u.id === meId && <span className="text-xs font-normal text-muted-foreground">(you)</span>}
                        </span>
                        <span className="truncate text-xs text-muted-foreground">{[u.jobTitle, u.email].filter(Boolean).join(" · ")}</span>
                      </span>
                    </Link>
                  </TableCell>
                  <TableCell className="hidden py-1.5 text-xs whitespace-nowrap sm:table-cell">
                    {t ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span className={`size-2 rounded-full ${t.punchedIn ? "bg-emerald-500" : "bg-muted-foreground/40"}`} aria-hidden />
                        {t.label}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell className="py-1.5">
                    <NativeSelect
                      size="sm"
                      value={u.role}
                      disabled={u.id === meId || pending}
                      aria-label={`Role of ${u.name}`}
                      onChange={(e) => run(() => updateUser(u.id, { role: e.target.value as "admin" | "sales" }), "Role updated")}
                    >
                      <NativeSelectOption value="sales">Sales</NativeSelectOption>
                      <NativeSelectOption value="admin">Admin</NativeSelectOption>
                    </NativeSelect>
                  </TableCell>
                  <TableCell className="hidden py-1.5 md:table-cell">
                    <UserApps key={`${u.id}-${u.role}-${u.apps?.join(",") ?? "-"}-${u.isAccountant}-${u.isFounder}`} user={u} disabled={pending} run={run} founderSwitch={founderSwitch} />
                  </TableCell>
                  <TableCell className="hidden py-1.5 md:table-cell">
                    {u.role === "admin" ? (
                      <span className="text-sm text-muted-foreground">All data</span>
                    ) : (
                      <NativeSelect
                        size="sm"
                        value={u.dataScope}
                        disabled={pending}
                        aria-label={`Which sales records ${u.name} sees`}
                        title="Own deals: only deals they are assigned to (and their quotes, orders, invoices). All data: everyone's, like a sales manager."
                        onChange={(e) => run(() => updateUser(u.id, { dataScope: e.target.value as "own" | "all" }), "Data access saved")}
                      >
                        <NativeSelectOption value="own">Own deals</NativeSelectOption>
                        <NativeSelectOption value="all">All data</NativeSelectOption>
                      </NativeSelect>
                    )}
                  </TableCell>
                  <TableCell className="hidden py-1.5 md:table-cell">
                    <Badge variant={u.isActive ? "secondary" : "outline"}>{u.isActive ? "Active" : "Disabled"}</Badge>
                  </TableCell>
                  <TableCell className="py-1.5 text-right whitespace-nowrap">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      pending={pending}
                      aria-label={`Reset password for ${u.name}`}
                      title="Reset password"
                      onClick={() => {
                        const pw = prompt(`New password for ${u.name} (min 8 characters)`);
                        if (pw) run(() => updateUser(u.id, { password: pw }), "Password changed");
                      }}
                    >
                      <KeyRound />
                    </Button>
                    {u.id !== meId && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        pending={pending}
                        aria-label={u.isActive ? `Disable ${u.name}` : `Enable ${u.name}`}
                        title={u.isActive ? "Disable" : "Enable"}
                        onClick={() => run(() => updateUser(u.id, { isActive: !u.isActive }), u.isActive ? "User disabled" : "User enabled")}
                      >
                        {u.isActive ? <UserX /> : <UserCheck />}
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>
      <p className="text-xs text-muted-foreground">
        Admins see every app and all data, and manage users and settings. For sales users, pick which apps they can open and their data:
        <strong className="font-medium"> Own deals</strong> shows only the deals they are assigned to (with their quotes, orders and invoices);
        <strong className="font-medium"> All data</strong> shows everyone&apos;s, like a sales manager. Put several people on a deal to share it. Click a person for
        their attendance.
      </p>
    </div>
  );
}

function AddUserDialog({ run, pending, founderSwitch }: { run: ReturnType<typeof useAction>[1]; pending: boolean; founderSwitch: boolean }) {
  const [open, setOpen] = useState(false);
  const blank = { name: "", email: "", password: "", role: "sales" as "admin" | "sales", salary: "", isFounder: false };
  const [form, setForm] = useState(blank);
  const valid = !!form.name && !!form.email && form.password.length >= 8;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button variant="outline" size="icon-sm" aria-label="Add a user" title="Add a user" />}>
        <Plus />
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add a user</DialogTitle>
          <DialogDescription>They sign in with this email and password. Sales users get the sales apps by default.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            run(async () => {
              await createUser({ ...form, salary: Number(form.salary) || 0, isFounder: founderSwitch && form.role === "sales" && form.isFounder });
              setForm(blank);
              setOpen(false);
            }, "User created");
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="nu-name">Name</Label>
            <Input id="nu-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="nu-email">Email</Label>
            <Input id="nu-email" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
          </div>
          <div className="grid grid-cols-[1fr_8rem] gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="nu-pw">Password</Label>
              <Input
                id="nu-pw"
                type="password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                placeholder="min 8 characters"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="nu-role">Role</Label>
              <NativeSelect id="nu-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as "admin" | "sales" })}>
                <NativeSelectOption value="sales">Sales</NativeSelectOption>
                <NativeSelectOption value="admin">Admin</NativeSelectOption>
              </NativeSelect>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="nu-salary">Monthly salary (AED)</Label>
            <Input
              id="nu-salary"
              inputMode="decimal"
              value={form.salary}
              onChange={(e) => setForm({ ...form, salary: e.target.value.replace(/[^\d.]/g, "") })}
              placeholder="Used for payslips in Accounts › Payroll. Leave empty if not paid by the company."
            />
          </div>
          {founderSwitch && form.role === "sales" && (
            <label className="flex items-start gap-2 text-sm">
              <Checkbox className="mt-0.5" checked={form.isFounder} onCheckedChange={(v) => setForm({ ...form, isFounder: !!v })} />
              <span className="grid leading-tight">
                Founder
                <span className="text-xs text-muted-foreground">Also opens Strategy: the founders&apos; plan and how the business is doing. Admins always have it.</span>
              </span>
            </label>
          )}
          <DialogFooter>
            <Button type="submit" pending={pending} disabled={!valid}>
              <UserPlus /> Add user
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Punch in by 10:15 for a full day" from the start time and the grace typed. */
function graceHint(start: string, grace: string): string {
  const [h, m] = start.split(":").map(Number);
  const g = Number(grace);
  if (!Number.isFinite(h) || !Number.isFinite(m) || !Number.isInteger(g) || g < 0 || g > 120) return "0 to 120 minutes";
  const t = h * 60 + m + g;
  const hm = `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
  return g ? `Punch in by ${hm} for a full day` : "No grace: late right after the start";
}

/** Punch in / out rules: when work starts and ends, the fixed break, and weekly off days. */
export function WorkHoursSettings({
  settings,
}: {
  settings: { work_start: string; work_end: string; work_break_start: string; work_break_end: string; work_off_days: string; work_grace_minutes: string };
}) {
  const [grace, setGrace] = useState(settings.work_grace_minutes);
  const [f, setF] = useState({
    work_start: settings.work_start,
    work_end: settings.work_end,
    work_break_start: settings.work_break_start,
    work_break_end: settings.work_break_end,
  });
  const [off, setOff] = useState<number[]>(
    settings.work_off_days.trim() ? settings.work_off_days.split(",").map(Number).filter((n) => n >= 0 && n <= 6) : [],
  );
  const [pending, run] = useAction();
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const fields: [keyof typeof f, string][] = [
    ["work_start", "Work starts"],
    ["work_end", "Work ends"],
    ["work_break_start", "Break starts"],
    ["work_break_end", "Break ends"],
  ];
  return (
    <Card>
      <CardHeader>
        <CardTitle>Work hours</CardTitle>
        <CardDescription>
          Everyone punches in before using the portal. Punching in after the start plus the grace, or out before the end
          (outside the break), asks for a reason and marks the day late. UAE time, 24-hour.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        <div className="grid max-w-3xl gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {fields.map(([k, label]) => (
            <div key={k} className="grid gap-1.5">
              <Label htmlFor={`wh-${k}`}>{label}</Label>
              <Input id={`wh-${k}`} type="time" value={f[k]} onChange={set(k)} />
            </div>
          ))}
        </div>
        <div className="grid max-w-md gap-1.5">
          <Label htmlFor="wh-grace">Grace for punching in (minutes)</Label>
          <div className="flex items-center gap-2">
            <Input id="wh-grace" type="number" inputMode="numeric" min={0} max={120} step={1} className="w-24 text-right" value={grace} onChange={(e) => setGrace(e.target.value)} />
            <span className="text-xs text-muted-foreground">{graceHint(f.work_start, grace)}</span>
          </div>
        </div>
        <div className="grid gap-1.5">
          <Label>Weekly off days</Label>
          <div className="flex flex-wrap gap-3">
            {WEEK.map((d, i) => (
              <label key={d} className="flex items-center gap-1.5 text-sm">
                <Checkbox
                  checked={off.includes(i)}
                  onCheckedChange={(c) => setOff(c ? [...off, i] : off.filter((x) => x !== i))}
                />
                {d}
              </label>
            ))}
          </div>
        </div>
        <div>
          <Button pending={pending} onClick={() => run(() => saveWorkHours({ ...f, work_off_days: off, work_grace_minutes: Number(grace) }), "Work hours saved")}>
            Save
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
