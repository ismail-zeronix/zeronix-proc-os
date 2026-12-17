"use client";

import { FilePen, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { deleteDraft } from "@/app/(app)/sales/editor-actions";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { DraftRow } from "@/lib/doc-drafts";
import { money } from "@/lib/quotation";
import { errorText } from "@/lib/user-error";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });

export function DraftsMenu({ rows, path }: { rows: DraftRow[]; path: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const shared = rows.some((d) => d.shared);
  return (
    <Popover>
      <PopoverTrigger render={<Button type="button" variant="outline" size="sm" title={shared ? "Bills Claude entered, to check and save, and what you typed and did not save yet." : "What you typed and did not save yet. Only you see these."} />}>
        <FilePen /> Drafts ({rows.length})
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-96 w-80 gap-0 overflow-y-auto p-1">
        {rows.map((d) => (
          <div key={d.id} className="flex items-center gap-1 rounded-md hover:bg-muted/60">
            <Link href={d.docId ? `${path}/${d.docId}?edit=1` : `${path}/new?draft=${d.id}`} className="grid min-w-0 flex-1 px-2.5 py-1.5 text-sm leading-tight">
              <span className="truncate font-medium">{d.title}</span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {money(d.total)} · {when(d.savedAt)}
                {d.docId ? " · unsaved changes" : d.shared ? " · from Claude" : ""}
              </span>
            </Link>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              disabled={pending}
              aria-label={`Delete draft ${d.title}`}
              title="Delete this draft"
              className="text-muted-foreground hover:text-destructive"
              onClick={() =>
                (!d.shared || confirm(`Delete the draft bill "${d.title}" and its scans? The whole accounts team loses it.`)) &&
                start(async () => {
                  try {
                    await deleteDraft(d.id);
                    router.refresh();
                  } catch (e) {
                    toast.error(errorText(e));
                  }
                })
              }
            >
              <Trash2 />
            </Button>
          </div>
        ))}
        <p className="px-2.5 py-1.5 text-xs text-muted-foreground">{shared ? "Bills from Claude are seen by everyone with Accounts and stay until saved or deleted. Your own drafts: only you, 30 days." : "Only you see these. Kept for 30 days."}</p>
      </PopoverContent>
    </Popover>
  );
}
