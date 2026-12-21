"use client";

import { DateField } from "@/components/date-field";
import { Lock, Plus, X } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { SettingDef, SettingValue } from "@/modules/settings";

/** One setting: what it is on the left, the answer on the right. A fixed one says why and who can change it. */
export function SettingRow({ def, value, lock, onChange, changed = false, lit = false }: { def: SettingDef; value: SettingValue; /** Cannot be changed here: why, in words. */ lock?: string; onChange: (v: SettingValue) => void; /** Typed but not saved yet. */ changed?: boolean; /** Found by the search: shown for a moment. */ lit?: boolean }) {
  const id = useId();
  const locked = !!lock;
  // by the width of the card, not of the window: beside the paper a card is narrow on a wide screen too
  const look = def.type === "textarea" || def.type === "list" ? "" : def.type === "switch" ? "grid-cols-[minmax(0,1fr)_auto] items-center" : "@md:grid-cols-[minmax(0,1fr)_minmax(0,17rem)] @md:items-center";
  return (
    <div id={`setting-${def.key}`} className={`@container scroll-mt-28 px-3 py-2 transition-colors duration-700 ${lit ? "bg-selected" : ""}`}>
      <div className={`grid gap-x-4 gap-y-1.5 ${look}`}>
        <div className="min-w-0">
          <label htmlFor={id} className="flex items-center gap-2 text-sm font-medium text-heading">
            {def.label}
            {changed && <span className="size-1.5 rounded-full bg-pending" title="Not saved yet" />}
          </label>
          {def.hint && <p className="text-xs text-muted-foreground">{def.hint}</p>}
          {locked && (
            <p className="flex items-center gap-1 text-xs text-muted-foreground">
              <Lock className="size-3 shrink-0" /> {lock}
            </p>
          )}
        </div>
        <div className="min-w-0">
          <Control id={id} def={def} value={value} onChange={onChange} disabled={locked} />
        </div>
      </div>
    </div>
  );
}

function Control({ id, def, value, onChange, disabled }: { id: string; def: SettingDef; value: SettingValue; onChange: (v: SettingValue) => void; disabled: boolean }) {
  if (def.type === "switch") return <Switch id={id} checked={!!value} onCheckedChange={(v) => onChange(v)} disabled={disabled} />;
  if (def.type === "choice")
    return (
      <NativeSelect id={id} value={String(value)} onChange={(e) => onChange(e.target.value)} disabled={disabled} className="w-full">
        {def.options?.map((o) => (
          <NativeSelectOption key={o.value} value={o.value}>
            {o.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    );
  if (def.type === "textarea") return <Textarea id={id} dir={def.rtl ? "rtl" : undefined} value={String(value)} onChange={(e) => onChange(e.target.value)} disabled={disabled} rows={String(value).split("\n").length > 4 ? 9 : 3} className="min-h-0" />;
  if (def.type === "list") return <ListEditor id={id} value={value as string[]} onChange={onChange} disabled={disabled} />;
  if (def.type === "days") return <DayPicker value={value as string[]} onChange={onChange} disabled={disabled} label={def.label} />;
  if (def.type === "time") return <Input id={id} type="time" value={String(value)} onChange={(e) => onChange(e.target.value)} disabled={disabled} className="w-32" />;
  if (def.type === "date") return <DateField id={id} value={String(value)} onChange={(e) => onChange(e.target.value)} disabled={disabled} className="w-40" />;
  if (def.type === "color")
    return (
      <div className="flex items-center gap-2">
        <input type="color" aria-label={def.label} value={/^#[0-9a-f]{6}$/i.test(String(value)) ? String(value) : "#000000"} onChange={(e) => onChange(e.target.value)} disabled={disabled} className="h-8 w-10 shrink-0 cursor-pointer rounded-lg border bg-transparent p-0.5 disabled:cursor-not-allowed" />
        <Input id={id} value={String(value)} maxLength={7} onChange={(e) => onChange(e.target.value)} disabled={disabled} className="w-28" />
      </div>
    );
  return (
    <div className="flex items-center gap-2">
      <Input id={id} dir={def.rtl ? "rtl" : undefined} maxLength={def.maxLength} inputMode={def.type === "number" ? "decimal" : undefined} value={String(value)} placeholder={def.placeholder} onChange={(e) => onChange(e.target.value)} disabled={disabled} className={def.type === "number" ? "w-20 text-end" : ""} />
      {def.unit && <span className="text-sm text-muted-foreground">{def.unit}</span>}
    </div>
  );
}

const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** Days of the week, each pressed or not. 0 is Sunday. */
function DayPicker({ value, onChange, disabled, label }: { value: string[]; onChange: (v: string[]) => void; disabled: boolean; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {WEEK.map((d, i) => {
        const on = value.includes(String(i));
        return (
          <button
            key={d}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChange(on ? value.filter((x) => x !== String(i)) : [...value, String(i)].sort())}
            className={`h-7 rounded-md border px-2 text-xs font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60 max-md:h-9 ${on ? "border-primary bg-selected text-primary" : "bg-background text-muted-foreground hover:text-foreground"}`}
          >
            {d}
          </button>
        );
      })}
    </div>
  );
}

/** A company's own list (units, lead sources, reasons): add, take away. */
function ListEditor({ id, value, onChange, disabled }: { id: string; value: string[]; onChange: (v: string[]) => void; disabled: boolean }) {
  const [text, setText] = useState("");
  const add = () => {
    const t = text.trim();
    if (t && !value.some((v) => v.toLowerCase() === t.toLowerCase())) onChange([...value, t]);
    setText("");
  };
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {value.map((v) => (
        <span key={v} className="inline-flex h-7 items-center gap-0.5 rounded-md border bg-background ps-2.5 pe-0.5 text-sm">
          {v}
          <button type="button" disabled={disabled} aria-label={`Remove ${v}`} onClick={() => onChange(value.filter((x) => x !== v))} className="grid size-6 place-items-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 disabled:hidden">
            <X className="size-3.5" />
          </button>
        </span>
      ))}
      {!disabled && (
        <form
          className="flex items-center gap-1"
          onSubmit={(e) => {
            e.preventDefault();
            add();
          }}
        >
          <Input id={id} value={text} onChange={(e) => setText(e.target.value)} placeholder="Add one" className="h-7 w-28" />
          <Button type="submit" variant="ghost" size="icon-sm" aria-label="Add" disabled={!text.trim()}>
            <Plus />
          </Button>
        </form>
      )}
    </div>
  );
}
