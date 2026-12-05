"use client";

import { Pencil, Save, Truck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveSupplierFromAccounts, supplierForEdit } from "@/app/(app)/accounts/purchase-actions";
import { saveSupplier, supplierForEditProc } from "@/app/(app)/procurement/suppliers/actions";
import { CountryPicker, PhoneInput, phoneOk, phoneText, phoneValue, type PhoneValue } from "@/components/phone-input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { HOME_COUNTRY } from "@/lib/countries";
import { CURRENCIES } from "@/lib/currency";
import { TERMS_OPTIONS } from "@/lib/invoicing";
import { SUPPLIER_TYPES, supplierType } from "@/lib/supplier-types";
import { errorText } from "@/lib/user-error";

/**
 * The one supplier form, in Accounts and in Procurement: who they are, how to reach them (phone required, checked), what
 * they supply, and what Accounts needs to pay them. Editing loads the whole record first, so no field is lost.
 */

export type SavedSupplier = { id: number; name: string; termsDays: number };

const blank = () => ({
  name: "",
  country: HOME_COUNTRY as string,
  contactName: "",
  email: "",
  location: "",
  address: "",
  trn: "",
  type: "market",
  defaultCurrency: "AED",
  termsDays: 30,
  bankName: "",
  iban: "",
  supplies: "",
  notes: "",
  isActive: true,
});
type Form = ReturnType<typeof blank>;

export function SupplierDialog({
  supplierId,
  mode,
  onSaved,
  trigger,
  defaultOpen = false,
  goTo,
}: {
  /** Set to edit that supplier; left out to add one. */
  supplierId?: number;
  /** Which app saves it (each checks its own access). */
  mode: "accounts" | "procurement";
  onSaved?: (s: SavedSupplier) => void;
  trigger?: React.ReactElement;
  defaultOpen?: boolean;
  /** After adding, open the new supplier under this list (when there is no onSaved). */
  goTo?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [loading, setLoading] = useState(false);
  const [pending, start] = useTransition();
  const [f, setF] = useState<Form>(blank);
  const [phone, setPhone] = useState<PhoneValue>(phoneValue("", HOME_COUNTRY));
  const [phoneCountryPicked, setPhoneCountryPicked] = useState(false);
  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  const load = async () => {
    setF(blank());
    setPhone(phoneValue("", HOME_COUNTRY));
    setPhoneCountryPicked(false);
    if (!supplierId) return;
    setLoading(true);
    try {
      const s = await (mode === "accounts" ? supplierForEdit(supplierId) : supplierForEditProc(supplierId));
      setF({ ...s, country: s.country || HOME_COUNTRY });
      setPhone(phoneValue(s.phone, s.country || HOME_COUNTRY));
      setPhoneCountryPicked(!!s.phone);
    } catch (e) {
      toast.error(errorText(e));
      setOpen(false);
    } finally {
      setLoading(false);
    }
  };

  const save = () =>
    start(async () => {
      try {
        const input = { ...f, phone: phoneText(phone), defaultCurrency: f.defaultCurrency as (typeof CURRENCIES)[number], type: f.type as Parameters<typeof saveSupplier>[0]["type"] };
        const id = mode === "accounts" ? await saveSupplierFromAccounts(supplierId ?? null, input) : await saveSupplier({ ...input, id: supplierId });
        toast.success(`${f.name.trim()} ${supplierId ? "saved" : "added"}`);
        setOpen(false);
        if (onSaved) onSaved({ id, name: f.name.trim(), termsDays: f.termsDays });
        else if (!supplierId) router.push(`${goTo ?? (mode === "accounts" ? "/accounts/suppliers" : "/procurement/suppliers")}/${id}`);
        router.refresh();
      } catch (e) {
        toast.error(errorText(e));
      }
    });

  const can = f.name.trim().length >= 2 && phoneOk(phone) && !loading;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) void load();
      }}
    >
      <DialogTrigger
        render={
          trigger ??
          (supplierId ? (
            <Button variant="outline" size="sm">
              <Pencil /> Edit supplier
            </Button>
          ) : (
            <Button size="sm">
              <Truck /> New supplier
            </Button>
          ))
        }
      />
      <DialogContent className="max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{supplierId ? `Edit ${f.name || "supplier"}` : "New supplier"}</DialogTitle>
          <DialogDescription>One supplier record for Accounts and Procurement. Name, country and phone are needed.</DialogDescription>
        </DialogHeader>
        {loading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="sp-name">Name</Label>
              <Input id="sp-name" autoFocus={!supplierId} value={f.name} onChange={set("name")} maxLength={160} placeholder="As on their invoice" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sp-country">Country</Label>
              <CountryPicker
                id="sp-country"
                value={f.country}
                onChange={(c) => {
                  setF({ ...f, country: c });
                  // the phone follows the country until someone picks its code by hand
                  if (!phoneCountryPicked) setPhone({ ...phone, country: c });
                }}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sp-phone">Phone / WhatsApp</Label>
              <PhoneInput
                id="sp-phone"
                required
                value={phone}
                onChange={(v) => {
                  if (v.country !== phone.country) setPhoneCountryPicked(true);
                  setPhone(v);
                }}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sp-contact">Contact person</Label>
              <Input id="sp-contact" value={f.contactName} onChange={set("contactName")} maxLength={120} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sp-email">Email</Label>
              <Input id="sp-email" type="email" value={f.email} onChange={set("email")} maxLength={200} />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="sp-supplies">Brands and products they supply</Label>
              <Textarea id="sp-supplies" rows={2} value={f.supplies} onChange={set("supplies")} maxLength={2000} placeholder="e.g. HP, Canon toner; Lenovo and Dell laptops; same-day delivery in Bur Dubai" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sp-type">Category</Label>
              <NativeSelect
                id="sp-type"
                value={f.type}
                onChange={(e) => {
                  const t = supplierType(e.target.value);
                  // a new supplier takes the usual currency of its category; an existing one keeps its own
                  setF({ ...f, type: t.key, defaultCurrency: supplierId ? f.defaultCurrency : t.currency });
                }}
              >
                {SUPPLIER_TYPES.map((t) => (
                  <NativeSelectOption key={t.key} value={t.key}>
                    {t.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="sp-cur">Quotes in</Label>
                <NativeSelect id="sp-cur" value={f.defaultCurrency} onChange={set("defaultCurrency")}>
                  {CURRENCIES.map((c) => (
                    <NativeSelectOption key={c} value={c}>
                      {c}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="sp-terms">We pay within</Label>
                <NativeSelect id="sp-terms" value={String(f.termsDays)} onChange={(e) => setF({ ...f, termsDays: Number(e.target.value) })}>
                  {[...new Set([...TERMS_OPTIONS, f.termsDays])].map((t) => (
                    <NativeSelectOption key={t} value={String(t)}>
                      {t === 0 ? "Cash" : `${t} days`}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sp-loc">Area</Label>
              <Input id="sp-loc" value={f.location} onChange={set("location")} maxLength={120} placeholder="Dubai, Al Fahidi" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sp-trn">TRN</Label>
              <Input id="sp-trn" inputMode="numeric" value={f.trn} onChange={set("trn")} maxLength={30} placeholder="If VAT registered" />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="sp-addr">Address</Label>
              <Textarea id="sp-addr" rows={2} value={f.address} onChange={set("address")} maxLength={300} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sp-bank">Bank</Label>
              <Input id="sp-bank" value={f.bankName} onChange={set("bankName")} maxLength={120} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sp-iban">IBAN</Label>
              <Input id="sp-iban" value={f.iban} onChange={set("iban")} maxLength={40} />
            </div>
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="sp-notes">Notes</Label>
              <Textarea id="sp-notes" rows={2} value={f.notes} onChange={set("notes")} maxLength={2000} placeholder="Payment terms, reliability, delivery time…" />
            </div>
            {supplierId ? (
              <Label className="flex items-center gap-2 font-normal">
                <Checkbox checked={f.isActive} onCheckedChange={(c) => setF({ ...f, isActive: !!c })} />
                Active
              </Label>
            ) : null}
          </div>
        )}
        <DialogFooter>
          <Button data-dialog-save pending={pending} disabled={!can} onClick={save} title={can ? undefined : "Enter the name and a valid phone number"}>
            <Save /> {supplierId ? "Save" : "Add supplier"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
