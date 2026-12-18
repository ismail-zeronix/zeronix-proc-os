"use client";

import { Check, ChevronRight, Minus } from "lucide-react";
import { useState } from "react";
import { deleteRole, saveRole } from "@/app/(app)/settings/people-actions";
import { Block } from "@/components/app/page";
import { SidePanel } from "@/components/app/side-panel";
import { useSave } from "@/components/app/use-save";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AREAS, MODULES, SPECIALS, VERB_LABELS, type FeatureKey, type Right } from "@/modules";
import { roleDef, ROLES, type RoleKey } from "@/modules/roles";
import type { OwnRole } from "./people-part";

/** What a role may do, by app: the same few words for each kind of record, and the sensitive rights on their own. */
function RightsList({ has, features, onChange }: { has: (r: Right) => boolean; features: ReadonlySet<FeatureKey>; /** Left out: only to look at. */ onChange?: (r: Right, on: boolean) => void }) {
  return (
    <div className="grid gap-2.5">
      {MODULES.map((m) => {
        const areas = AREAS.filter((a) => a.module === m.key && (!a.feature || features.has(a.feature)));
        const rights = SPECIALS.filter((s) => s.module === m.key && (!s.feature || features.has(s.feature)) && s.key !== "plan.manage");
        if (!areas.length && !rights.length) return null;
        return (
          <section key={m.key}>
            <h3 className="pb-1 text-xs font-medium text-muted-foreground">{m.label}</h3>
            <ul className="divide-y rounded-lg border text-sm">
              {areas.map((a) => (
                <li key={a.key} className="grid gap-1 px-2.5 py-1.5">
                  <span className="font-medium text-heading">{a.label}</span>
                  <span className="flex flex-wrap gap-x-3.5 gap-y-1">
                    {a.verbs.map((v) => {
                      const r = `${a.key}.${v}` as Right;
                      return onChange ? (
                        <label key={v} className="flex items-center gap-1.5">
                          <Checkbox checked={has(r)} onCheckedChange={(on) => onChange(r, !!on)} /> {VERB_LABELS[v]}
                        </label>
                      ) : (
                        <Mark key={v} on={has(r)} label={VERB_LABELS[v]} />
                      );
                    })}
                  </span>
                </li>
              ))}
              {rights.map((s) => (
                <li key={s.key} className="px-2.5 py-1.5">
                  {onChange ? (
                    <label className="flex items-start gap-1.5">
                      <Checkbox className="mt-0.5" checked={has(s.key)} onCheckedChange={(on) => onChange(s.key, !!on)} />
                      <span>
                        {s.label}
                        {s.hint && <span className="block text-xs text-muted-foreground">{s.hint}</span>}
                      </span>
                    </label>
                  ) : (
                    <Mark on={has(s.key)} label={s.label} />
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Mark({ on, label }: { on: boolean; label: string }) {
  return (
    <span className={`inline-flex items-center gap-1 ${on ? "text-heading" : "text-muted-foreground"}`}>
      {on ? <Check className="size-3.5 text-success-fg" aria-label="Yes:" /> : <Minus className="size-3.5" aria-label="No:" />} {label}
    </span>
  );
}

/** The ready roles and the company's own. The owner copies one and ticks what the copy may do. */
export function RolesPart({ own, counts, features, owner }: { own: OwnRole[]; /** People per role: "sales", "own:12". */ counts: Record<string, number>; features: FeatureKey[]; owner: boolean }) {
  const [open, setOpen] = useState<{ own?: OwnRole; base: RoleKey } | null>(null);
  const on = new Set(features);
  const row = (key: string, label: string, about: string, go: () => void) => (
    <li key={key}>
      <button type="button" onClick={go} className="flex w-full items-center gap-3 px-3 py-1.5 text-start text-sm outline-none hover:bg-muted/50 focus-visible:bg-muted">
        <span className="min-w-0 flex-1">
          <span className="block font-medium text-heading">{label}</span>
          <span className="text-xs text-muted-foreground">{about}</span>
        </span>
        <span className="text-xs text-muted-foreground">{counts[key] ? `${counts[key]} ${counts[key] === 1 ? "person" : "people"}` : "nobody"}</span>
        <ChevronRight className="size-4 text-muted-foreground rtl:rotate-180" />
      </button>
    </li>
  );
  return (
    <Block title="Roles" hint="What each kind of person may do" flush>
      <ul className="divide-y">
        {ROLES.map((r) => row(r.key, r.label, r.about, () => setOpen({ base: r.key })))}
        {own.map((r) => row(`own:${r.id}`, r.name, `Your own, made from ${roleDef(r.base).label}`, () => setOpen({ own: r, base: r.base })))}
      </ul>
      {open && (open.own ? <OwnRolePanel key={open.own.id} role={open.own} base={open.base} features={on} edit={owner} onClose={() => setOpen(null)} /> : <ReadyRole base={open.base} features={on} owner={owner} onClose={() => setOpen(null)} />)}
    </Block>
  );
}

function ReadyRole({ base, features, owner, onClose }: { base: RoleKey; features: ReadonlySet<FeatureKey>; owner: boolean; onClose: () => void }) {
  const [copy, setCopy] = useState(false);
  const def = roleDef(base);
  if (copy) return <OwnRolePanel base={base} features={features} edit onClose={onClose} />;
  return (
    <SidePanel
      open
      onClose={onClose}
      title={def.label}
      hint={def.about}
      footer={
        owner && base !== "owner" ? (
          <Button variant="outline" onClick={() => setCopy(true)}>
            Copy to a role of your own
          </Button>
        ) : undefined
      }
    >
      <RightsList has={(r) => def.rights.has(r)} features={features} />
    </SidePanel>
  );
}

function OwnRolePanel({ role, base, features, edit, onClose }: { role?: OwnRole; base: RoleKey; features: ReadonlySet<FeatureKey>; edit: boolean; onClose: () => void }) {
  const [name, setName] = useState(role?.name ?? "");
  const [changes, setChanges] = useState<Record<string, boolean>>(role?.changes ?? {});
  const [pending, save] = useSave();
  const def = roleDef(base);
  const has = (r: Right) => changes[r] ?? def.rights.has(r);
  const set = (r: Right, on: boolean) => {
    const next = { ...changes, [r]: on };
    // whoever may make, edit or cancel something sees it too
    const see = `${r.slice(0, r.lastIndexOf("."))}.see` as Right;
    if (on && r !== see && AREAS.some((a) => `${a.key}.see` === see && a.verbs.includes("see"))) next[see] = true;
    setChanges(next);
  };
  return (
    <SidePanel
      open
      onClose={onClose}
      title={role ? role.name : "A role of your own"}
      hint={`Made from ${def.label}. Tick what it may do.`}
      footer={
        edit ? (
          <>
            {role && (
              <Button variant="ghost" className="me-auto text-danger-fg" pending={pending} onClick={() => save(() => deleteRole(role.id), `${role.name} deleted`, { after: onClose })}>
                Delete
              </Button>
            )}
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button pending={pending} disabled={name.trim().length < 2} onClick={() => save(() => saveRole(role?.id ?? null, { name, base: base as "sales", changes }), `${name.trim()} saved`, { after: onClose })}>
              Save
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="grid gap-3">
        {edit && (
          <div className="grid gap-1">
            <Label htmlFor="r-name">Name</Label>
            <Input id="r-name" value={name} maxLength={40} placeholder="Sales manager" onChange={(e) => setName(e.target.value)} />
          </div>
        )}
        <RightsList has={has} features={features} onChange={edit ? set : undefined} />
      </div>
    </SidePanel>
  );
}
