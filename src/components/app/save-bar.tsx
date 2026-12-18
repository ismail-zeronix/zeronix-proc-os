import { Button } from "@/components/ui/button";

/** Shows only while something typed is not saved yet. One bar for the whole page, always in reach. */
export function SaveBar({ count, onSave, onDiscard, pending, disabled, children }: { count: number; onSave: () => void; onDiscard: () => void; pending?: boolean; disabled?: boolean; /** Something to fill in with the change, such as a reason. */ children?: React.ReactNode }) {
  if (!count) return null;
  return (
    <div role="region" aria-label="Changes not saved" className="sticky bottom-[calc(var(--mobile-nav-h)+0.75rem)] z-20 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border bg-popover px-3 py-2 shadow-(--shadow-pop)">
      <span className="text-sm font-medium text-heading">{count === 1 ? "1 change not saved" : `${count} changes not saved`}</span>
      {children}
      <div className="ms-auto flex gap-2">
        <Button variant="ghost" onClick={onDiscard} disabled={pending}>
          Discard
        </Button>
        <Button onClick={onSave} pending={pending} disabled={disabled}>
          Save
        </Button>
      </div>
    </div>
  );
}
