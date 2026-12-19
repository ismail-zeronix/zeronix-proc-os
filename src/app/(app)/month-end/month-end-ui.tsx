"use client";

import { Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { setLockDate } from "@/app/(app)/settings/book-actions";
import { useSave } from "@/components/app/use-save";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { longDay } from "@/lib/quotation";

export function MonthPicker({ value, months }: { value: string; months: { month: string; label: string; closed: boolean }[] }) {
  const router = useRouter();
  return (
    <NativeSelect size="sm" aria-label="Month" value={value} onChange={(e) => router.push(`/month-end?month=${e.target.value}`)}>
      {months.map((m) => (
        <NativeSelectOption key={m.month} value={m.month}>
          {m.label}
          {m.closed ? " · closed" : ""}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}

/** Closing is the lock date. What is still open is named first: the accountant may close all the same. */
export function CloseMonth({ label, to, open, alsoCloses }: { label: string; to: string; open: string[]; alsoCloses: string[] }) {
  const [pending, save] = useSave();
  const [shown, setShown] = useState(false);
  return (
    <Dialog open={shown} onOpenChange={setShown}>
      <DialogTrigger
        render={
          <Button size="sm">
            <Lock /> Close {label}
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Close {label}?</DialogTitle>
          <DialogDescription>
            Nothing can be entered, changed or cancelled up to {longDay(to)} any more. A correction goes into the next month.
            {alsoCloses.length > 0 && ` This closes ${alsoCloses.length > 2 ? `the ${alsoCloses.length} months` : alsoCloses.join(" and ")} before it too.`}
          </DialogDescription>
        </DialogHeader>
        {open.length > 0 && (
          <div className="rounded-lg border border-warning/40 bg-warning-subtle px-3 py-2 text-sm">
            <p className="font-medium text-warning-fg">Still open</p>
            <ul className="list-disc ps-4">
              {open.map((o) => (
                <li key={o}>{o}</li>
              ))}
            </ul>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => setShown(false)}>
            Not yet
          </Button>
          <Button pending={pending} onClick={() => save(() => setLockDate(to, `Month end ${label}`), `${label} is closed`, { after: () => setShown(false) })}>
            {open.length ? "Close it all the same" : "Close the month"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
