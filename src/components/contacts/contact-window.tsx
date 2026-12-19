"use client";

import { AlertTriangle, Save, UserCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { contactForm, saveContact, takeContact, type ContactForm, type SavedContact } from "@/app/(app)/contacts/actions";
import { termsWith, useCompany } from "@/components/app/company-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { countryChoices, termsOf } from "@/lib/contacts/country";
import type { Similar } from "@/lib/contacts/fields";
import { termsLabel } from "@/lib/invoicing";
import { isPaperLang, PAPER_LANGS } from "@/lib/paper-words";
import { errorText } from "@/lib/user-error";

export type Role = "customer" | "supplier";

const BLANK = { name: "", nameAr: "", paperLang: "", taxNumber: "", registrationNo: "", country: "", street: "", area: "", city: "", region: "", postcode: "", phone: "", email: "", website: "", industry: "", source: "", notes: "" };
type Text = typeof BLANK;
const TEXT_KEYS = Object.keys(BLANK) as (keyof Text)[];

interface Form {
  text: Text;
  customer: boolean;
  customerTerms: string;
  creditLimit: string;
  supplier: boolean;
  supplierTerms: string;
  bankName: string;
  iban: string;
}

const fromSaved = (c: ContactForm): Form => ({
  text: Object.fromEntries(TEXT_KEYS.map((k) => [k, c[k]])) as Text,
  customer: !!c.customer,
  customerTerms: String(c.customer?.termsDays ?? ""),
  creditLimit: String(c.customer?.creditLimit ?? ""),
  supplier: !!c.supplier,
  supplierTerms: String(c.supplier?.termsDays ?? ""),
  bankName: c.supplier?.bankName ?? "",
  iban: c.supplier?.iban ?? "",
});

/**
 * The one window that adds or changes a contact, wherever it is opened from: a list, a document, the picker. Give it an
 * `id` to change one; without it a new one is added as `role` (left out: a prospect). A contact that looks like one we
 * have is shown before saving, with the choice to use that one.
 */
export function ContactWindow({ open, onClose, id, role, name = "", onSaved }: { open: boolean; onClose: () => void; id?: number; role?: Role; name?: string; onSaved?: (c: SavedContact) => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      {/* made anew each time it opens, so nothing of the last contact stays behind */}
      {open && <Body key={id ?? "new"} id={id} role={role} name={name} onClose={onClose} onSaved={onSaved} />}
    </Dialog>
  );
}

function Body({ id, role, name, onClose, onSaved }: { id?: number; role?: Role; name: string; onClose: () => void; onSaved?: (c: SavedContact) => void }) {
  const { book, lists, rights, customerTerms, supplierTerms } = useCompany();
  const router = useRouter();
  const uid = useId();
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState<ContactForm | null>(null);
  const [f, setF] = useState<Form | null>(
    id ? null : { text: { ...BLANK, name, country: book.country }, customer: role === "customer", customerTerms: "", creditLimit: "", supplier: role === "supplier", supplierTerms: "", bankName: "", iban: "" },
  );
  const [similar, setSimilar] = useState<Similar[] | null>(null);

  useEffect(() => {
    if (!id) return;
    let live = true;
    contactForm(id).then(
      (c) => {
        if (!live) return;
        setSaved(c);
        setF(fromSaved(c));
      },
      (e) => {
        toast.error(errorText(e));
        onClose();
      },
    );
    return () => {
      live = false;
    };
    // read once when the window opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const may = (r: (typeof rights)[number]) => rights.includes(r);
  const title = id ? `Edit ${saved?.name ?? ""}` : role === "customer" ? "New customer" : role === "supplier" ? "New supplier" : "New contact";
  if (!f)
    return (
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Edit contact</DialogTitle>
          <DialogDescription>Opening…</DialogDescription>
        </DialogHeader>
        <Skeleton className="h-96" />
      </DialogContent>
    );

  const w = termsOf(f.text.country);
  const set = (k: keyof Text) => (e: { target: { value: string } }) => setF({ ...f, text: { ...f.text, [k]: e.target.value } });
  const field = (k: keyof Text, label: string, o: { className?: string; placeholder?: string; type?: string; dir?: string; max?: number; hint?: string | null } = {}) => (
    <div className={`grid content-start gap-1 ${o.className ?? ""}`}>
      <Label htmlFor={`${uid}-${k}`} className="text-xs">
        {label}
      </Label>
      <Input id={`${uid}-${k}`} type={o.type} dir={o.dir} value={f.text[k]} onChange={set(k)} maxLength={o.max ?? 200} placeholder={o.placeholder} autoFocus={k === "name" && !id} autoComplete="off" aria-invalid={o.hint ? true : undefined} />
      {o.hint && <span className="text-xs text-danger-fg">{o.hint}</span>}
    </div>
  );
  const pick = (k: keyof Text, label: string, options: readonly { value: string; label: string }[], empty: string | null) => (
    <div className="grid content-start gap-1">
      <Label htmlFor={`${uid}-${k}`} className="text-xs">
        {label}
      </Label>
      <NativeSelect id={`${uid}-${k}`} className="w-full" value={f.text[k]} onChange={set(k)}>
        {empty !== null && <NativeSelectOption value="">{empty}</NativeSelectOption>}
        {/* a value from an older list is kept, not lost */}
        {f.text[k] && !options.some((o) => o.value === f.text[k]) && <NativeSelectOption value={f.text[k]}>{f.text[k]}</NativeSelectOption>}
        {options.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
  const same = (xs: readonly string[]) => xs.map((x) => ({ value: x, label: x }));
  const terms = (key: "customerTerms" | "supplierTerms", label: string, usual: number) => (
    <div className="grid content-start gap-1">
      <Label htmlFor={`${uid}-${key}`} className="text-xs">
        {label}
      </Label>
      <NativeSelect id={`${uid}-${key}`} className="w-full" value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })}>
        <NativeSelectOption value="">Usual ({termsLabel(usual)})</NativeSelectOption>
        {termsWith(lists.terms, f[key] ? Number(f[key]) : undefined).map((t) => (
          <NativeSelectOption key={t} value={String(t)}>
            {termsLabel(t)}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
  const limit = f.creditLimit.trim() ? Number(f.creditLimit.replace(/,/g, "")) : null;
  const numberHint = f.text.taxNumber.trim() ? w.taxIdProblem(f.text.taxNumber) : null;
  const can = f.text.name.trim().length >= 2 && !numberHint && (limit === null || (Number.isFinite(limit) && limit >= 0));
  // a role the person may not give or change is shown, greyed out, and not sent
  const mayCustomer = may(saved?.customer ? "customers.edit" : "customers.make");
  const maySupplier = may(saved?.supplier ? "suppliers.edit" : "suppliers.make");
  const days = (v: string) => (v === "" ? null : Number(v));

  const done = (c: SavedContact, words: string) => {
    toast.success(words);
    onClose();
    if (onSaved) onSaved(c);
    router.refresh();
  };
  const save = (anyway = false) =>
    start(async () => {
      try {
        const r = await saveContact({
          id,
          contact: { ...f.text, paperLang: isPaperLang(f.text.paperLang) ? f.text.paperLang : "" },
          customer: mayCustomer ? (f.customer ? { termsDays: days(f.customerTerms), creditLimit: limit } : null) : undefined,
          supplier: maySupplier ? (f.supplier ? { termsDays: days(f.supplierTerms), bankName: f.bankName, iban: f.iban } : null) : undefined,
          anyway,
        });
        if ("similar" in r) setSimilar(r.similar);
        else done(r.saved, id ? "Saved" : `${r.saved.name} added`);
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  const take = (s: Similar) =>
    start(async () => {
      try {
        done(role ? await takeContact(s.id, role) : { id: s.id, name: s.name, supplierTerms: null }, `Using ${s.name}`);
      } catch (e) {
        toast.error(errorText(e));
      }
    });

  return (
    <DialogContent className="flex max-h-[92svh] flex-col gap-3 sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle className="truncate">{title}</DialogTitle>
        <DialogDescription>One record for everything: sales, purchases and the books all use it.</DialogDescription>
      </DialogHeader>
      <form
        id={`${uid}-form`}
        className="-mx-1 grid min-h-0 flex-1 content-start gap-3 overflow-y-auto px-1 pb-1"
        onSubmit={(e) => {
          e.preventDefault();
          // the picker may stand inside another form: this save is not that one's
          e.stopPropagation();
          if (can && !pending) save();
        }}
      >
        <div className="grid gap-x-3 gap-y-2 sm:grid-cols-6">
          {field("name", "Legal name", { className: "sm:col-span-4", placeholder: "As on the tax invoice" })}
          {field("nameAr", "Arabic name", { className: "sm:col-span-2", dir: "rtl", placeholder: "الاسم القانوني" })}
          <div className="sm:col-span-2">
            {pick(
              "country",
              "Country",
              countryChoices(book.country).map((c) => ({ value: c.code, label: c.name })),
              f.text.country ? null : "Abroad, not known",
            )}
          </div>
          {field("taxNumber", w.taxId, { className: "sm:col-span-2", max: 30, placeholder: "If VAT registered", hint: numberHint })}
          {field("registrationNo", w.registration, { className: "sm:col-span-2", max: 60 })}
          {field("phone", "Phone", { className: "sm:col-span-2", max: 60, type: "tel" })}
          {field("email", "Email for invoices and payments", { className: "sm:col-span-4", type: "email" })}
          <div className="sm:col-span-2">{pick("paperLang", "Their papers in", PAPER_LANGS, "The usual language")}</div>
        </div>

        <fieldset className="grid gap-x-3 gap-y-2 sm:grid-cols-6">
          <legend className="mb-1.5 text-xs font-semibold text-heading">Address</legend>
          {field("street", "Office, building, street", { className: "sm:col-span-4", max: 500 })}
          {field("area", "Area", { className: "sm:col-span-2", max: 120 })}
          {field("city", "City", { className: "sm:col-span-2", max: 120 })}
          <div className="sm:col-span-2">{w.regions ? pick("region", w.region, same(w.regions), "Not set") : field("region", w.region, { max: 120 })}</div>
          {field("postcode", "Postcode or P.O. Box", { className: "sm:col-span-2", max: 20 })}
        </fieldset>

        <div className="grid gap-2 sm:grid-cols-2">
          <RoleBox on={f.customer} locked={!mayCustomer} onChange={(v) => setF({ ...f, customer: v })} title="Customer" hint="We sell to them">
            <div className="grid grid-cols-2 gap-2">
              {terms("customerTerms", "They pay within", customerTerms)}
              <div className="grid content-start gap-1">
                <Label htmlFor={`${uid}-limit`} className="text-xs">
                  Credit limit ({book.code})
                </Label>
                <Input id={`${uid}-limit`} inputMode="decimal" value={f.creditLimit} onChange={(e) => setF({ ...f, creditLimit: e.target.value })} placeholder="No limit" />
              </div>
            </div>
          </RoleBox>
          <RoleBox on={f.supplier} locked={!maySupplier} onChange={(v) => setF({ ...f, supplier: v })} title="Supplier" hint="We buy from them">
            <div className="grid grid-cols-2 gap-2">
              {terms("supplierTerms", "We pay within", supplierTerms)}
              <div className="grid content-start gap-1">
                <Label htmlFor={`${uid}-bank`} className="text-xs">
                  Their bank
                </Label>
                <Input id={`${uid}-bank`} value={f.bankName} onChange={(e) => setF({ ...f, bankName: e.target.value })} maxLength={120} />
              </div>
              <div className="col-span-2 grid content-start gap-1">
                <Label htmlFor={`${uid}-iban`} className="text-xs">
                  IBAN or account number
                </Label>
                <Input id={`${uid}-iban`} value={f.iban} onChange={(e) => setF({ ...f, iban: e.target.value })} maxLength={40} />
              </div>
            </div>
          </RoleBox>
        </div>

        <details className="group rounded-lg border px-3 py-2" open={!!id && [f.text.website, f.text.industry, f.text.source, f.text.notes].some(Boolean)}>
          <summary className="cursor-pointer text-xs font-semibold text-heading">More: industry, website, notes</summary>
          <div className="mt-2 grid gap-x-3 gap-y-2 sm:grid-cols-3">
            {pick("industry", "Industry", same(lists.customerIndustries), "Not sure")}
            {pick("source", "How they found us", same(lists.leadSources), "Not sure")}
            {field("website", "Website")}
            <div className="grid gap-1 sm:col-span-3">
              <Label htmlFor={`${uid}-notes`} className="text-xs">
                Notes
              </Label>
              <Textarea id={`${uid}-notes`} rows={2} value={f.text.notes} onChange={set("notes")} maxLength={4000} />
            </div>
          </div>
        </details>

        {!!saved?.issued.invoices && (
          <p className="rounded-md bg-info-subtle px-3 py-2 text-xs text-info-fg">
            {saved.issued.invoices === 1 ? "The invoice already issued keeps" : `The ${saved.issued.invoices} invoices already issued keep`} the name, address and tax number they went out with. New papers use what you save here.{" "}
            <Link href={`/contacts/${id}?tab=invoices`} className="font-medium underline" onClick={onClose}>
              See the invoices
            </Link>
          </p>
        )}
      </form>

      {similar && (
        <section className="grid gap-1.5 rounded-lg border bg-warning-subtle p-2.5" aria-label="Looks like one you have">
          <h3 className="flex items-center gap-1.5 text-sm font-medium text-warning-fg">
            <AlertTriangle className="size-4" /> {similar.length === 1 ? "You may already have this one" : "You may already have one of these"}
          </h3>
          <ul className="grid max-h-40 gap-1 overflow-y-auto">
            {similar.map((s) => (
              <li key={s.id} className="flex items-center gap-2 rounded-md bg-card px-2.5 py-1.5 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  <span className="font-medium">{s.name}</span> <span className="text-xs text-muted-foreground">{s.why}{!s.mine && s.owner ? ` · looked after by ${s.owner}` : ""}</span>
                </span>
                {s.isCustomer && <Badge variant="secondary">Customer</Badge>}
                {s.isSupplier && <Badge variant="secondary">Supplier</Badge>}
                {s.mine && !id && (
                  <Button type="button" size="xs" variant="outline" disabled={pending} onClick={() => take(s)}>
                    <UserCheck /> Use this one
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      <DialogFooter>
        {similar ? (
          <>
            <Button type="button" variant="ghost" size="sm" onClick={() => setSimilar(null)}>
              Back to the form
            </Button>
            <Button type="button" size="sm" pending={pending} onClick={() => save(true)}>
              <Save /> {id ? "Save anyway" : "Add anyway"}
            </Button>
          </>
        ) : (
          <Button type="submit" form={`${uid}-form`} size="sm" pending={pending} disabled={!can}>
            <Save /> {id ? "Save" : "Add"}
          </Button>
        )}
      </DialogFooter>
    </DialogContent>
  );
}

/** What the contact is to us: ticked, its own few fields open under it. */
function RoleBox({ on, locked, onChange, title, hint, children }: { on: boolean; locked: boolean; onChange: (v: boolean) => void; title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className={`grid content-start gap-2 rounded-lg border p-2.5 ${on ? "bg-card" : "bg-muted/30"}`}>
      <label className="flex items-center gap-2 text-sm font-medium">
        <Checkbox checked={on} disabled={locked} onCheckedChange={(v) => onChange(!!v)} /> {title}
        <span className="text-xs font-normal text-muted-foreground">{hint}</span>
      </label>
      {on && <fieldset disabled={locked}>{children}</fieldset>}
    </div>
  );
}

/** A button that opens the window: "New customer" in a list, "Edit details" on a contact. `goTo` opens the saved one there. */
export function ContactButton({ id, role, goTo, onSaved, defaultOpen = false, children, ...button }: { id?: number; role?: Role; goTo?: string; onSaved?: (c: SavedContact) => void; defaultOpen?: boolean } & Omit<React.ComponentProps<typeof Button>, "id" | "role" | "onClick">) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  return (
    <>
      <Button size="sm" {...button} onClick={() => setOpen(true)}>
        {children}
      </Button>
      <ContactWindow open={open} onClose={() => setOpen(false)} id={id} role={role} onSaved={onSaved ?? (goTo ? (c) => router.push(`${goTo}/${c.id}`) : undefined)} />
    </>
  );
}
