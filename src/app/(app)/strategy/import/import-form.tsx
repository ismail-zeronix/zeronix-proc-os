"use client";

import { CheckCircle2, FileUp, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { ImportReport } from "@/lib/strategy/import";
import { monthLabel } from "@/lib/strategy/model";
import { errorText } from "@/lib/user-error";
import { importPlan } from "../actions";
import type { Person } from "../item-forms";

type FileRole = { key: string; label: string };

/** The roles listed in the pasted file (for the mapping), or [] when it does not read yet. */
function rolesIn(text: string): FileRole[] {
  try {
    const j = JSON.parse(text) as { roles?: { key?: unknown; label?: unknown }[] };
    return (j.roles ?? []).filter((r) => typeof r.key === "string").map((r) => ({ key: String(r.key), label: String(r.label ?? "") }));
  } catch {
    return [];
  }
}

/**
 * Three steps: paste (or pick) the file, give each role to a founder (an interim one for roles not hired yet), check. The check saves nothing;
 * Apply runs exactly what was checked, and is only offered while the file and choices are the ones checked.
 */
export function ImportForm({ people, saved }: { people: Person[]; saved: Record<string, number | null> }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [roles, setRoles] = useState<Record<string, number | null>>(saved);
  const [monthEnd, setMonthEnd] = useState(true);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [checkedFor, setCheckedFor] = useState("");
  const [busy, setBusy] = useState<"check" | "apply" | null>(null);
  const fileRoles = useMemo(() => rolesIn(text), [text]);
  const valid = new Set(people.map((p) => p.id));
  const mapping = Object.fromEntries(fileRoles.map((r) => [r.key, roles[r.key] != null && valid.has(roles[r.key]!) ? roles[r.key] : null]));
  const signature = JSON.stringify([text.length, text.slice(0, 200), text.slice(-200), mapping, monthEnd]);
  const fresh = !!report && checkedFor === signature;

  const run = async (check: boolean) => {
    setBusy(check ? "check" : "apply");
    try {
      const r = await importPlan(text, { roles: mapping, monthEndDue: monthEnd }, { check });
      if (check) {
        setReport(r);
        setCheckedFor(signature);
      } else {
        toast.success(`Imported: ${r.items.added} added, ${r.items.updated} updated`);
        router.push("/strategy");
      }
    } catch (e) {
      toast.error(errorText(e), { duration: 10_000 });
      if (check) setReport(null);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid gap-4">
      <section className="grid gap-2 rounded-xl border bg-card p-3 md:p-4">
        <h2 className="text-sm font-semibold">1. The file</h2>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-[0.8rem] font-medium hover:bg-muted">
            <FileUp className="size-3.5" /> Pick the .json file
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setText(await f.text());
              }}
            />
          </label>
          <span className="text-xs text-muted-foreground">or paste it below{text ? ` · ${(text.length / 1024).toFixed(0)} KB` : ""}</span>
        </div>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder='{ "schema_version": "1.0", … }' className="h-32 font-mono text-xs" aria-label="Plan file" spellCheck={false} />
      </section>

      {fileRoles.length > 0 && (
        <section className="grid gap-2 rounded-xl border bg-card p-3 md:p-4">
          <h2 className="text-sm font-semibold">2. Who holds each role</h2>
          <p className="text-xs text-muted-foreground">Only founders (admins, and users marked Founder in Admin › Users) can be responsible. Give a role that is not hired yet to an interim founder; its work shows the role, so it can be handed over later.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {fileRoles.map((r) => (
              <label key={r.key} className="grid grid-cols-[3.5rem_1fr_10rem] items-center gap-2 text-sm">
                <span className="font-mono text-xs font-semibold">{r.key}</span>
                <span className="truncate text-muted-foreground" title={r.label}>
                  {r.label}
                </span>
                <NativeSelect value={mapping[r.key] ?? ""} onChange={(e) => setRoles({ ...roles, [r.key]: e.target.value ? Number(e.target.value) : null })} aria-label={`Who holds ${r.key}`}>
                  <NativeSelectOption value="">Nobody yet</NativeSelectOption>
                  {people.map((p) => (
                    <NativeSelectOption key={p.id} value={p.id}>
                      {p.name}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </label>
            ))}
          </div>
          <label className="mt-1 flex items-start gap-2 text-sm">
            <Checkbox checked={monthEnd} onCheckedChange={(c) => setMonthEnd(!!c)} className="mt-0.5" />
            <span>
              Give each task the last day of its planned month as its deadline <span className="text-muted-foreground">(otherwise deadlines stay empty; either way you can change them later)</span>
            </span>
          </label>
        </section>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" pending={busy === "check"} disabled={!text.trim() || !!busy} onClick={() => run(true)}>
          <CheckCircle2 /> Check (saves nothing)
        </Button>
        <Button pending={busy === "apply"} disabled={!fresh || !!busy} onClick={() => run(false)} title={fresh ? undefined : "Check first; a change to the file or the roles needs a new check"}>
          <Upload /> Apply
        </Button>
        {report && !fresh && <span className="text-xs text-muted-foreground">Something changed since the check: check again.</span>}
      </div>

      {report && <Report r={report} people={people} stale={!fresh} />}
    </div>
  );
}

function Report({ r, people, stale }: { r: ImportReport; people: Person[]; stale: boolean }) {
  const name = (id: number | null) => (id == null ? "Nobody yet" : (people.find((p) => p.id === id)?.name ?? "?"));
  const c = r.counts;
  return (
    <section className={`grid gap-3 rounded-xl border bg-card p-3 text-sm md:p-4 ${stale ? "opacity-60" : ""}`} aria-live="polite">
      <h2 className="font-semibold">
        Check result: {r.plan.name} <span className="font-normal text-muted-foreground">({r.plan.key})</span>
      </h2>
      <p>
        {r.plan.exists ? "This file was imported before: the import updates it." : "It comes in new."} Runs {monthLabel(r.plan.startOn)} – {monthLabel(r.plan.endOn)}. {c.plans} plans, {c.tasks} tasks, {c.subtasks} subtasks and {c.kpis} KPIs. No notifications are sent.
      </p>
      <ul className="list-disc space-y-0.5 pl-5">
        <li>
          Items: {r.items.added} to add, {r.items.updated} to update, {r.items.unchanged} unchanged
          {r.items.archived ? `, ${r.items.archived} from the old layout to archive (kept in the history)` : ""}
          {r.items.kept.length ? `, ${r.items.kept.length} kept as they are because they were changed in the app` : ""}.
        </li>
        <li>
          KPIs: {r.kpis.added} to add{r.kpis.updated ? `, ${r.kpis.updated} to update` : ""}. Baselines and targets that the file leaves empty stay empty (“Not measured”).
        </li>
        {r.dueDatesSet > 0 && <li>{r.dueDatesSet} deadlines set to month ends.</li>}
      </ul>
      {r.items.kept.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs font-medium">Kept as changed in the app ({r.items.kept.length})</summary>
          <ul className="mt-1 grid gap-0.5 text-xs text-muted-foreground">
            {r.items.kept.map((k) => (
              <li key={k.externalId}>
                {k.externalId}: {k.title}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="grid gap-1">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase">Plans</h3>
        <ul className="grid gap-x-10 gap-y-0.5 sm:grid-cols-2">
          {r.plans.map((p) => (
            <li key={p.name} className="flex gap-2">
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              <span className="text-xs text-muted-foreground">
                {p.role || "-"} · {p.tasks} tasks
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="grid gap-1">
        <h3 className="text-xs font-semibold text-muted-foreground uppercase">Roles</h3>
        <ul className="grid gap-x-10 gap-y-0.5 sm:grid-cols-2">
          {r.roles.map((x) => (
            <li key={x.key} className="flex gap-2">
              <span className="w-12 font-mono text-xs font-semibold">{x.key}</span>
              <span className={x.userId == null ? "text-muted-foreground italic" : ""}>{name(x.userId)}</span>
              <span className="ml-auto text-xs text-muted-foreground">
                {x.items} items{x.kpis ? ` · ${x.kpis} KPIs` : ""}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
