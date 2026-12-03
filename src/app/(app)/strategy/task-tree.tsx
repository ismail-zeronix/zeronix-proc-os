import Link from "next/link";
import type { ItemRow } from "@/lib/strategy/data";
import { isOverdue } from "@/lib/strategy/progress";
import { DoneBox } from "./item-forms";
import { Due, StatusBadge } from "./strategy-ui";

/** The subtasks under a task row, indented on a guide line: tick to finish, the name opens the task. */
export function SubtaskRows({ subs, nameOf, today }: { subs: ItemRow[]; nameOf: (uid: number | null) => string; today: string }) {
  return (
    <ul className="mt-1 ml-[0.6rem] grid gap-0.5 border-l pl-4">
      {subs.map((s) => (
        <li key={s.id} className="flex min-w-0 items-center gap-2 py-0.5">
          <DoneBox id={s.id} status={s.status} label={s.title} />
          <Link href={`/strategy/tasks/${s.parentId}`} className={`min-w-0 flex-1 truncate text-sm hover:underline ${s.status === "done" || s.status === "cancelled" ? "text-muted-foreground line-through" : ""}`}>
            {s.title}
          </Link>
          {s.ownOwnerId != null && <span className="hidden max-w-32 truncate text-xs text-muted-foreground sm:inline">{nameOf(s.ownOwnerId)}</span>}
          {!["not_started", "done", "in_progress"].includes(s.status) && <StatusBadge status={s.status} reason={s.statusReason} />}
          {s.dueDate && <Due day={s.dueDate} overdue={isOverdue(s, today)} />}
        </li>
      ))}
    </ul>
  );
}
