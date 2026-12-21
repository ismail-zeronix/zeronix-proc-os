"use client";

import { DateField } from "@/components/date-field";
import { ImageUp, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { saveBrandImage } from "@/app/(app)/settings/actions";
import { PickOne } from "@/components/app/pick-one";
import { useSave } from "@/components/app/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { countryPack } from "@/lib/countries";
import { formatNumber } from "@/lib/doc-number-format";
import { PRESET_LABELS, PRESETS_LIST } from "@/lib/doc-style";
import { INDUSTRIES, industryByKey } from "@/lib/industries";
import { money, moneyWhole } from "@/lib/money";
import { fiscalYear, members, numberFormat, QUESTIONS, registered, startFeatures, startMoney, STEPS, TEAM_ROLES, wants, type SetupDraft, type SetupFacts, type SetupMember, type StepKey, type TeamRole } from "@/lib/onboarding/draft";
import { PAPER_LANGS, type PaperLang } from "@/lib/paper-words";
import { addDays, longDay } from "@/lib/quotation";
import { featureDef } from "@/modules";
import { roleDef, roleLabel } from "@/modules/roles";

export interface StepProps {
  d: SetupDraft;
  set: (p: Partial<SetupDraft>) => void;
  facts: SetupFacts;
  go: (step: number) => void;
  logo: string | null;
  logoDark: string | null;
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** A labelled field; two stand side by side where there is room. */
function Field({ id, label, hint, wide, children }: { id: string; label: string; hint?: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={`grid min-w-0 content-start gap-1 ${wide ? "sm:col-span-2" : ""}`}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

const Fields = ({ children }: { children: React.ReactNode }) => <div className="grid gap-3 sm:grid-cols-2">{children}</div>;

/** A large choice: what it means is written under it. */
function Choice({ on, title, hint, onPick }: { on: boolean; title: string; hint: string; onPick: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={`grid content-start gap-0.5 rounded-lg border bg-card px-3 py-2 text-start outline-none transition-colors hover:border-primary/60 focus-visible:ring-3 focus-visible:ring-ring/50 ${on ? "border-primary ring-2 ring-primary/30" : ""}`}
    >
      <span className="text-sm font-medium text-heading">{title}</span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </button>
  );
}

const Note = ({ children }: { children: React.ReactNode }) => <div className="rounded-lg border bg-surface-sunken px-3 py-2 text-sm">{children}</div>;

function Company({ d, set, facts }: StepProps) {
  const pack = countryPack(facts.country);
  const text = (k: "legalName" | "name" | "licence" | "phone" | "email" | "website", props: React.ComponentProps<typeof Input> = {}) => <Input id={`s-${k}`} value={d[k]} onChange={(e) => set({ [k]: e.target.value })} {...props} />;
  return (
    <>
      <Note>
        {pack.name}: amounts in {pack.currency} with {facts.currency.decimals} decimals, and the country&apos;s own VAT, accounts and papers. Wrong country? Tell us before you go on.
      </Note>
      <Fields>
        <Field id="s-legalName" label="Legal name" hint="As on your licence" wide>
          {text("legalName", { maxLength: 120, autoComplete: "organization" })}
        </Field>
        <Field id="s-legalNameAr" label="Legal name in Arabic (optional)" hint="Printed on papers that carry Arabic" wide>
          <Input id="s-legalNameAr" dir="rtl" lang="ar" maxLength={160} value={d.legalNameAr} onChange={(e) => set({ legalNameAr: e.target.value })} />
        </Field>
        <Field id="s-name" label="Short name" hint="Shown in the menu here">
          {text("name", { maxLength: 80 })}
        </Field>
        <Field id="s-licence" label={pack.companyIdLabel}>
          {text("licence", { maxLength: 60 })}
        </Field>
        <Field id="s-address" label="Address" wide>
          <Textarea id="s-address" rows={2} maxLength={300} value={d.address} onChange={(e) => set({ address: e.target.value })} />
        </Field>
        <Field id="s-addressAr" label="Address in Arabic (optional)" wide>
          <Textarea id="s-addressAr" dir="rtl" lang="ar" rows={2} maxLength={300} value={d.addressAr} onChange={(e) => set({ addressAr: e.target.value })} />
        </Field>
        <Field id="s-region" label={pack.regionLabel}>
          <NativeSelect id="s-region" className="w-full" value={d.region} onChange={(e) => set({ region: e.target.value })}>
            {pack.regions.map((r) => (
              <NativeSelectOption key={r.key} value={r.key}>
                {r.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field id="s-phone" label="Phone">
          {text("phone", { maxLength: 120, inputMode: "tel", placeholder: `${pack.phonePrefix} …` })}
        </Field>
        <Field id="s-email" label="Email on your papers">
          {text("email", { maxLength: 200, type: "email" })}
        </Field>
        <Field id="s-website" label="Website (optional)">
          {text("website", { maxLength: 200 })}
        </Field>
      </Fields>
    </>
  );
}

function Business({ d, set, facts }: StepProps) {
  const asked = QUESTIONS.filter((q) => facts.allowed.includes(q.key) && (q.key !== "serials" || wants(d, "stock", facts.allowed)));
  return (
    <>
      <div role="radiogroup" aria-label="What you do" className="grid gap-2 sm:grid-cols-2">
        {INDUSTRIES.map((i) => (
          // another business starts from its own usual answers
          <Choice key={i.key} on={d.industry === i.key} title={i.label} hint={i.hint} onPick={() => d.industry !== i.key && set({ industry: i.key, answers: {} })} />
        ))}
      </div>
      {d.industry && asked.length > 0 && (
        <div className="divide-y rounded-lg border bg-card">
          {asked.map((q) => (
            <div key={q.key} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="text-sm font-medium text-heading">{q.ask}</p>
                <p className="text-xs text-muted-foreground">{q.hint}</p>
              </div>
              <div className="shrink-0">
                <PickOne label={q.ask} value={wants(d, q.key, facts.allowed) ? "yes" : "no"} options={[["yes", "Yes"], ["no", "No"]] as const} onChange={(v) => set({ answers: { ...d.answers, [q.key]: v === "yes" } })} />
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function Months({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) {
  return (
    <NativeSelect id={id} className="w-full" value={value} onChange={(e) => onChange(e.target.value)}>
      {MONTHS.map((m, i) => (
        <NativeSelectOption key={m} value={String(i + 1)}>
          {m}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function Tax({ d, set, facts }: StepProps) {
  const pack = countryPack(facts.country);
  const limit = (n: number) => moneyWhole(n, facts.currency);
  return (
    <>
      <div role="radiogroup" aria-label="Registered for VAT" className="grid gap-2 sm:grid-cols-3">
        <Choice on={d.vat === "yes"} title="Registered for VAT" hint={`We have a ${pack.taxIdLabel}`} onPick={() => set({ vat: "yes" })} />
        <Choice on={d.vat === "no"} title="Not registered" hint="Invoices carry no VAT" onPick={() => set({ vat: "no" })} />
        <Choice on={d.vat === "unsure"} title="Not sure" hint="Show me the rule" onPick={() => set({ vat: "unsure" })} />
      </div>
      {d.vat === "unsure" && (
        <Note>
          In {pack.name} a company must register when its taxable sales pass {limit(pack.vatMustRegister)} in 12 months, and may register from {limit(pack.vatMayRegister)}. Until you have a {pack.taxIdLabel} you may not charge VAT, so you start without it. When you register, enter the day in Settings › Tax and everything from that day carries VAT. Ask your accountant if you are near the limit.
        </Note>
      )}
      {d.vat === "no" && <Note>The VAT your suppliers charge becomes part of what things cost you. When you register, enter the day in Settings › Tax.</Note>}
      <Fields>
        {registered(d) && (
          <>
            <Field id="s-trn" label={pack.taxIdLabel} hint={pack.taxIdHint}>
              <Input id="s-trn" maxLength={30} value={d.trn} onChange={(e) => set({ trn: e.target.value })} />
            </Field>
            <Field id="s-vatFrom" label="Registered from" hint="The day on your VAT certificate">
              <DateField id="s-vatFrom" min={pack.vatSince} value={d.vatFrom} onChange={(e) => set({ vatFrom: e.target.value })} />
            </Field>
            <Field id="s-vatMonths" label="You file a VAT return">
              <NativeSelect id="s-vatMonths" className="w-full" value={d.vatMonths} onChange={(e) => set({ vatMonths: e.target.value as "1" | "3" })}>
                <NativeSelectOption value="3">Every 3 months</NativeSelectOption>
                <NativeSelectOption value="1">Every month</NativeSelectOption>
              </NativeSelect>
            </Field>
            {d.vatMonths === "3" && (
              <Field id="s-vatStart" label="A return period starts in" hint="The tax authority gave you this">
                <Months id="s-vatStart" value={d.vatStart} onChange={(vatStart) => set({ vatStart })} />
              </Field>
            )}
          </>
        )}
        {!facts.booksFrom && (
          <Field id="s-yearStart" label="Your financial year starts in" hint="It cannot change once the books hold entries">
            <Months id="s-yearStart" value={d.yearStart} onChange={(yearStart) => set({ yearStart })} />
          </Field>
        )}
      </Fields>
    </>
  );
}

function Start({ d, set, facts }: StepProps) {
  const { code } = facts.currency;
  if (facts.booksFrom) return <Note>Your books started on {longDay(facts.booksFrom)} and already hold papers, so this stays as it is.</Note>;
  const m = startMoney(d, facts.currency);
  const known = [m.bank, m.cash, m.capital, m.owner].every(Number.isFinite);
  const amount = (k: "bank" | "cash" | "capital", placeholder = "0") => <Input id={`s-${k}`} inputMode="decimal" className="text-end tabular-nums" placeholder={placeholder} value={d[k]} onChange={(e) => set({ [k]: e.target.value })} />;
  return (
    <>
      <div role="radiogroup" aria-label="Where you start" className="grid gap-2 sm:grid-cols-2">
        <Choice on={d.start === "new"} title="A new business" hint="No invoices or balances from before" onPick={() => set({ start: "new", ...(d.startDate > facts.today ? { startDate: facts.today } : {}) })} />
        <Choice on={d.start === "moving"} title="Moving from another system" hint="Zoho, Tally, QuickBooks, Excel or paper" onPick={() => set({ start: "moving" })} />
      </div>
      {d.start === "new" && (
        <>
          <Fields>
            <Field id="s-startDate" label="First day" hint="Everything from this day on is entered here" wide>
              <DateField id="s-startDate" max={facts.today} className="sm:w-1/2" value={d.startDate} onChange={(e) => set({ startDate: e.target.value })} />
            </Field>
            <Field id="s-bank" label={`In the bank that morning (${code})`}>
              {amount("bank")}
            </Field>
            <Field id="s-cash" label={`In cash that morning (${code})`}>
              {amount("cash")}
            </Field>
            <Field id="s-capital" label={`Of this, share capital (${code})`} hint="The capital on your licence that was paid in. Empty: all of it">
              {amount("capital", known ? String(m.bank + m.cash) : "0")}
            </Field>
          </Fields>
          {known && m.bank + m.cash > 0 && m.owner >= 0 && (
            <Note>
              Booked as {money(m.capital, facts.currency)} share capital
              {m.owner > 0 && ` and ${money(m.owner, facts.currency)} the owner put in and can take back`}.
            </Note>
          )}
        </>
      )}
      {d.start === "moving" && (
        <>
          <Field id="s-startDate" label="First day here" hint="The easiest day is the first of a month, or of a VAT period">
            <DateField id="s-startDate" max={addDays(facts.today, 31)} className="sm:w-1/2" value={d.startDate} onChange={(e) => set({ startDate: e.target.value })} />
          </Field>
          <Note>
            Papers from that day on are entered here. From before it you bring only the balances: your trial balance, unpaid invoices and bills{wants(d, "stock", facts.allowed) ? ", and what is on the shelf" : ""}. We show you where when you finish. Keep the old system to look things up.
          </Note>
        </>
      )}
    </>
  );
}

function Papers({ d, set, facts, logo, logoDark }: StepProps) {
  const number = (kind: "quote" | "invoice") => {
    const n = numberFormat(d, kind, facts);
    return Number.isInteger(n.next) && n.next > 0 ? `The first one: ${formatNumber(n, fiscalYear(d, facts.today), n.next)}` : undefined;
  };
  return (
    <>
      <div className="grid gap-2">
        <Picture kind="logo" label="Logo" src={logo} />
        {d.preset === "bold" && <Picture kind="logoDark" label="White logo, for the colour band" src={logoDark} dark />}
      </div>
      <Fields>
        <div className="grid content-start gap-1">
          <span className="text-sm leading-none font-medium">Design</span>
          <PickOne label="Design" value={d.preset} options={PRESETS_LIST.map((p) => [p, PRESET_LABELS[p].label] as const)} onChange={(preset) => set({ preset })} />
        </div>
        <Field id="s-color" label="Colour">
          <input id="s-color" type="color" value={d.color} onChange={(e) => set({ color: e.target.value })} className="h-8 w-16 cursor-pointer rounded-lg border bg-transparent p-0.5" />
        </Field>
        <Field id="s-lang" label="Language" hint="A customer can have their own" wide>
          <NativeSelect id="s-lang" className="w-full" value={d.lang} onChange={(e) => set({ lang: e.target.value as PaperLang })}>
            {PAPER_LANGS.map((l) => (
              <NativeSelectOption key={l.value} value={l.value}>
                {l.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        {(["quote", "invoice"] as const).map((kind) => (
          <Field key={kind} id={`s-${kind}Prefix`} label={kind === "quote" ? "Quote numbers" : "Invoice numbers"} hint={number(kind)}>
            <div className="flex gap-2">
              <Input id={`s-${kind}Prefix`} aria-label={`Letters in front of ${kind} numbers`} maxLength={12} className="w-24 shrink-0" value={d[`${kind}Prefix`]} onChange={(e) => set({ [`${kind}Prefix`]: e.target.value })} />
              <Input aria-label={`Next ${kind} number`} inputMode="numeric" maxLength={9} className="text-end tabular-nums" value={d[`${kind}Next`]} onChange={(e) => set({ [`${kind}Next`]: e.target.value.trim() })} />
            </div>
          </Field>
        ))}
        <p className="text-xs text-muted-foreground sm:col-span-2">Moving from another system? Carry on from your last invoice number, so there is no gap.</p>
        <Field id="s-bankName" label="Your bank" hint="Printed on invoices, so customers can pay">
          <Input id="s-bankName" maxLength={120} value={d.bankName} onChange={(e) => set({ bankName: e.target.value })} />
        </Field>
        <Field id="s-iban" label="IBAN">
          <Input id="s-iban" maxLength={40} value={d.iban} onChange={(e) => set({ iban: e.target.value })} />
        </Field>
        <Field id="s-accountNumber" label="Account number">
          <Input id="s-accountNumber" maxLength={60} value={d.accountNumber} onChange={(e) => set({ accountNumber: e.target.value })} />
        </Field>
        <Field id="s-swift" label="SWIFT code">
          <Input id="s-swift" maxLength={20} value={d.swift} onChange={(e) => set({ swift: e.target.value })} />
        </Field>
      </Fields>
    </>
  );
}

/** One picture: choosing it saves it, so the paper beside the form shows it at once. */
function Picture({ kind, label, src, dark }: { kind: "logo" | "logoDark"; label: string; src: string | null; dark?: boolean }) {
  const [pending, save] = useSave();
  const pick = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 400 * 1024) return void toast.error("That picture is over 400 KB. Use a smaller one.");
    const r = new FileReader();
    r.onload = () => save(() => saveBrandImage(kind, String(r.result)));
    r.readAsDataURL(file);
  };
  return (
    <div className="flex items-center gap-3 rounded-lg border bg-card p-2">
      <div className={`grid h-14 w-28 shrink-0 place-items-center rounded border ${dark ? "bg-[#0f1b26]" : "bg-muted"} ${pending ? "opacity-60" : ""}`}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- an uploaded picture from our own route
          <img src={src} alt={label} className="max-h-12 max-w-24 object-contain" />
        ) : (
          <span className={`text-xs ${dark ? "text-white/60" : "text-muted-foreground"}`}>None yet</span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-heading">{label}</p>
        <p className="text-xs text-muted-foreground">PNG, JPG or WebP, up to 400 KB</p>
      </div>
      <label className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-md border hover:bg-muted has-focus-visible:ring-3 has-focus-visible:ring-ring/50" title="Choose a picture">
        <ImageUp className="size-4" />
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-label={`Choose a picture: ${label}`}
          className="sr-only"
          onChange={(e) => {
            pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </label>
      {src && (
        <Button type="button" variant="ghost" size="icon-sm" pending={pending} aria-label={`Remove: ${label}`} title="Remove" onClick={() => save(() => saveBrandImage(kind, null))}>
          <Trash2 />
        </Button>
      )}
    </div>
  );
}

function Team({ d, set, facts }: StepProps) {
  const rows = d.team;
  const change = (i: number, p: Partial<SetupMember>) => set({ team: rows.map((m, n) => (n === i ? { ...m, ...p } : m)) });
  const full = facts.room != null && rows.length >= facts.room;
  return (
    <>
      {facts.room !== 0 && rows.length === 0 && <Note>Work alone? Leave this empty. You can invite people any time in Settings › People and roles.</Note>}
      {rows.map((m, i) => (
        <div key={i} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 rounded-lg border bg-card p-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_8rem_auto]">
          <Input aria-label={`Name, person ${i + 1}`} placeholder="Name" maxLength={80} value={m.name} onChange={(e) => change(i, { name: e.target.value })} />
          <Input aria-label={`Email, person ${i + 1}`} placeholder="Email" type="email" className="max-sm:col-span-2" maxLength={200} value={m.email} onChange={(e) => change(i, { email: e.target.value })} />
          <NativeSelect aria-label={`Role, person ${i + 1}`} className="w-full max-sm:col-span-2" value={m.role} onChange={(e) => change(i, { role: e.target.value as TeamRole })}>
            {TEAM_ROLES.map((r) => (
              <NativeSelectOption key={r} value={r}>
                {roleLabel(r)}
              </NativeSelectOption>
            ))}
          </NativeSelect>
          <Button type="button" variant="ghost" size="icon-sm" className="max-sm:col-start-2 max-sm:row-start-1" aria-label={`Remove person ${i + 1}`} onClick={() => set({ team: rows.filter((_, n) => n !== i) })}>
            <X />
          </Button>
          <p className="col-span-full text-xs text-muted-foreground">{roleDef(m.role).about}</p>
        </div>
      ))}
      <div className="flex items-center gap-3">
        <Button type="button" variant="outline" size="sm" disabled={full || rows.length >= 20} onClick={() => set({ team: [...rows, { name: "", email: "", role: "sales" }] })}>
          <Plus /> Add a person
        </Button>
        {facts.room != null && <span className="text-xs text-muted-foreground">{facts.room === 0 ? "Your package is for one person." : `Your package has room for ${facts.room} more.`}</span>}
      </div>
    </>
  );
}

function Finish({ d, facts, go, logo }: StepProps) {
  const pack = countryPack(facts.country);
  const m = startMoney(d, facts.currency);
  const invoice = numberFormat(d, "invoice", facts);
  const people = members(d);
  const features = startFeatures(d, facts.allowed).map((k) => featureDef(k).label);
  const rows: [StepKey, string][] = [
    ["company", [d.legalName, d.address.replace(/\s*\n\s*/g, ", "), pack.regions.find((r) => r.key === d.region)?.name].filter(Boolean).join(", ")],
    ["business", `${industryByKey(d.industry)?.label ?? "Not chosen"}. Switched on: ${features.join(", ") || "nothing extra"}`],
    ["tax", `${registered(d) ? `${pack.taxIdLabel} ${d.trn || "missing"}, registered from ${d.vatFrom ? longDay(d.vatFrom) : "…"}, a return every ${d.vatMonths === "1" ? "month" : "3 months"}` : "Not registered for VAT"}. Year starts in ${MONTHS[Number(d.yearStart) - 1]}`],
    [
      "start",
      facts.booksFrom
        ? `Books from ${longDay(facts.booksFrom)}`
        : `${d.start === "moving" ? "Moving from another system" : d.start === "new" ? "New business" : "Not chosen"}, books from ${d.startDate ? longDay(d.startDate) : "…"}${d.start === "new" && m.bank + m.cash > 0 ? `, with ${money(m.bank, facts.currency)} in the bank and ${money(m.cash, facts.currency)} in cash` : ""}`,
    ],
    ["papers", `${PRESET_LABELS[d.preset].label}, ${PAPER_LANGS.find((l) => l.value === d.lang)!.label}, ${logo ? "with your logo" : "no logo yet"}. First invoice ${Number.isInteger(invoice.next) ? formatNumber(invoice, fiscalYear(d, facts.today), invoice.next) : "…"}. ${d.bankName ? `Bank: ${d.bankName}` : "No bank details yet"}`],
    ["team", people.length ? people.map((p) => `${p.name || p.email} (${roleLabel(p.role)})`).join(", ") : "Only you for now"],
  ];
  return (
    <div className="divide-y rounded-lg border bg-card">
      {rows.map(([key, text]) => {
        const i = STEPS.findIndex((s) => s.key === key);
        return (
          <div key={key} className="flex items-start justify-between gap-3 px-3 py-2">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">{STEPS[i].label}</p>
              <p className="text-sm break-words">{text}</p>
            </div>
            <Button type="button" variant="ghost" size="xs" aria-label={`Change: ${STEPS[i].label}`} onClick={() => go(i)}>
              Change
            </Button>
          </div>
        );
      })}
      <p className="px-3 py-2 text-xs text-muted-foreground">The country, the currency and the financial year are fixed once the books hold entries. Everything else can be changed in Settings.</p>
    </div>
  );
}

export const STEP_VIEWS: Record<StepKey, (p: StepProps) => React.ReactNode> = { company: Company, business: Business, tax: Tax, start: Start, papers: Papers, team: Team, finish: Finish };
