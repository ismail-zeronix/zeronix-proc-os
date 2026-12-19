"use client";

import { Merge } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { likelyDoubles, mergeContact, planMerge } from "@/app/(app)/contacts/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import type { Similar } from "@/lib/contacts/fields";
import type { MergePlan } from "@/lib/contacts/merge";
import { errorText } from "@/lib/user-error";
import { ContactPicker, type PickedContact } from "./contact-picker";
import type { Role } from "./contact-window";

/** "Merge": another record of the same company is folded into this one. The plan is shown before anything moves. */
export function MergeContactButton({ id, name, role }: { id: number; name: string; role: Role }) {
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState<PickedContact | null>(null);
  const [likely, setLikely] = useState<Similar[]>([]);
  const [plan, setPlan] = useState<MergePlan | null>(null);
  const [busy, start] = useTransition();
  const pick = (c: PickedContact | null) => {
    setOther(c);
    setPlan(null);
    if (c)
      start(async () => {
        try {
          setPlan(await planMerge(id, c.id));
        } catch (e) {
          toast.error(errorText(e));
          setOther(null);
        }
      });
  };
  const show = (o: boolean) => {
    setOpen(o);
    if (!o) return;
    setOther(null);
    setPlan(null);
    likelyDoubles(id).then(setLikely, () => setLikely([]));
  };
  const merge = () =>
    start(async () => {
      try {
        await mergeContact(id, other!.id);
        toast.success(`${other!.name} is now part of ${name}`);
        setOpen(false);
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return (
    <Dialog open={open} onOpenChange={show}>
      <DialogTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Merge with another record" title="Merge with another record of the same company" />}>
        <Merge />
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg" initialFocus={false}>
        <DialogHeader>
          <DialogTitle>Merge into {name}</DialogTitle>
          <DialogDescription>Is the same company here twice? Pick the other record. Its papers, people and notes come here, and the other record is removed.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="mg-other">The other record</Label>
            <ContactPicker id="mg-other" role={role} value={other} onChange={pick} otherThan={id} placeholder="Name, tax number or phone" />
          </div>
          {!other && likely.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
              Looks the same:
              {likely.map((s) => (
                <Button key={s.id} size="xs" variant="outline" title={s.why} onClick={() => pick({ id: s.id, name: s.name })}>
                  {s.name}
                </Button>
              ))}
            </div>
          )}
          {plan?.problem && <p className="rounded-lg border border-danger/40 bg-danger-subtle px-3 py-2 text-sm text-danger-fg">{plan.problem}</p>}
          {plan && !plan.problem && (
            <div className="grid gap-2 text-sm">
              <p>
                <span className="text-muted-foreground">Comes here: </span>
                {plan.moves.length ? plan.moves.join(", ") : "no papers, only its details"}
              </p>
              {plan.taken.length > 0 && (
                <p>
                  <span className="text-muted-foreground">Filled in from it: </span>
                  {plan.taken.join(", ")}
                </p>
              )}
              {plan.differ.length > 0 && (
                <div className="overflow-x-auto rounded-lg border">
                  <table className="w-full text-xs [&_td]:px-2.5 [&_td]:py-1.5 [&_th]:px-2.5 [&_th]:py-1.5 [&_th]:text-start [&_th]:font-medium [&_th]:text-muted-foreground">
                    <thead className="border-b">
                      <tr>
                        <th>Different in both</th>
                        <th>Stays</th>
                        <th>Goes into a note</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {plan.differ.map((d) => (
                        <tr key={d.label} className="align-top">
                          <td className="text-muted-foreground">{d.label}</td>
                          <td className="break-words text-heading">{d.kept}</td>
                          <td className="break-words">{d.dropped}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="text-xs text-muted-foreground">Papers already issued keep the name and address printed on them. A merge cannot be undone.</p>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button pending={busy} disabled={!plan || !!plan.problem} onClick={merge}>
            Merge the two
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
