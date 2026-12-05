"use client";

import { useQuery } from "@tanstack/react-query";
import { Building2, Plus, Save, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { createCustomerFromAccounts } from "@/app/(app)/accounts/actions";
import { CountryPicker, PhoneInput, phoneOk, phoneText, phoneValue, type PhoneValue } from "@/components/phone-input";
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

export type PickedCustomer = { id: number; name: string };

/**
 * A customer added in Accounts, with no lead or deal. `onAdded` keeps the person on the form they are filling in;
 * without it the new customer's page opens under `goTo`.
 */
export function NewCustomerDialog({ onAdded, defaultOpen = false, goTo, trigger }: { onAdded?: (c: PickedCustomer) => void; defaultOpen?: boolean; goTo?: string; trigger?: React.ReactElement }) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [pending, start] = useTransition();
  const blank = { name: "", country: HOME_COUNTRY as string, trn: "", address: "", emirate: "", email: "" };
  const [f, setF] = useState(blank);
  const [phone, setPhone] = useState<PhoneValue>(phoneValue("", HOME_COUNTRY));
  const [phoneCountryPicked, setPhoneCountryPicked] = useState(false);
  const set = (k: keyof typeof blank) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const reset = () => {
    setF(blank);
    setPhone(phoneValue("", HOME_COUNTRY));
    setPhoneCountryPicked(false);
  };
  const uae = f.country === "AE";
  const save = () =>
    start(async () => {
      try {
        const c = await createCustomerFromAccounts({ ...f, emirate: uae ? f.emirate : "", phone: phoneText(phone) });
        toast.success(`${c.name} added`);
        setOpen(false);
        reset();
        if (onAdded) onAdded({ id: c.id, name: c.name });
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
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5 sm:col-span-2">
            <Label htmlFor="nc-name">Name</Label>
            <Input id="nc-name" autoFocus value={f.name} onChange={set("name")} maxLength={200} placeholder="As on the tax invoice" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="nc-country">Country</Label>
            <CountryPicker
              id="nc-country"
              value={f.country}
              onChange={(c) => {
                setF({ ...f, country: c });
                // the phone follows the country until someone picks its code by hand
                if (!phoneCountryPicked) setPhone({ ...phone, country: c });
              }}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="nc-phone">Phone / WhatsApp</Label>
            <PhoneInput
              id="nc-phone"
              required
              value={phone}
              onChange={(v) => {
                if (v.country !== phone.country) setPhoneCountryPicked(true);
                setPhone(v);
              }}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="nc-email">Email</Label>
            <Input id="nc-email" type="email" value={f.email} onChange={set("email")} maxLength={200} placeholder="Optional" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="nc-trn">TRN</Label>
            <Input id="nc-trn" inputMode="numeric" value={f.trn} onChange={set("trn")} maxLength={30} placeholder="If VAT registered" />
          </div>
          {uae && (
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="nc-emirate">Emirate</Label>
              <NativeSelect id="nc-emirate" value={f.emirate} onChange={set("emirate")}>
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
            <Label htmlFor="nc-addr">Billing address</Label>
            <Textarea id="nc-addr" rows={2} value={f.address} onChange={set("address")} maxLength={500} placeholder="Printed on invoices" />
          </div>
        </div>
        <DialogFooter>
          <Button data-dialog-save pending={pending} disabled={!can} onClick={save} title={can ? undefined : "Enter the name and a valid phone number"}>
            <Save /> Add customer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Search for a customer by name, or add a new one without leaving the form. */
export function CustomerPicker({ id, value, onChange, locked = false }: { id: string; value: PickedCustomer | null; onChange: (c: PickedCustomer | null) => void; locked?: boolean }) {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);
  const hits = useQuery<{ companies: PickedCustomer[] }>({
    queryKey: ["customer-picker", debounced],
    queryFn: () => fetch(`/api/sales/search?kind=company&q=${encodeURIComponent(debounced)}`).then((r) => r.json()),
    enabled: !value && debounced.length >= 2,
  });
  if (value) {
    return (
      <div className="flex items-center gap-2 rounded-md border bg-muted/30 px-2.5 py-1.5 text-sm">
        <Building2 className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate font-medium" title={value.name}>
          {value.name}
        </span>
        {!locked && (
          <Button variant="ghost" size="icon-xs" aria-label="Pick another customer" onClick={() => onChange(null)}>
            <X />
          </Button>
        )}
      </div>
    );
  }
  return (
    <div className="grid gap-1">
      <div className="flex gap-1.5">
        <Input id={id} className="min-w-0 flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type the customer's name…" autoComplete="off" />
        <NewCustomerDialog
          onAdded={onChange}
          trigger={
            <Button type="button" variant="outline" size="icon" title="Add a new customer" aria-label="Add a new customer">
              <Plus />
            </Button>
          }
        />
      </div>
      {(hits.data?.companies ?? []).map((c) => (
        <button key={c.id} type="button" className="rounded-md px-3 py-1.5 text-left text-sm hover:bg-muted" onClick={() => onChange({ id: c.id, name: c.name })}>
          {c.name}
        </button>
      ))}
      {debounced.length >= 2 && hits.data && !hits.data.companies.length && <p className="px-1 text-xs text-muted-foreground">Not found. Use + to add them.</p>}
    </div>
  );
}

export type PickedSupplier = { id: number; name: string; termsDays: number };

/** A supplier added from Accounts: the shared supplier form (components/supplier-form.tsx). */
export function NewSupplierDialog({ onAdded, defaultOpen = false, goTo, trigger }: { onAdded?: (s: PickedSupplier) => void; defaultOpen?: boolean; goTo?: string; trigger?: React.ReactElement }) {
  return <SupplierDialog mode="accounts" onSaved={onAdded} defaultOpen={defaultOpen} goTo={goTo} trigger={trigger} />;
}
