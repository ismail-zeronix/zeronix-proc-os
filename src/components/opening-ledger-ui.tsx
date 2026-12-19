"use client";

import { ListChecks, Save, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { postExisting, previewExistingDocuments, setCutover } from "@/app/(app)/settings/opening-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sourceLabel } from "@/lib/ledger/journal";
import { errorText } from "@/lib/user-error";

function useRun() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = <T,>(fn: () => Promise<T>, ok: string | ((r: T) => string), after?: (r: T) => void) =>
    start(async () => {
      try {
        const r = await fn();
        toast.success(typeof ok === "function" ? ok(r) : ok);
        after?.(r);
        router.refresh();
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return [pending, run] as const;
}

/** The day the ledger starts. Locked once documents or opening balances are posted. */
export function CutoverForm({ value, locked }: { value: string | null; locked: boolean }) {
  const [pending, run] = useRun();
  const [d, setD] = useState(value ?? "");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input type="date" className="w-44" value={d} disabled={locked} onChange={(e) => setD(e.target.value)} aria-label="The day the books start" />
      {!locked && (
        <Button size="sm" pending={pending} disabled={!d || d === value} onClick={() => run(() => setCutover(d), "Saved")}>
          <Save /> Save
        </Button>
      )}
    </div>
  );
}

/** Posts every document since the start of the books that is not booked yet, after showing what that would be. */
export function BackfillCard() {
  const [pending, run] = useRun();
  const [preview, setPreview] = useState<{ posted: number; byType: Record<string, number> } | null>(null);
  const list = (byType: Record<string, number>) =>
    Object.entries(byType)
      .map(([t, n]) => `${n} ${sourceLabel(t).toLowerCase()}${n === 1 ? "" : "s"}`)
      .join(", ");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button variant="outline" size="sm" pending={pending} onClick={() => run(() => previewExistingDocuments(), (r) => (r.posted ? `${r.posted} entries to post` : "Everything is already posted"), setPreview)}>
        <ListChecks /> Check what is missing
      </Button>
      {preview && (
        <>
          <span className="text-sm">{preview.posted ? `Would post ${preview.posted} entries: ${list(preview.byType)}.` : "Every paper since then is booked."}</span>
          {preview.posted > 0 && (
            <Button size="sm" pending={pending} onClick={() => run(() => postExisting(), (r) => `${r.posted} entries posted`, () => setPreview(null))}>
              <Send /> Post them
            </Button>
          )}
        </>
      )}
    </div>
  );
}
