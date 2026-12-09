"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CountryPicker, PhoneInput, phoneOk, phoneText, phoneValue, type PhoneValue } from "@/components/phone-input";
import { Button } from "@/components/ui/button";
import { MentionTextarea, useMentionPeople, useMentions } from "@/components/mention-textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { HOME_COUNTRY } from "@/lib/countries";
import { EMIRATES, INDUSTRIES, SOURCES } from "@/lib/sales";
import { addCompanyNote, createCompany, createContact, deleteCompany, deleteContact, updateCompany, updateContact } from "../actions";
import { errorText } from "@/lib/user-error";

function useRun() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<unknown>, ok: string, after?: () => void) =>
    start(async () => {
      try {
        await fn();
        toast.success(ok);
        after?.();
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return [pending, run] as const;
}

export interface CompanyData {
  id?: number;
  name: string;
  industry: string;
  emirate: string;
  country: string;
  website: string;
  phone: string;
  email: string;
  tradeLicenseNo: string;
  trn: string;
  address: string;
  source: string;
  notes: string;
  /** Given to the accounts team only: null = no limit. */
  creditLimit?: number | null;
}

const blankCompany: CompanyData = { name: "", industry: "", emirate: "", country: HOME_COUNTRY, website: "", phone: "", email: "", tradeLicenseNo: "", trn: "", address: "", source: "", notes: "" };

function Select({ id, label, value, onChange, options }: { id: string; label: string; value: string; onChange: (v: string) => void; options: readonly string[] }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect className="w-full" id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <NativeSelectOption value="">Not sure</NativeSelectOption>
        {options.map((o) => (
          <NativeSelectOption key={o} value={o}>
            {o}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}

/** Add a company, or edit one when `company` is given. */
export function CompanyDialog({ company, trigger }: { company?: CompanyData; trigger: React.ReactElement }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const start = () => {
    const c = company ?? blankCompany;
    return { ...c, country: c.country || (c.emirate === "Outside UAE" ? "" : HOME_COUNTRY) };
  };
  const [f, setF] = useState<CompanyData>(start);
  const [phone, setPhone] = useState<PhoneValue>(() => phoneValue(company?.phone, start().country || HOME_COUNTRY));
  // the phone follows the country until someone picks its code by hand (or it already has a number)
  const [phoneCountryPicked, setPhoneCountryPicked] = useState(!!company?.phone);
  const [pending, run] = useRun();
  const set = (k: keyof CompanyData) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });
  const uae = f.country === "AE";
  const can = f.name.trim().length >= 2 && !!f.country && phoneOk(phone);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          const s = start();
          setF(s);
          setPhone(phoneValue(company?.phone, s.country || HOME_COUNTRY));
          setPhoneCountryPicked(!!company?.phone);
        }
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{company ? "Edit company" : "Add company"}</DialogTitle>
          <DialogDescription>{company ? "Change the details." : "The same company cannot be added twice."}</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const { id, ...rest } = f;
            const data = { ...rest, phone: phoneText(phone), emirate: uae ? f.emirate : "" };
            run(
              async () => {
                if (company?.id) await updateCompany(company.id, data);
                else {
                  const newId = await createCompany(data);
                  router.push(`/crm/companies/${newId}`);
                }
              },
              company ? "Company updated" : "Company added",
              () => setOpen(false),
            );
            void id;
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="co-name">Company name</Label>
            <Input id="co-name" autoFocus value={f.name} onChange={set("name")} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select id="co-ind" label="Industry" value={f.industry} onChange={(v) => setF({ ...f, industry: v })} options={INDUSTRIES} />
            <div className="grid gap-1.5">
              <Label htmlFor="co-country">Country</Label>
              <CountryPicker
                id="co-country"
                value={f.country}
                onChange={(c) => {
                  setF({ ...f, country: c });
                  if (!phoneCountryPicked) setPhone({ ...phone, country: c });
                }}
              />
            </div>
            {uae ? <Select id="co-em" label="Emirate" value={f.emirate} onChange={(v) => setF({ ...f, emirate: v })} options={EMIRATES.filter((e) => e !== "Outside UAE")} /> : <div className="hidden sm:block" />}
            <div className="grid gap-1.5">
              <Label htmlFor="co-phone">Main phone / WhatsApp</Label>
              <PhoneInput
                id="co-phone"
                required
                value={phone}
                onChange={(v) => {
                  if (v.country !== phone.country) setPhoneCountryPicked(true);
                  setPhone(v);
                }}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="co-email">Email</Label>
              <Input id="co-email" type="email" value={f.email} onChange={set("email")} maxLength={200} placeholder="accounts@example.ae" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="co-web">Website</Label>
              <Input id="co-web" value={f.website} onChange={set("website")} placeholder="www.example.ae" />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="co-lic">Trade licence no.</Label>
              <Input id="co-lic" value={f.tradeLicenseNo} onChange={set("tradeLicenseNo")} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="co-trn">TRN</Label>
              <Input id="co-trn" value={f.trn} onChange={set("trn")} />
            </div>
            {f.creditLimit !== undefined && (
              <div className="grid gap-1.5">
                <Label htmlFor="co-limit">Credit limit (AED)</Label>
                <Input id="co-limit" type="number" min={0} step="0.01" value={f.creditLimit ?? ""} onChange={(e) => setF({ ...f, creditLimit: e.target.value === "" ? null : Number(e.target.value) })} placeholder="No limit" title="Warns on an order or invoice that goes over it; never blocks" />
              </div>
            )}
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="co-addr">Billing address</Label>
            <Textarea id="co-addr" rows={2} value={f.address} onChange={set("address")} placeholder="Office, building, street, area, city" />
          </div>
          <Select id="co-src" label="Where did we find them?" value={f.source} onChange={(v) => setF({ ...f, source: v })} options={SOURCES} />
          <div className="grid gap-1.5">
            <Label htmlFor="co-notes">Notes</Label>
            <Textarea id="co-notes" value={f.notes} onChange={set("notes")} />
          </div>
          <Button type="submit" data-dialog-save pending={pending} disabled={!can} title={can ? undefined : "Enter the name, the country and a valid phone number"}>
            {company ? "Save" : "Add company"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export interface ContactData {
  id?: number;
  name: string;
  jobTitle: string;
  email: string;
  phone: string;
  whatsapp: string;
  isDecisionMaker: boolean;
}

const blankContact: ContactData = { name: "", jobTitle: "", email: "", phone: "", whatsapp: "", isDecisionMaker: false };

/** Add a person to a company, or edit one when `contact` is given. */
export function ContactDialog({ companyId, contact, trigger }: { companyId: number; contact?: ContactData; trigger: React.ReactElement }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<ContactData>(contact ?? blankContact);
  const [pending, run] = useRun();
  const set = (k: keyof ContactData) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setF(contact ?? blankContact);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{contact ? "Edit person" : "Add person"}</DialogTitle>
          <DialogDescription>Someone at this company we talk to.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const { id, ...data } = f;
            void id;
            run(() => (contact?.id ? updateContact(contact.id, data) : createContact(companyId, data)), contact ? "Person updated" : "Person added", () => setOpen(false));
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="ct-name">Name</Label>
            <Input id="ct-name" autoFocus value={f.name} onChange={set("name")} />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="ct-job">Job title</Label>
              <Input id="ct-job" value={f.jobTitle} onChange={set("jobTitle")} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ct-email">Email</Label>
              <Input id="ct-email" type="email" value={f.email} onChange={set("email")} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ct-phone">Phone</Label>
              <Input id="ct-phone" value={f.phone} onChange={set("phone")} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="ct-wa">WhatsApp (if different)</Label>
              <Input id="ct-wa" value={f.whatsapp} onChange={set("whatsapp")} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={f.isDecisionMaker} onCheckedChange={(v) => setF({ ...f, isDecisionMaker: !!v })} /> Decision maker
          </label>
          <Button type="submit" pending={pending} disabled={!f.name.trim()}>
            {contact ? "Save" : "Add person"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteContactButton({ id, name }: { id: number; name: string }) {
  const [pending, run] = useRun();
  return (
    <Button variant="ghost" size="icon-sm" aria-label={`Delete ${name}`} pending={pending} onClick={() => confirm(`Remove ${name}?`) && run(() => deleteContact(id), "Person removed")}>
      <Trash2 />
    </Button>
  );
}

export function DeleteCompanyButton({ id, name, deals }: { id: number; name: string; deals: number }) {
  const router = useRouter();
  const [pending, run] = useRun();
  return (
    <Button
      variant="ghost"
      size="sm"
      className="text-destructive"
      pending={pending}
      onClick={() =>
        confirm(`Delete ${name}${deals ? ` and its ${deals} deal(s)` : ""}, with all people and history? This cannot be undone.`) &&
        run(() => deleteCompany(id), "Company deleted", () => router.replace("/crm/companies"))
      }
    >
      <Trash2 /> Delete company
    </Button>
  );
}

/** A note about the company; "@" mentions a teammate (they get a card for the company in their chat Activity). */
export function CompanyNoteForm({ companyId }: { companyId: number }) {
  const [text, setText] = useState("");
  const [pending, run] = useRun();
  const mentions = useMentions(`company:${companyId}`);
  const team = useMentionPeople(undefined);
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addCompanyNote(companyId, mentions.toTokens(text)), "Note added", () => {
          setText("");
          mentions.reset();
        });
      }}
    >
      <MentionTextarea
        mentions={mentions}
        people={team.people}
        placement="below"
        rows={2}
        value={text}
        onChange={setText}
        placeholder="Write a note about this company… (@ to mention a teammate)"
        aria-label="Note"
        className="field-sizing-content min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
      />
      <Button type="submit" size="sm" className="w-fit" pending={pending} disabled={!text.trim()}>
        Add note
      </Button>
    </form>
  );
}
