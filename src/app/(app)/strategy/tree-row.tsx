"use client";

import { ChevronRight } from "lucide-react";
import { useState } from "react";

/** A task row of a tree: the chevron folds its subtasks away or shows them. A task with no subtasks has no chevron. */
export function TreeRow({ head, children, count, defaultOpen = true, label }: { head: React.ReactNode; children?: React.ReactNode; count: number; defaultOpen?: boolean; label: string }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <li className="py-1.5">
      <div className="flex items-center gap-1.5">
        {count > 0 ? (
          <button
            type="button"
            className="-ml-1 inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            aria-expanded={open}
            aria-label={`${open ? "Hide" : "Show"} the subtasks of ${label}`}
            onClick={() => setOpen(!open)}
          >
            <ChevronRight className={`size-4 transition-transform ${open ? "rotate-90" : ""}`} />
          </button>
        ) : (
          <span className="-ml-1 size-6 shrink-0" aria-hidden />
        )}
        {head}
      </div>
      {open && count > 0 && children}
    </li>
  );
}
