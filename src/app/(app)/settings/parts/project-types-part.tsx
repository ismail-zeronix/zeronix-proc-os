"use client";

import { ArrowDown, ArrowUp, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { addProjectType, addTemplate, deleteTemplate, moveTemplate, saveProjectType, updateTemplate } from "@/app/(app)/settings/project-type-actions";
import { Block } from "@/components/app/page";
import { useSave } from "@/components/app/use-save";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CHECKLIST_GROUPS } from "@/lib/projects";

interface TypeRow {
  key: string;
  label: string;
  isActive: boolean;
  defaultSections: string[];
}
interface TemplateRow {
  id: number;
  typeKey: string;
  checklistGroup: string;
  title: string;
  offsetDays: number | null;
  required: boolean;
  position: number;
}

/** Kinds of projects: the parts of the job each starts with, and its first to-dos. Kinds on the left, the open one beside them. */
export function ProjectTypesPart({ types, templates, edit }: { types: TypeRow[]; templates: TemplateRow[]; edit: boolean }) {
  const [picked, setPicked] = useState(types[0]?.key ?? "");
  const [name, setName] = useState("");
  const [pending, save] = useSave();
  const type = types.find((t) => t.key === picked) ?? types[0];
  return (
    <fieldset disabled={!edit} className="grid min-w-0 items-start gap-3 md:grid-cols-[14rem_minmax(0,1fr)]">
      <Block title="Kinds of projects" flush>
        <ul className="grid gap-px p-1.5">
          {types.map((t) => (
            <li key={t.key}>
              <button type="button" onClick={() => setPicked(t.key)} aria-current={t.key === type?.key || undefined} className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-start text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${t.key === type?.key ? "bg-selected font-medium text-primary" : "hover:bg-muted"}`}>
                <span className={t.isActive ? "" : "text-muted-foreground line-through"}>{t.label}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{templates.filter((x) => x.typeKey === t.key).length}</span>
              </button>
            </li>
          ))}
        </ul>
        <form
          className="flex gap-1.5 border-t p-2"
          onSubmit={(e) => {
            e.preventDefault();
            save(() => addProjectType(name), `${name.trim()} added`, {
              after: (key) => {
                setPicked(key);
                setName("");
              },
            });
          }}
        >
          <Input aria-label="New kind" placeholder="Add a kind" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <Button type="submit" variant="outline" size="icon" pending={pending} disabled={name.trim().length < 2} aria-label="Add">
            <Plus />
          </Button>
        </form>
      </Block>
      {type ? <TypeEditor key={type.key} type={type} templates={templates.filter((t) => t.typeKey === type.key)} /> : <p className="text-sm text-muted-foreground">No kinds yet. Add the first one.</p>}
    </fieldset>
  );
}

function TypeEditor({ type, templates }: { type: TypeRow; templates: TemplateRow[] }) {
  const first = { label: type.label, isActive: type.isActive, sections: type.defaultSections.join("\n") };
  const [f, setF] = useState(first);
  const [pending, save] = useSave();
  const changed = JSON.stringify(f) !== JSON.stringify(first);
  return (
    <div className="grid min-w-0 gap-3">
      <Block
        title={type.label}
        action={
          changed && (
            <span className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setF(first)}>
                Discard
              </Button>
              <Button size="sm" pending={pending} disabled={f.label.trim().length < 2} onClick={() => save(() => saveProjectType(type.key, { label: f.label, isActive: f.isActive, defaultSections: f.sections.split("\n") }), `${f.label.trim()} saved`)}>
                Save
              </Button>
            </span>
          )
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid content-start gap-1">
            <Label htmlFor="pt-name">Name</Label>
            <Input id="pt-name" value={f.label} maxLength={60} onChange={(e) => setF({ ...f, label: e.target.value })} />
            <label className="mt-1.5 flex items-center gap-2 text-sm">
              <Checkbox checked={f.isActive} onCheckedChange={(v) => setF({ ...f, isActive: !!v })} /> Offered for new projects
            </label>
          </div>
          <div className="grid gap-1">
            <Label htmlFor="pt-sections">Parts of the job in a proposal</Label>
            <Textarea id="pt-sections" rows={4} value={f.sections} onChange={(e) => setF({ ...f, sections: e.target.value })} placeholder="One on each line" />
          </div>
        </div>
      </Block>
      <Block
        title="First to-dos"
        hint={
          <>
            Copied into every new project. <ShieldCheck className="inline size-3.5 text-primary" /> must be done before it can be completed
          </>
        }
        flush
      >
        {CHECKLIST_GROUPS.map((g) => {
          const list = templates.filter((t) => t.checklistGroup === g.key).sort((a, b) => a.position - b.position || a.id - b.id);
          return (
            <section key={g.key} className="border-b last:border-0">
              <h3 className="flex items-center justify-between gap-2 bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground">
                {g.label} <span className="font-normal">days from {g.from === "opened" ? "opening" : "the start"}</span>
              </h3>
              <ul className="grid py-1">
                {list.map((t, i) => (
                  <TemplateLine key={`${t.id}-${t.title}-${t.offsetDays}-${t.required}`} t={t} first={i === 0} last={i === list.length - 1} />
                ))}
                <AddTemplate typeKey={type.key} group={g.key} />
              </ul>
            </section>
          );
        })}
      </Block>
    </div>
  );
}

function TemplateLine({ t, first, last }: { t: TemplateRow; first: boolean; last: boolean }) {
  const [title, setTitle] = useState(t.title);
  const [offset, setOffset] = useState(t.offsetDays == null ? "" : String(t.offsetDays));
  const [pending, save] = useSave();
  const keep = (required = t.required) => {
    const o = offset.trim() === "" ? null : Number(offset);
    if (o != null && (!Number.isInteger(o) || o < 0)) return void toast.error("Days must be a whole number, 0 or more.");
    if (!title.trim()) return void setTitle(t.title);
    if (title === t.title && o === t.offsetDays && required === t.required) return;
    save(() => updateTemplate(t.id, { title, offsetDays: o, required }));
  };
  return (
    <li className={`grid grid-cols-[minmax(0,1fr)_4rem_auto_auto] items-center gap-1.5 px-2 py-0.5 ${pending ? "opacity-60" : ""}`}>
      <Input aria-label="To-do" className="h-7" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} onBlur={() => keep()} />
      <Input aria-label="Due after (days)" title="Empty: no date" inputMode="numeric" placeholder="days" className="h-7 text-end tabular-nums" value={offset} onChange={(e) => setOffset(e.target.value)} onBlur={() => keep()} />
      <Button variant="ghost" size="icon-sm" aria-pressed={t.required} className={t.required ? "text-primary" : "text-muted-foreground/50 hover:text-muted-foreground"} aria-label={t.required ? "Must be done: press to make it optional" : "Optional: press to make it needed"} title={t.required ? "Must be done before the project can be completed" : "Optional"} onClick={() => keep(!t.required)}>
        <ShieldCheck />
      </Button>
      <span className="flex">
        <Button variant="ghost" size="icon-sm" disabled={first} aria-label="Move up" onClick={() => save(() => moveTemplate(t.id, "up"))}>
          <ArrowUp />
        </Button>
        <Button variant="ghost" size="icon-sm" disabled={last} aria-label="Move down" onClick={() => save(() => moveTemplate(t.id, "down"))}>
          <ArrowDown />
        </Button>
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-danger-fg" aria-label="Remove" onClick={() => save(() => deleteTemplate(t.id))}>
          <Trash2 />
        </Button>
      </span>
    </li>
  );
}

function AddTemplate({ typeKey, group }: { typeKey: string; group: string }) {
  const [title, setTitle] = useState("");
  const [pending, save] = useSave();
  return (
    <li className="flex items-center gap-1.5 px-2 py-0.5">
      <Plus className="size-4 shrink-0 text-muted-foreground" />
      <Input
        aria-label="Add a to-do"
        placeholder="Add a to-do, then Enter"
        className="h-7"
        maxLength={200}
        value={title}
        disabled={pending}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || !title.trim()) return;
          e.preventDefault();
          save(() => addTemplate(typeKey, group, title), undefined, { after: () => setTitle("") });
        }}
      />
    </li>
  );
}
