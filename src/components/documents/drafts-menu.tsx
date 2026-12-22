"use client";

import { FilePen, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { deleteDraft, saveDraft } from "@/app/(app)/drafts/actions";
import { useMoney } from "@/components/app/company-context";
import { useSave } from "@/components/app/use-save";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DRAFT_KINDS, type DraftKind } from "@/lib/draft-kinds";
import type { DraftRow } from "@/lib/drafts";

const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });

/** "Drafts 2" over a list: what this person started and has not issued yet. Nothing started, no button. */
export function DraftsMenu({ kind, rows }: { kind: DraftKind; rows: DraftRow[] }) {
  const { money } = useMoney();
  const [pending, save] = useSave();
  const router = useRouter();
  const { path, noun } = DRAFT_KINDS[kind];
  if (!rows.length) return null;
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" size="sm" title={`Your ${noun}s not finished yet`} />}>
        <FilePen /> Drafts <span className="text-muted-foreground tabular-nums">{rows.length}</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-1">
        <ul className="grid max-h-80 overflow-y-auto">
          {rows.map((d) => (
            <li key={d.id} className="flex items-center gap-1 rounded-md hover:bg-muted">
              <Link href={`${path}?draft=${d.id}`} className="grid min-w-0 flex-1 gap-0.5 px-2 py-1.5">
                <span className="flex items-baseline gap-2 text-sm">
                  <span className="min-w-0 flex-1 truncate font-medium">{d.label || "No name yet"}</span>
                  {d.total > 0 && <span className="shrink-0 text-xs tabular-nums">{money(d.total)}</span>}
                </span>
                <span className="text-xs text-muted-foreground">{when(d.updatedAt)}</span>
              </Link>
              <Button variant="ghost" size="icon-sm" disabled={pending} aria-label={`Delete the draft for ${d.label || "nobody yet"}`} title="Delete this draft" onClick={() => save(() => deleteDraft(kind, d.id), "Draft deleted", { undo: async (r) => { if (r) await saveDraft({ id: null, kind, ...r }); router.refresh(); } })}>
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
        <p className="px-2 py-1.5 text-xs text-muted-foreground">Only you see these. A draft has no number and is not in the books.</p>
      </PopoverContent>
    </Popover>
  );
}
