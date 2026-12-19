"use client";

import { ChevronRight, MoreHorizontal, Plus, X } from "lucide-react";
import { useState } from "react";
import { addPerson, cancelInvite, changePerson, invitePerson } from "@/app/(app)/settings/people-actions";
import { Block } from "@/components/app/page";
import { SidePanel } from "@/components/app/side-panel";
import { useMoney, useVat } from "@/components/app/company-context";
import { useSave } from "@/components/app/use-save";
import { CopyButton } from "@/components/copy-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { UserAvatar } from "@/components/user-avatar";
import { GIVEN_ROLES, isScoped, roleLabel, type RoleKey } from "@/modules/roles";

export interface PersonRow {
  id: number;
  name: string;
  email: string;
  jobTitle: string;
  role: RoleKey;
  roleId: number | null;
  dataScope: "own" | "all";
  monthlyTarget: number | null;
  isActive: boolean;
}
export interface OwnRole {
  id: number;
  name: string;
  base: RoleKey;
  changes: Record<string, boolean>;
}
export interface InviteRow {
  id: number;
  email: string;
  name: string;
  role: string;
  until: string;
}

/** A role in a form: "sales", or "own:12" for one of the company's own. */
const pickOf = (p: { role: RoleKey; roleId: number | null }) => (p.roleId ? `own:${p.roleId}` : p.role);
/** Roles that sell, and so may have a monthly sales target. */
const SELLS: readonly RoleKey[] = ["owner", "admin", "sales"];

const baseOf = (pick: string, own: OwnRole[]): RoleKey => (pick.startsWith("own:") ? (own.find((r) => `own:${r.id}` === pick)?.base ?? "sales") : (pick as RoleKey));

function RoleSelect({ id, value, onChange, own, disabled }: { id: string; value: string; onChange: (v: string) => void; own: OwnRole[]; disabled?: boolean }) {
  return (
    <NativeSelect id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className="w-full">
      {GIVEN_ROLES.map((r) => (
        <NativeSelectOption key={r.key} value={r.key}>
          {r.label}: {r.about.toLowerCase()}
        </NativeSelectOption>
      ))}
      {own.map((r) => (
        <NativeSelectOption key={r.id} value={`own:${r.id}`}>
          {r.name}: your own role
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

function ScopeSelect({ value, onChange, disabled }: { value: "own" | "all"; onChange: (v: "own" | "all") => void; disabled?: boolean }) {
  return (
    <div className="grid gap-1">
      <Label htmlFor="p-scope">Customers and sales they see</Label>
      <NativeSelect id="p-scope" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as "own" | "all")} className="w-full">
        <NativeSelectOption value="own">Only their own</NativeSelectOption>
        <NativeSelectOption value="all">Everyone&apos;s, like a sales manager</NativeSelectOption>
      </NativeSelect>
    </div>
  );
}

/** Who works here. A row opens the person beside the page; Invite sends a link, or adds someone with a password. */
export function PeoplePart({ people, invites, roles, limit, meId, edit, mail }: { people: PersonRow[]; invites: InviteRow[]; roles: OwnRole[]; limit: number | null; meId: number; edit: boolean; /** Invitations go out by email. */ mail: boolean }) {
  const [open, setOpen] = useState<PersonRow | "new" | null>(null);
  const [, save] = useSave();
  const active = people.filter((p) => p.isActive).length;
  const full = limit != null && active >= limit;
  return (
    <Block
      title="People"
      hint={limit == null ? `${active} active` : `${active} of ${limit} in your package`}
      flush
      action={
        edit && (
          <Button size="sm" onClick={() => setOpen("new")} disabled={full} title={full ? "Your package is full. Switch someone off first, or ask us for more." : undefined}>
            <Plus /> Add a person
          </Button>
        )
      }
    >
      <ul className="divide-y">
        {people.map((p) => {
          const may = edit && (p.role !== "owner" || p.id === meId);
          const inside = (
            <>
              <UserAvatar name={p.name} size={28} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-1.5 font-medium text-heading">
                  {p.name}
                  {p.id === meId && <span className="text-xs font-normal text-muted-foreground">you</span>}
                  {!p.isActive && <Badge variant="outline">Off</Badge>}
                </span>
                <span className="block truncate text-xs text-muted-foreground">{[p.jobTitle, p.email].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="text-end">
                {roles.find((r) => r.id === p.roleId)?.name ?? roleLabel(p.role)}
                {isScoped(p.role) && <span className="block text-xs text-muted-foreground">{p.dataScope === "all" ? "Sees everyone's" : "Sees their own"}</span>}
              </span>
              {may ? <ChevronRight className="size-4 text-muted-foreground rtl:rotate-180" /> : <span className="w-4" />}
            </>
          );
          const look = `flex w-full items-center gap-2.5 px-3 py-1.5 text-start text-sm ${p.isActive ? "" : "opacity-60"}`;
          return (
            <li key={p.id}>
              {may ? (
                <button type="button" onClick={() => setOpen(p)} className={`${look} outline-none hover:bg-muted/50 focus-visible:bg-muted`}>
                  {inside}
                </button>
              ) : (
                <div className={look}>{inside}</div>
              )}
            </li>
          );
        })}
        {invites.map((i) => (
          <li key={`i${i.id}`} className="flex items-center gap-2.5 px-3 py-1.5 text-sm">
            <span className="grid size-7 place-items-center rounded-full border border-dashed text-muted-foreground">
              <MoreHorizontal className="size-4" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium text-heading">{i.name || i.email}</span>
              <span className="block truncate text-xs text-muted-foreground">Invited, has not joined yet. The link works until {i.until}</span>
            </span>
            <span>{i.role}</span>
            {edit && (
              <Button variant="ghost" size="icon-sm" aria-label={`Take back the invitation of ${i.email}`} title="Take back" onClick={() => save(() => cancelInvite(i.id), "Invitation taken back")}>
                <X />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {open === "new" && <NewPerson roles={roles} mail={mail} onClose={() => setOpen(null)} />}
      {open && open !== "new" && <PersonPanel key={open.id} person={open} roles={roles} self={open.id === meId} onClose={() => setOpen(null)} />}
    </Block>
  );
}

function NewPerson({ roles, mail, onClose }: { roles: OwnRole[]; mail: boolean; onClose: () => void }) {
  const [f, setF] = useState({ name: "", email: "", role: "sales", dataScope: "own" as "own" | "all", password: "" });
  const [how, setHow] = useState<"link" | "password">("link");
  const [link, setLink] = useState<{ url: string; emailed: boolean } | null>(null);
  const [pending, save] = useSave();
  const scoped = isScoped(baseOf(f.role, roles));
  const ready = f.email.includes("@") && (how === "link" || (f.name.trim().length > 1 && f.password.length >= 8));
  return (
    <SidePanel
      open
      onClose={onClose}
      title="Add a person"
      hint="They see only what their role allows."
      footer={
        link ? (
          <Button onClick={onClose}>Done</Button>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button
              pending={pending}
              disabled={!ready}
              onClick={() => (how === "link" ? save(() => invitePerson(f), (r) => (r.emailed ? "Invitation sent" : undefined), { after: setLink }) : save(() => addPerson(f), `${f.name.trim()} can sign in now`, { after: onClose }))}
            >
              {how === "password" ? "Add" : mail ? "Send the invitation" : "Make the link"}
            </Button>
          </>
        )
      }
    >
      {link ? (
        <div className="grid gap-2 text-sm">
          <p>{link.emailed ? `We emailed the link to ${f.email}. You can also send it yourself:` : "Send them this link, for example on WhatsApp:"}</p>
          <code className="rounded-lg bg-muted px-3 py-2 text-xs break-all">{link.url}</code>
          <div>
            <CopyButton text={link.url} label="Copy the link" />
          </div>
          <p className="text-xs text-muted-foreground">It works once, for 72 hours. They choose their own password.</p>
        </div>
      ) : (
        <div className="grid gap-3">
          <div className="grid gap-1">
            <Label htmlFor="p-name">Name</Label>
            <Input id="p-name" value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="p-email">Email</Label>
            <Input id="p-email" type="email" value={f.email} maxLength={200} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </div>
          <div className="grid gap-1">
            <Label htmlFor="p-role">Role</Label>
            <RoleSelect id="p-role" value={f.role} own={roles} onChange={(role) => setF({ ...f, role })} />
          </div>
          {scoped && <ScopeSelect value={f.dataScope} onChange={(dataScope) => setF({ ...f, dataScope })} />}
          <div className="grid gap-1">
            <Label htmlFor="p-how">How they get in</Label>
            <NativeSelect id="p-how" value={how} onChange={(e) => setHow(e.target.value as "link" | "password")} className="w-full">
              <NativeSelectOption value="link">They open a link and choose a password</NativeSelectOption>
              <NativeSelectOption value="password">I type a password for them now</NativeSelectOption>
            </NativeSelect>
          </div>
          {how === "password" && (
            <div className="grid gap-1">
              <Label htmlFor="p-pw">Password</Label>
              <Input id="p-pw" type="password" autoComplete="new-password" value={f.password} placeholder="At least 8 characters" onChange={(e) => setF({ ...f, password: e.target.value })} />
            </div>
          )}
        </div>
      )}
    </SidePanel>
  );
}

function PersonPanel({ person: p, roles, self, onClose }: { person: PersonRow; roles: OwnRole[]; self: boolean; onClose: () => void }) {
  const { currency } = useMoney();
  const vat = useVat();
  const [f, setF] = useState({ name: p.name, role: pickOf(p), dataScope: p.dataScope, target: p.monthlyTarget == null ? "" : String(p.monthlyTarget) });
  const [password, setPassword] = useState("");
  const [pending, save] = useSave();
  const target = f.target.trim() === "" ? null : Number(f.target);
  const badTarget = target !== null && (!Number.isFinite(target) || target < 0);
  const sells = SELLS.includes(baseOf(f.role, roles));
  const changed = f.name !== p.name || f.role !== pickOf(p) || f.dataScope !== p.dataScope || target !== p.monthlyTarget || !!password;
  return (
    <SidePanel
      open
      onClose={onClose}
      title={p.name}
      hint={p.email}
      footer={
        <>
          {!self && (
            <Button variant="ghost" className={`me-auto ${p.isActive ? "text-danger-fg" : ""}`} pending={pending} onClick={() => save(() => changePerson(p.id, { isActive: !p.isActive }), p.isActive ? `${p.name} can no longer sign in` : `${p.name} can sign in again`, { after: onClose, undo: () => changePerson(p.id, { isActive: p.isActive }) })}>
              {p.isActive ? "Switch off" : "Switch on"}
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            pending={pending}
            disabled={!changed || badTarget || (!!password && password.length < 8) || f.name.trim().length < 2}
            onClick={() =>
              save(
                () => changePerson(p.id, { name: f.name, ...(self || f.role === pickOf(p) ? {} : { role: f.role }), ...(f.dataScope === p.dataScope ? {} : { dataScope: f.dataScope }), ...(target === p.monthlyTarget || badTarget ? {} : { monthlyTarget: target }), ...(password ? { password } : {}) }),
                `${f.name.trim()} saved`,
                { after: onClose },
              )
            }
          >
            Save
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <div className="grid gap-1">
          <Label htmlFor="p-name">Name</Label>
          <Input id="p-name" value={f.name} maxLength={80} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </div>
        {p.role === "owner" ? (
          <p className="rounded-lg bg-surface-sunken px-3 py-2 text-sm">Owner: may do everything. To pass this on, use “Hand over” in Plan and data.</p>
        ) : (
          <div className="grid gap-1">
            <Label htmlFor="p-role">Role</Label>
            <RoleSelect id="p-role" value={f.role} own={roles} disabled={self} onChange={(role) => setF({ ...f, role })} />
            {self && <p className="text-xs text-muted-foreground">You cannot change your own role.</p>}
          </div>
        )}
        {isScoped(baseOf(f.role, roles)) && <ScopeSelect value={f.dataScope} onChange={(dataScope) => setF({ ...f, dataScope })} />}
        {(sells || p.monthlyTarget != null) && (
          <div className="grid gap-1">
            <Label htmlFor="p-target">Monthly sales target ({currency.code}{vat ? ", before VAT" : ""})</Label>
            <Input id="p-target" type="number" inputMode="decimal" min={0} step="any" value={f.target} placeholder="No target" aria-invalid={badTarget || undefined} onChange={(e) => setF({ ...f, target: e.target.value })} />
            <p className="text-xs text-muted-foreground">Shown on {self ? "your" : "their"} home as a ring, and to you in the team table. Leave empty for none.</p>
          </div>
        )}
        <div className="grid gap-1">
          <Label htmlFor="p-pw">New password</Label>
          <Input id="p-pw" type="password" autoComplete="new-password" value={password} placeholder="Leave empty to keep it" onChange={(e) => setPassword(e.target.value)} />
          <p className="text-xs text-muted-foreground">A new password signs {self ? "you" : "them"} out on every other device.</p>
        </div>
      </div>
    </SidePanel>
  );
}
