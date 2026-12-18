"use client";

import { useState } from "react";
import { saveNotifyRules } from "@/app/(app)/settings/notify-actions";
import { Block, DENSE } from "@/components/app/page";
import { useSave } from "@/components/app/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { RuleConfig, RuleDef } from "@/lib/notifications/rules";
import { PRIORITY_DOT, PRIORITY_LABEL } from "@/lib/notifications/types";

function Count({ label, value, onChange, unit, disabled }: { label: string; value: number; onChange: (v: number) => void; unit: string; disabled: boolean }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Input aria-label={label} type="number" min={0} step="any" disabled={disabled} className="h-7 w-16 px-1.5 text-end" value={Number.isFinite(value) ? value : 0} onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))} />
      <span className="text-xs text-muted-foreground">{unit}</span>
    </span>
  );
}

/** What the app warns about and after how long. An alert goes away by itself once the work is done. */
export function AlertsPart({ rules, configs, edit, mailReady }: { rules: RuleDef[]; configs: Record<string, RuleConfig>; edit: boolean; mailReady: boolean }) {
  const [f, setF] = useState(configs);
  const [pending, save] = useSave();
  const set = (key: string, patch: Partial<RuleConfig>) => setF({ ...f, [key]: { ...f[key], ...patch } });
  const unit = (r: RuleDef) => (r.mode === "date" ? "days" : r.unit === "days" ? "working days" : "working hours");
  const changed = JSON.stringify(f) !== JSON.stringify(configs);
  return (
    <div className="grid gap-3">
      {!mailReady && <p className="text-xs text-muted-foreground">Emails do not go out yet: our mailbox is not set up. Alerts show in the app.</p>}
      <Block
        title="What to watch"
        hint="First a reminder, then late, then urgent. 0 switches a step off."
        flush
        action={
          changed && (
            <span className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setF(configs)}>
                Discard
              </Button>
              <Button size="sm" pending={pending} onClick={() => save(() => saveNotifyRules(Object.fromEntries(rules.map((r) => [r.key, f[r.key]]))), "Alerts saved")}>
                Save
              </Button>
            </span>
          )
        }
      >
        <Table cards className={DENSE}>
          <TableHeader>
            <TableRow>
              <TableHead className="w-12">On</TableHead>
              <TableHead>Alert</TableHead>
              <TableHead>Late after</TableHead>
              <TableHead>Reminder before</TableHead>
              <TableHead>Urgent after</TableHead>
              <TableHead>Goes to</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rules.map((r) => {
              const c = f[r.key];
              const off = !c.enabled || !edit;
              return (
                <TableRow key={r.key} className={c.enabled ? "" : "opacity-60"}>
                  <TableCell>
                    <Switch checked={c.enabled} disabled={!edit} onCheckedChange={(v) => set(r.key, { enabled: v })} aria-label={r.label} />
                  </TableCell>
                  <TableCell className="max-w-md whitespace-normal">
                    <span className="block font-medium text-heading">{r.label}</span>
                    <span className="block text-xs text-muted-foreground">{r.help}</span>
                  </TableCell>
                  <TableCell>{r.mode === "timer" ? <Count label={`${r.label}: late after`} value={c.limit} onChange={(v) => set(r.key, { limit: v })} unit={unit(r)} disabled={off} /> : <span className="text-xs text-muted-foreground">{r.mode === "moment" ? "The time on the deal" : "The date on it"}</span>}</TableCell>
                  <TableCell>
                    <Count label={`${r.label}: reminder before`} value={c.warn} onChange={(v) => set(r.key, { warn: v })} unit={r.mode === "date" ? "days" : "hours"} disabled={off} />
                  </TableCell>
                  <TableCell>
                    <Count label={`${r.label}: urgent after`} value={c.escalate} onChange={(v) => set(r.key, { escalate: v })} unit={r.mode === "moment" ? "working hours" : unit(r)} disabled={off} />
                  </TableCell>
                  <TableCell className="text-xs whitespace-normal text-muted-foreground">
                    <span className="flex items-center gap-1.5" title={`When late: ${PRIORITY_LABEL[r.priority.due]}`}>
                      <span className={`size-1.5 shrink-0 rounded-full ${PRIORITY_DOT[r.priority.due]}`} /> {r.to}
                    </span>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Block>
    </div>
  );
}
