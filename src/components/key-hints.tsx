import { ArrowDown, ArrowUp, CornerDownLeft } from "lucide-react";

/** One key, as it looks on the keyboard. */
export function Key({ children }: { children: React.ReactNode }) {
  return <kbd className="inline-flex h-4.5 min-w-4.5 items-center justify-center rounded border bg-card px-1 font-sans text-[10px] leading-none font-medium text-foreground [&_svg]:size-3">{children}</kbd>;
}

/** Under a list that opens while typing: how to use it without the mouse. Not on a phone. */
export function ListKeys({ enter = "choose", children }: { enter?: string; children?: React.ReactNode }) {
  return (
    <div aria-hidden className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t bg-surface-sunken px-2.5 py-1.5 text-[11px] text-muted-foreground max-sm:hidden">
      <span className="flex items-center gap-1">
        <Key>
          <ArrowUp />
        </Key>
        <Key>
          <ArrowDown />
        </Key>
        move
      </span>
      <span className="flex items-center gap-1">
        <Key>
          <CornerDownLeft />
        </Key>
        {enter}
      </span>
      <span className="flex items-center gap-1">
        <Key>Esc</Key> close
      </span>
      {children}
    </div>
  );
}

/** The next marked row of `count`, going round at both ends. -1 is "nothing marked". */
export const step = (at: number, key: string, count: number): number => (count ? (key === "ArrowDown" ? (at + 1) % count : at <= 0 ? count - 1 : at - 1) : -1);

/** The pointer marks a row only when it moves: a list scrolled by the arrow keys must not jump to whatever lies under it. */
export const marksOnMove = (mark: () => void) => ({ onMouseMove: (e: React.MouseEvent) => void ((e.movementX || e.movementY) && mark()) });
