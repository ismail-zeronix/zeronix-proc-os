"use client";

import Link from "next/link";
import { useState } from "react";
import { Block } from "@/components/app/page";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { createTenantAction } from "../actions";
import { InviteLink } from "../invite-link";
import { useRun } from "../use-run";
import { countryPack, type CountryCode } from "@/lib/countries";

/** A trial request the form is filled from (approved when the company is made). */
export interface FromRequest {
  requestId: number;
  name: string;
  adminName: string;
  adminEmail: string;
  note: string;
}

const blank = { name: "", country: "", adminName: "", adminEmail: "" };

export function NewTenantForm({ from = null, countries, packs, first }: { /** Where a company can be made now (console › Countries). */ countries: CountryCode[]; from?: FromRequest | null; packs: { key: string; name: string; price: number; userLimit: number | null }[]; first: string }) {
  // only one country offered: it is chosen already
  const start = { ...blank, country: countries.length === 1 ? countries[0] : "" };
  const [f, setF] = useState(from ? { ...start, name: from.name, adminName: from.adminName, adminEmail: from.adminEmail } : start);
  const [pack, setPack] = useState(first);
  const [requestId, setRequestId] = useState(from?.requestId ?? null);
  const [made, setMade] = useState<{ id: number; inviteUrl: string; expiresAt: string; emailedTo: string | null } | null>(null);
  const [pending, go] = useRun();
  const field = (k: keyof typeof blank, label: string, props: React.ComponentProps<typeof Input> = {}) => (
    <div className="grid gap-1">
      <Label htmlFor={`nt-${k}`}>{label}</Label>
      <Input id={`nt-${k}`} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...props} />
    </div>
  );
  if (made)
    return (
      <Block title="Company made" hint="Its owner joins with this link and chooses a password.">
        <div className="grid gap-3">
          <InviteLink url={made.inviteUrl} expiresAt={made.expiresAt} emailedTo={made.emailedTo} />
          <div className="flex gap-2">
            <Button nativeButton={false} render={<Link href={`/platform/tenants/${made.id}`} />}>
              Open the company
            </Button>
            <Button variant="outline" onClick={() => (setMade(null), setF(start), setRequestId(null))}>
              Make another
            </Button>
          </div>
        </div>
      </Block>
    );
  return (
    <Block title="The company" hint={requestId && from ? `From a trial request${from.note ? `: ${from.note}` : ""}. Making it approves the request and emails the link.` : "The country decides the currency, the VAT and the papers, and cannot change once the books start. The owner fills in the rest when they first sign in."}>
      <form
        className="grid gap-3 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          go(
            () => createTenantAction({ ...f, country: f.country as "AE" | "OM", package: pack, requestId }),
            undefined,
            (r) => setMade({ id: r.id, inviteUrl: r.inviteUrl, expiresAt: new Date(r.expiresAt).toISOString(), emailedTo: r.emailed ? f.adminEmail.trim().toLowerCase() : null }),
          );
        }}
      >
        {field("name", "Name", { required: true, autoFocus: true })}
        <div className="grid gap-1">
          <Label htmlFor="nt-country">Country</Label>
          <NativeSelect id="nt-country" required value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} className="w-full">
            <NativeSelectOption value="">Pick the country</NativeSelectOption>
            {countries.map(countryPack).map((c) => (
              <NativeSelectOption key={c.code} value={c.code}>
                {c.name} ({c.currency})
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        {field("adminName", "Owner's name", { required: true })}
        {field("adminEmail", "Owner's email", { type: "email", required: true })}
        <div className="grid gap-1 sm:col-span-2">
          <Label htmlFor="nt-package">Package</Label>
          <NativeSelect id="nt-package" value={pack} onChange={(e) => setPack(e.target.value)} className="w-full">
            {packs.map((p) => (
              <NativeSelectOption key={p.key} value={p.key}>
                {p.name}: USD {p.price} a month{p.userLimit ? `, ${p.userLimit} people` : ""}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" pending={pending} disabled={!pack}>
            Make the company and the owner&apos;s link
          </Button>
        </div>
      </form>
    </Block>
  );
}
