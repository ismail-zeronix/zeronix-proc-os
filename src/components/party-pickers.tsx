"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Pencil, Plus, Replace, Save, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { createCustomerFromAccounts } from "@/app/(app)/accounts/actions";
import { customerDetails, saveCustomerDetails } from "@/app/(app)/sales/customer-actions";
import { CountryPicker, PhoneInput, phoneOk, phoneText, phoneValue, type PhoneValue } from "@/components/phone-input";
import { Kbd } from "@/components/item-picker";
import { SupplierDialog } from "@/components/supplier-form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { HOME_COUNTRY } from "@/lib/countries";
import { EMIRATES } from "@/lib/sales";
import { errorText } from "@/lib/user-error";

/** A picked customer; the details come with a pick from the list (not from a saved document). */
export type PickedCustomer = { id: number; name: string; address?: string; trn?: string; phone?: string };

const blankCustomer = { name: "", country: HOME_COUNTRY as string, trn: "", address: "", emirate: "", email: "" };
type CustomerForm = typeof blankCustomer;

/** The boxes of a customer's billing details, the same in New customer and Edit customer. */
function CustomerFields({ prefix, f, setF, phone, setPhone, phoneRequired = true, followCountry }: { prefix: string; f: CustomerForm; setF: (f: CustomerForm) => void; phone: PhoneValue; setPhone: (p: PhoneValue) => void; phoneRequired?: boolean; /** The phone's code follows the country until someone picks it by hand. */ followCountry: boolean }) {
  const [phoneCountryPicked, setPhoneCountryPicked] = useState(!followCountry);
  const set = (k: keyof CustomerForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor={`${prefix}-name`}>Name</Label>
        <Input id={`${prefix}-name`} autoFocus value={f.name} onChange={set("name")} maxLength={200} placeholder="As on the tax invoice" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${prefix}-country`}>Country</Label>
        <CountryPicker
          id={`${prefix}-country`}
          value={f.country}
          onChange={(c) => {
            setF({ ...f, country: c });
            // the phone follows the country until someone picks its code by hand
            if (!phoneCountryPicked) setPhone({ ...phone, country: c });
          }}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${prefix}-phone`}>Phone / WhatsApp</Label>
        <PhoneInput
          id={`${prefix}-phone`}
          required={phoneRequired}
          value={phone}
          onChange={(v) => {
            if (v.country !== phone.country) setPhoneCountryPicked(true);
            setPhone(v);
          }}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${prefix}-email`}>Email</Label>
        <Input id={`${prefix}-email`} type="email" value={f.email} onChange={set("email")} maxLength={200} placeholder="Optional" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${prefix}-trn`}>TRN</Label>
        <Input id={`${prefix}-trn`} inputMode="numeric" value={f.trn} onChange={set("trn")} maxLength={30} placeholder="If VAT registered" />
      </div>
      {f.country === "AE" && (
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor={`${prefix}-emirate`}>Emirate</Label>
          <NativeSelect id={`${prefix}-emirate`} value={f.emirate} onChange={set("emirate")}>
            <NativeSelectOption value="">Not set</NativeSelectOption>
            {EMIRATES.filter((e) => e !== "Outside UAE").map((e) => (
              <NativeSelectOption key={e} value={e}>
                {e}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      )}
      <div className="grid gap-1.5 sm:col-span-2">
        <Label htmlFor={`${prefix}-addr`}>Billing address</Label>
        <Textarea id={`${prefix}-addr`} rows={2} value={f.address} onChange={set("address")} maxLength={500} placeholder="Printed on invoices" />
      </div>
    </div>
  );
}

/**
 * A customer added in Accounts, with no lead or deal. `onAdded` keeps the person on the form they are filling in;
 * without it the new customer's page opens under `goTo`.
 */
export function NewCustomerDialog({ onAdded, defaultOpen = false, goTo, trigger, initialName = "" }: { onAdded?: (c: PickedCustomer) => void; defaultOpen?: boolean; goTo?: string; trigger?: React.ReactElement; /** What the name starts with (the search typed in the customer list). */ initialName?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [pending, start] = useTransition();
  const [f, setF] = useState(blankCustomer);
  const [phone, setPhone] = useState<PhoneValue>(phoneValue("", HOME_COUNTRY));
  const reset = () => {
    setF({ ...blankCustomer, name: initialName });
    setPhone(phoneValue("", HOME_COUNTRY));
  };
  const uae = f.country === "AE";
  const save = () =>
    start(async () => {
      try {
        const c = await createCustomerFromAccounts({ ...f, emirate: uae ? f.emirate : "", phone: phoneText(phone) });
        toast.success(`${c.name} added`);
        setOpen(false);
        reset();
        if (onAdded) onAdded({ id: c.id, name: c.name, address: f.address, trn: f.trn, phone: phoneText(phone) });
        else {
          router.push(`${goTo ?? "/accounts/customers"}/${c.id}`);
          router.refresh();
        }
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  const can = f.name.trim().length >= 2 && phoneOk(phone);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) reset();
      }}
    >
      <DialogTrigger
        render={
          trigger ?? (
            <Button size="sm">
              <Building2 /> New customer
            </Button>
          )
        }
      />
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>New customer</DialogTitle>
          <DialogDescription>No lead or deal needed. It is the same company record CRM and Sales see. Name, country and phone are needed.</DialogDescription>
        </DialogHeader>
        <CustomerFields prefix="nc" f={f} setF={setF} phone={phone} setPhone={setPhone} followCountry />
        <DialogFooter>
          <Button data-dialog-save pending={pending} disabled={!can} onClick={save} title={can ? undefined : "Enter the name and a valid phone number"}>
            <Save /> Add customer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Corrects the customer's own record (name, TRN, address, phone, email) without leaving the document. One record for CRM,
 * Sales and Accounts, so the change shows everywhere.
 */
export function EditCustomerDialog({ id, open, onOpenChange, onSaved }: { id: number; open: boolean; onOpenChange: (o: boolean) => void; onSaved: (c: PickedCustomer) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit customer</DialogTitle>
          <DialogDescription>Changes the customer everywhere: CRM, quotes, orders and new invoices. Other invoices already issued keep their details.</DialogDescription>
        </DialogHeader>
        {/* mounted fresh on every open: always the details as they are now */}
        <EditCustomerBody
          id={id}
          onSaved={(c) => {
            onOpenChange(false);
            onSaved(c);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

/** Edit customer beside a customer's name on a page; the page shows the new details once saved. */
export function EditCustomerButton({ id, className }: { id: number; className?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="ghost" size="icon-xs" className={className} data-customer-edit="" onClick={() => setOpen(true)} aria-label="Edit customer" title="Edit customer: name, TRN, address, phone">
        <Pencil />
      </Button>
      <EditCustomerDialog id={id} open={open} onOpenChange={setOpen} onSaved={() => router.refresh()} />
    </>
  );
}

function EditCustomerBody({ id, onSaved }: { id: number; onSaved: (c: PickedCustomer) => void }) {
  const q = useQuery({ queryKey: ["customer-details", id], queryFn: () => customerDetails(id), staleTime: 0, gcTime: 0, refetchOnWindowFocus: false });
  if (q.error) return <p className="py-8 text-center text-sm text-red-600 dark:text-red-400">{errorText(q.error)}</p>;
  if (!q.data) return <p className="py-8 text-center text-sm text-muted-foreground">Loading the customer…</p>;
  return <EditCustomerForm id={id} saved={q.data} onSaved={onSaved} />;
}

function EditCustomerForm({ id, saved, onSaved }: { id: number; saved: Awaited<ReturnType<typeof customerDetails>>; onSaved: (c: PickedCustomer) => void }) {
  const queries = useQueryClient();
  const [pending, start] = useTransition();
  const { phone: savedPhone, ...rest } = saved;
  const [f, setF] = useState<CustomerForm>({ ...rest, country: rest.country || HOME_COUNTRY });
  const [first] = useState<PhoneValue>(() => phoneValue(savedPhone, rest.country || HOME_COUNTRY));
  const [phone, setPhone] = useState<PhoneValue>(first);
  const samePhone = phoneText(phone) === phoneText(first);
  const can = f.name.trim().length >= 2 && (samePhone || phoneOk(phone));
  const save = () =>
    start(async () => {
      try {
        const c = await saveCustomerDetails(id, { ...f, emirate: f.country === "AE" ? f.emirate : "", phone: samePhone ? savedPhone : phoneText(phone) });
        void queries.invalidateQueries({ queryKey: ["customer-picker"] });
        toast.success(`${c.name} saved`);
        onSaved(c);
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return (
    <>
      <CustomerFields prefix="ec" f={f} setF={setF} phone={phone} setPhone={setPhone} phoneRequired={!!savedPhone} followCountry={!savedPhone} />
      <DialogFooter>
        <Button data-dialog-save pending={pending} disabled={!can} onClick={save} title={can ? undefined : "Enter the name and a valid phone number"}>
          <Save /> Save customer
        </Button>
      </DialogFooter>
    </>
  );
}

type CustomerHit = { id: number; name: string; emirate: string; address: string; trn: string; phone: string };

/**
 * The customer of a form. Nothing picked: a box that opens the customer list as a window (click, Enter, or just start
 * typing). Picked: a card with the name, the address, the TRN and the phone, and Change. The same everywhere a customer
 * is picked. `address`: the form keeps its own copy of the address (an invoice prints it), edited in the card.
 */
export function CustomerPicker({
  id,
  value,
  onChange,
  onEdited,
  locked = false,
  canAdd = true,
  notFound = "No customer matches. Add them with New customer.",
  placeholder = "Search customers by name…",
  autoFocus = false,
  address,
  trn,
}: {
  id: string;
  value: PickedCustomer | null;
  onChange: (c: PickedCustomer | null) => void;
  /** After Edit on the card corrected the customer's record (offered also when the customer itself is locked). Left out: the pick takes the new details. */
  onEdited?: (c: PickedCustomer) => void;
  locked?: boolean;
  /** Offer New customer in the list. */
  canAdd?: boolean;
  /** Said when nothing matches. */
  notFound?: string;
  placeholder?: string;
  autoFocus?: boolean;
  /** The address the document prints, edited in the card. */
  address?: { value: string; onChange: (v: string) => void; label?: string };
  /** The customer's TRN as the form knows it; "" warns that none is saved. */
  trn?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  // the letter typed on the closed box starts the search
  const [seed, setSeed] = useState("");
  const show = (q = "") => {
    setSeed(q);
    setOpen(true);
  };
  const list = (
    <CustomerListDialog
      open={open}
      onOpenChange={setOpen}
      seed={seed}
      canAdd={canAdd}
      notFound={notFound}
      onPick={(c) => {
        setOpen(false);
        onChange(c);
      }}
    />
  );
  if (!value) {
    return (
      <>
        <button
          id={id}
          type="button"
          data-customer-picker=""
          autoFocus={autoFocus}
          onClick={() => show()}
          onKeyDown={(e) => {
            if (e.key.length === 1 && e.key !== " " && e.key !== "?" && !e.ctrlKey && !e.altKey && !e.metaKey) {
              e.preventDefault();
              show(e.key);
            }
          }}
          className="flex h-8 w-full min-w-0 items-center gap-2 rounded-lg border border-input bg-transparent px-2.5 text-left text-sm text-muted-foreground transition-colors outline-none hover:bg-muted/40 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
        >
          <Search className="size-4 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{placeholder}</span>
        </button>
        {list}
      </>
    );
  }
  const shownTrn = trn ?? value.trn;
  const shownAddress = address ? null : value.address;
  return (
    <div className="grid min-w-0 gap-1 rounded-lg border bg-muted/30 px-2.5 py-1.5 text-sm">
      <div className="flex min-w-0 items-start gap-2">
        <Building2 className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 font-medium break-words">{value.name}</span>
        {/* not a <button>: it also works on a saved document, whose boxes are switched off by their fieldset */}
        <Button variant="ghost" size="xs" className="-my-0.5 shrink-0 cursor-pointer" data-customer-edit="" nativeButton={false} render={<span />} onClick={() => setEditing(true)} title="Correct the name, TRN, address or phone">
          <Pencil /> Edit
        </Button>
        {!locked && (
          <Button id={id} type="button" variant="ghost" size="xs" className="-my-0.5 shrink-0" data-customer-picker="picked" onClick={() => show()} title="Pick another customer">
            <Replace /> Change
          </Button>
        )}
      </div>
      {address ? (
        <Textarea
          id={`${id}-addr`}
          aria-label={address.label ?? "Address on the document"}
          rows={1}
          value={address.value}
          onChange={(e) => address.onChange(e.target.value)}
          maxLength={500}
          placeholder="Address: a tax invoice needs it"
          className="min-h-0 resize-none border-transparent bg-transparent py-0 pr-1 pl-6 text-xs! text-muted-foreground shadow-none hover:border-input focus-visible:bg-background focus-visible:text-foreground dark:bg-transparent"
        />
      ) : (
        shownAddress && <p className="pl-6 text-xs whitespace-pre-line text-muted-foreground">{shownAddress}</p>
      )}
      {(shownTrn != null || value.phone) && (
        <p className="flex flex-wrap gap-x-3 pl-6 text-xs">
          {shownTrn ? <span className="text-muted-foreground">TRN {shownTrn}</span> : shownTrn === "" && trn != null ? <span className="text-amber-700 dark:text-amber-400">No TRN saved. Fine if they are not VAT registered.</span> : null}
          {value.phone && <span className="text-muted-foreground">{value.phone}</span>}
        </p>
      )}
      {list}
      <EditCustomerDialog id={value.id} open={editing} onOpenChange={setEditing} onSaved={onEdited ?? ((c) => onChange({ ...value, ...c }))} />
    </div>
  );
}

/** The customer list as a window: search by name, the full name, address, TRN and phone on each row; ↑↓ and Enter. */
function CustomerListDialog({ open, onOpenChange, seed, canAdd, notFound, onPick }: { open: boolean; onOpenChange: (o: boolean) => void; seed: string; canAdd: boolean; notFound: string; onPick: (c: PickedCustomer) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[6svh] flex max-h-[88svh] translate-y-0 flex-col gap-3 sm:max-w-3xl">
        {/* mounted fresh on every open: no search left over */}
        <CustomerListBody seed={seed} canAdd={canAdd} notFound={notFound} onPick={onPick} />
      </DialogContent>
    </Dialog>
  );
}

function CustomerListBody({ seed, canAdd, notFound, onPick }: { seed: string; canAdd: boolean; notFound: string; onPick: (c: PickedCustomer) => void }) {
  const [q, setQ] = useState(seed);
  const [debounced, setDebounced] = useState(seed.trim());
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);
  const searching = debounced.length >= 2;
  const hits = useQuery<{ companies: CustomerHit[] }>({
    queryKey: ["customer-picker", searching ? debounced : ""],
    queryFn: () => fetch(`/api/sales/search?kind=company&q=${encodeURIComponent(searching ? debounced : "")}`).then((r) => r.json()),
  });
  const rows = hits.data?.companies ?? [];
  const act = Math.min(active, Math.max(rows.length - 1, 0));
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-row="${act}"]`)?.scrollIntoView({ block: "nearest" });
  }, [act]);
  const pick = (c: CustomerHit) => onPick({ id: c.id, name: c.name, address: c.address || (c.emirate ? `${c.emirate}, United Arab Emirates` : ""), trn: c.trn, phone: c.phone });
  const onKey = (e: React.KeyboardEvent) => {
    // keys from the New customer window (a portal, but still a React child) are not for this list
    if (!e.currentTarget.contains(e.target as Node)) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive(Math.min(act + 1, Math.max(rows.length - 1, 0)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive(Math.max(act - 1, 0));
    } else if (e.key === "Enter" && rows[act]) {
      e.preventDefault();
      pick(rows[act]);
    }
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" onKeyDown={onKey}>
      <DialogHeader>
        <DialogTitle>Pick a customer</DialogTitle>
        <DialogDescription className="sr-only">Search by name. Arrow keys move, Enter picks.</DialogDescription>
      </DialogHeader>
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          autoFocus
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
          }}
          onFocus={(e) => {
            // the letter that opened the window stays, with the cursor after it
            const n = e.currentTarget.value.length;
            e.currentTarget.setSelectionRange(n, n);
          }}
          placeholder="Customer name…"
          autoComplete="off"
          aria-label="Search customers"
          role="combobox"
          aria-expanded
          aria-controls="customer-list"
          aria-activedescendant={rows[act] ? `customer-opt-${rows[act].id}` : undefined}
          className="pl-8"
        />
      </div>
      <div className="h-[min(56svh,26rem)] overflow-y-auto rounded-lg border">
        {!searching && rows.length > 0 && <p className="sticky top-0 z-10 border-b bg-muted/80 px-3 py-1 text-xs text-muted-foreground backdrop-blur">Recently quoted or invoiced</p>}
        <ul id="customer-list" ref={listRef} role="listbox" aria-label="Customers" className="divide-y">
          {rows.map((c, i) => (
            <li
              key={c.id}
              id={`customer-opt-${c.id}`}
              data-row={i}
              role="option"
              aria-selected={i === act}
              onMouseMove={() => setActive(i)}
              onClick={() => pick(c)}
              className={`grid cursor-pointer gap-0.5 px-3 py-2 ${i === act ? "bg-primary/10" : "hover:bg-muted/50"}`}
            >
              <div className="flex min-w-0 items-baseline gap-3">
                <span className="min-w-0 flex-1 font-medium break-words">{c.name}</span>
                {c.trn ? <span className="shrink-0 text-xs text-muted-foreground tabular-nums">TRN {c.trn}</span> : <span className="shrink-0 text-xs text-amber-700 dark:text-amber-400">No TRN</span>}
              </div>
              {c.address && <p className="line-clamp-2 text-xs whitespace-pre-line text-muted-foreground">{c.address}</p>}
              {(c.phone || c.emirate) && <p className="text-xs text-muted-foreground">{[c.phone, c.emirate].filter(Boolean).join(" · ")}</p>}
            </li>
          ))}
        </ul>
        {hits.isFetching && !hits.data && <p className="px-3 py-8 text-center text-sm text-muted-foreground">Loading customers…</p>}
        {hits.data && !rows.length && <p className="px-3 py-8 text-center text-sm text-muted-foreground">{searching ? notFound : q.trim() ? "Type at least 2 letters." : "Type the customer's name."}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span className="hidden flex-1 sm:inline">
          <Kbd>↑</Kbd> <Kbd>↓</Kbd> move · <Kbd>Enter</Kbd> pick · <Kbd>Esc</Kbd> close
        </span>
        {canAdd && (
          <NewCustomerDialog
            initialName={q.trim()}
            onAdded={onPick}
            trigger={
              <Button type="button" variant="outline" size="sm">
                <Plus /> New customer
              </Button>
            }
          />
        )}
      </div>
    </div>
  );
}

export type PickedSupplier = { id: number; name: string; termsDays: number };

/** A supplier added from Accounts: the shared supplier form (components/supplier-form.tsx). */
export function NewSupplierDialog({ onAdded, defaultOpen = false, goTo, trigger }: { onAdded?: (s: PickedSupplier) => void; defaultOpen?: boolean; goTo?: string; trigger?: React.ReactElement }) {
  return <SupplierDialog mode="accounts" onSaved={onAdded} defaultOpen={defaultOpen} goTo={goTo} trigger={trigger} />;
}
