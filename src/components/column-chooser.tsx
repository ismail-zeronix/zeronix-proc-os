"use client";

import { Columns3 } from "lucide-react";
import { isValidElement, useSyncExternalStore, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/**
 * Which columns of a list a person hides, kept in this browser per list (`cols:<list>`). The first column (the
 * document or the name) always shows; a column without a readable name cannot be hidden.
 */
const KEY = (list: string) => `cols:${list}`;
const EVENT = "zx-columns";

function read(list: string): string {
  try {
    return localStorage.getItem(KEY(list)) ?? "";
  } catch {
    return "";
  }
}

/** The names of the hidden columns of `list` ("" on the server and before anything is hidden). */
export function useHiddenColumns(list: string | undefined): Set<string> {
  const raw = useSyncExternalStore(
    (cb) => {
      window.addEventListener(EVENT, cb);
      window.addEventListener("storage", cb);
      return () => {
        window.removeEventListener(EVENT, cb);
        window.removeEventListener("storage", cb);
      };
    },
    () => (list ? read(list) : ""),
    () => "",
  );
  return new Set(raw ? (JSON.parse(raw) as string[]) : []);
}

function save(list: string, hidden: Set<string>) {
  try {
    if (hidden.size) localStorage.setItem(KEY(list), JSON.stringify([...hidden]));
    else localStorage.removeItem(KEY(list));
  } catch {
    // private mode: the choice lasts until the page is left
  }
  window.dispatchEvent(new Event(EVENT));
}

/** A column header's words: plain text, or the `label` of a sort header. */
export function columnName(label: ReactNode): string | null {
  if (typeof label === "string") return label;
  if (isValidElement(label)) {
    const l = (label.props as { label?: unknown }).label;
    if (typeof l === "string") return l;
  }
  return null;
}

export function ColumnChooser({ list, names }: { list: string; names: (string | null)[] }) {
  const hidden = useHiddenColumns(list);
  const choosable = names.slice(1).filter((n): n is string => !!n);
  if (!choosable.length) return null;
  const toggle = (n: string) => {
    const next = new Set(hidden);
    if (next.has(n)) next.delete(n);
    else next.add(n);
    save(list, next);
  };
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="sm" className="hidden md:inline-flex" />} aria-label="Choose the columns">
        <Columns3 /> Columns{hidden.size > 0 && <span className="text-muted-foreground">({hidden.size} hidden)</span>}
      </PopoverTrigger>
      <PopoverContent align="end" side="top" className="w-52 p-2">
        <p className="px-1 pb-1.5 text-xs font-medium text-muted-foreground">Show these columns</p>
        <div className="grid gap-0.5">
          {choosable.map((n) => (
            <label key={n} className="flex h-7 cursor-pointer items-center gap-2 rounded-md px-1 text-sm hover:bg-muted">
              <Checkbox checked={!hidden.has(n)} onCheckedChange={() => toggle(n)} />
              {n}
            </label>
          ))}
        </div>
        {hidden.size > 0 && (
          <Button variant="ghost" size="sm" className="mt-1 w-full" onClick={() => save(list, new Set())}>
            Show all
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}
