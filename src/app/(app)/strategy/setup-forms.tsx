"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { deleteMetric, saveMetric, savePulseSettings, saveTemplate } from "./actions";
import type { Person } from "./item-forms";
import { numOrNull, useRun } from "./use-run";

/* ---------- templates ---------- */

export interface TemplateForm {
  id: number;
  label: string;
  description: string;
  steps: string[];
  enabled: boolean;
}

/** Add a template or change one: its name, what it is for, and its usual steps (one per line). */
export function TemplateDialog({ trigger, template }: { trigger: React.ReactElement; template?: TemplateForm }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useRun();
  const from = () => ({ label: template?.label ?? "", description: template?.description ?? "", steps: (template?.steps ?? []).join("\n"), enabled: template?.enabled ?? true });
  const [f, setF] = useState(from());
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setF(from());
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{template ? "Edit template" : "New template"}</DialogTitle>
          <DialogDescription>A template is a category with its usual steps. Used for a plan, the steps become tasks; used for a task, they become subtasks.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const steps = f.steps
              .split("\n")
              .map((x) => x.trim())
              .filter(Boolean);
            run(() => saveTemplate(template?.id ?? null, { label: f.label, description: f.description, steps, enabled: f.enabled }), "Saved", () => setOpen(false));
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="st-label">Name</Label>
            <Input id="st-label" autoFocus value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} maxLength={80} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="st-desc">What it is for (optional)</Label>
            <Input id="st-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} maxLength={300} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="st-steps">Usual steps, one per line</Label>
            <Textarea id="st-steps" value={f.steps} onChange={(e) => setF({ ...f, steps: e.target.value })} className="min-h-32" />
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={f.enabled} onCheckedChange={(c) => setF({ ...f, enabled: !!c })} /> Offer it when adding a plan or task
          </label>
          <Button type="submit" pending={pending} disabled={!f.label.trim()}>
            Save
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Business pulse: the monthly sales target and the word that marks an Eazytime invoice line. */
export function PulseSettingsForm({ target, eazytime }: { target: string; eazytime: string }) {
  const { pending, run } = useRun();
  const [t, setT] = useState(target);
  const [w, setW] = useState(eazytime);
  return (
    <form
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => savePulseSettings({ target: Number(t) || 0, eazytime: w }), "Saved");
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="sf-target">Monthly sales target (AED, before VAT)</Label>
        <Input id="sf-target" inputMode="numeric" value={t} onChange={(e) => setT(e.target.value.replace(/[^\d]/g, ""))} placeholder="e.g. 250000" className="w-44" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="sf-eazy">Eazytime invoice lines contain</Label>
        <Input id="sf-eazy" value={w} onChange={(e) => setW(e.target.value)} placeholder="eazytime" className="w-44" />
      </div>
      <Button type="submit" variant="outline" pending={pending} disabled={t === target && w === eazytime}>
        Save
      </Button>
    </form>
  );
}

/* ---------- KPIs ---------- */

export interface MetricForm {
  id: number;
  name: string;
  unit: string;
  kind: "lead" | "lag";
  source: string;
  period: "week" | "month" | "quarter" | "year";
  baseline: number | null;
  target: number | null;
  direction: "up" | "down";
  ownerId: number | null;
  notes: string;
}

export function MetricDialog({ trigger, metric, people }: { trigger: React.ReactElement; metric?: MetricForm; people: Person[] }) {
  const [open, setOpen] = useState(false);
  const { pending, run } = useRun();
  const from = () => ({
    name: metric?.name ?? "",
    unit: metric?.unit ?? "",
    kind: metric?.kind ?? ("lag" as "lead" | "lag"),
    source: metric?.source ?? "manual",
    period: metric?.period ?? ("month" as MetricForm["period"]),
    baseline: metric?.baseline == null ? "" : String(metric.baseline),
    target: metric?.target == null ? "" : String(metric.target),
    direction: metric?.direction ?? ("up" as "up" | "down"),
    ownerId: metric?.ownerId ?? null,
    notes: metric?.notes ?? "",
  });
  const [f, setF] = useState(from());
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setF(from());
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{metric ? "Edit KPI" : "New KPI"}</DialogTitle>
          <DialogDescription>A lag KPI is a result (net profit); a lead KPI is an action that drives it (quotes sent). Where the portal has the number, Pulse shows it live.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => saveMetric(metric?.id ?? null, { ...f, baseline: numOrNull(f.baseline), target: numOrNull(f.target) }), "Saved", () => setOpen(false));
          }}
        >
          <div className="grid gap-3 sm:grid-cols-[1fr_8rem]">
            <div className="grid gap-1.5">
              <Label htmlFor="sm-name">Name</Label>
              <Input id="sm-name" autoFocus value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={300} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sm-unit">Unit</Label>
              <Input id="sm-unit" value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="AED, %, customers" maxLength={20} />
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="sm-kind">Kind</Label>
              <NativeSelect id="sm-kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as "lead" | "lag" })}>
                <NativeSelectOption value="lag">Lag (a result)</NativeSelectOption>
                <NativeSelectOption value="lead">Lead (an action)</NativeSelectOption>
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sm-period">Measured per</Label>
              <NativeSelect id="sm-period" value={f.period} onChange={(e) => setF({ ...f, period: e.target.value as MetricForm["period"] })}>
                <NativeSelectOption value="week">Week</NativeSelectOption>
                <NativeSelectOption value="month">Month</NativeSelectOption>
                <NativeSelectOption value="quarter">Quarter</NativeSelectOption>
                <NativeSelectOption value="year">Year</NativeSelectOption>
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sm-dir">Better when</Label>
              <NativeSelect id="sm-dir" value={f.direction} onChange={(e) => setF({ ...f, direction: e.target.value as "up" | "down" })}>
                <NativeSelectOption value="up">Higher</NativeSelectOption>
                <NativeSelectOption value="down">Lower</NativeSelectOption>
              </NativeSelect>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="sm-base">Baseline</Label>
              <Input id="sm-base" type="number" step="any" value={f.baseline} onChange={(e) => setF({ ...f, baseline: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sm-target">Target</Label>
              <Input id="sm-target" type="number" step="any" value={f.target} onChange={(e) => setF({ ...f, target: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="sm-owner">Owner</Label>
              <NativeSelect id="sm-owner" value={f.ownerId ?? ""} onChange={(e) => setF({ ...f, ownerId: e.target.value ? Number(e.target.value) : null })}>
                <NativeSelectOption value="">Vacant</NativeSelectOption>
                {people.map((p) => (
                  <NativeSelectOption key={p.id} value={p.id}>
                    {p.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="sm-source">Where the number comes from</Label>
              <Input id="sm-source" value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} placeholder="manual, Accounts, CRM" maxLength={60} />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="sm-notes">How it is counted (optional)</Label>
            <Textarea id="sm-notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="min-h-12" />
          </div>
          <Button type="submit" pending={pending} disabled={!f.name.trim()}>
            {metric ? "Save" : "Add KPI"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteMetric({ id, name }: { id: number; name: string }) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="icon-sm" variant="ghost" className="text-muted-foreground" aria-label={`Delete ${name}`} pending={pending} onClick={() => setOpen(true)}>
        <Trash2 />
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{name}”?</AlertDialogTitle>
            <AlertDialogDescription>The KPI definition is removed. Nothing else changes.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => run(() => deleteMetric(id), "Deleted")}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
