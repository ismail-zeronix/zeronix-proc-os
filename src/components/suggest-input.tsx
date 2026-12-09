"use client";

import { useState, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/**
 * A search box whose matches float below it (over the page, so nothing under it moves). ↑ ↓ to move, Enter to pick,
 * Esc to close. The matches come from the caller (its own query); `empty` is shown when there are none.
 */
export function SuggestInput<T>({
  id,
  value,
  onValueChange,
  items,
  itemKey,
  renderItem,
  onPick,
  empty,
  placeholder,
  onFocus,
  className,
  autoFocus = false,
  onEnter,
}: {
  id: string;
  value: string;
  onValueChange: (v: string) => void;
  items: readonly T[];
  itemKey: (item: T) => string | number;
  renderItem: (item: T) => ReactNode;
  onPick: (item: T) => void;
  /** Shown in the list when nothing matches (null: the list stays closed). */
  empty?: ReactNode;
  placeholder?: string;
  onFocus?: () => void;
  className?: string;
  autoFocus?: boolean;
  /** Enter while no match is listed (a barcode scanner is faster than the list). */
  onEnter?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const act = Math.min(active, Math.max(items.length - 1, 0));
  const show = open && (items.length > 0 || !!empty);
  const pick = (item: T) => {
    onPick(item);
    setOpen(false);
  };
  return (
    <div className={cn("relative min-w-0", className)}>
      <Input
        id={id}
        value={value}
        onChange={(e) => {
          onValueChange(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => {
          setOpen(true);
          onFocus?.();
        }}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && show) {
            e.preventDefault();
            setOpen(false);
          } else if (!show || !items.length) {
            if (e.key === "ArrowDown") setOpen(true);
            else if (e.key === "Enter" && onEnter) {
              e.preventDefault();
              onEnter();
            }
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((act + 1) % items.length);
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((act - 1 + items.length) % items.length);
          } else if (e.key === "Enter") {
            e.preventDefault();
            pick(items[act]);
          }
        }}
        role="combobox"
        aria-expanded={show}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={placeholder}
        autoFocus={autoFocus}
      />
      {show && (
        <div id={`${id}-list`} role="listbox" className="absolute inset-x-0 top-full z-50 mt-1 max-h-72 min-w-72 overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-lg ring-1 ring-foreground/10">
          {items.length ? (
            items.map((item, i) => (
              <button
                key={itemKey(item)}
                type="button"
                role="option"
                aria-selected={i === act}
                // keep the focus in the box, so the click lands before the list closes
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(item)}
                className={cn("grid w-full rounded-md px-2.5 py-1.5 text-left text-sm leading-tight", i === act && "bg-muted")}
              >
                {renderItem(item)}
              </button>
            ))
          ) : (
            <p className="px-2.5 py-1.5 text-xs text-muted-foreground">{empty}</p>
          )}
        </div>
      )}
    </div>
  );
}
