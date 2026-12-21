"use client";

import { Check, ChevronDown, Search } from "lucide-react";
import { Children, Fragment, isValidElement, useEffect, useId, useMemo, useRef, useState } from "react";
import { ListKeys } from "@/components/key-hints";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NativeSelectOptGroup, NativeSelectOption } from "@/components/ui/native-select";
import { cn } from "cn";

interface Opt {
  value: string;
  label: string;
  group?: string;
  disabled?: boolean;
}

/** The words inside an option, however they were written (text, numbers, nested elements). */
function textOf(node: React.ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: React.ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

/** The options of a <NativeSelect>'s children: <NativeSelectOption>/<option>, inside <NativeSelectOptGroup>/<optgroup> or fragments. */
function readOptions(children: React.ReactNode, group?: string, out: Opt[] = []): Opt[] {
  Children.forEach(children, (c) => {
    if (!isValidElement<{ children?: React.ReactNode; value?: unknown; label?: string; disabled?: boolean }>(c)) return;
    if (c.type === Fragment) readOptions(c.props.children, group, out);
    else if (c.type === NativeSelectOptGroup || c.type === "optgroup") readOptions(c.props.children, c.props.label, out);
    else if (c.type === NativeSelectOption || c.type === "option") out.push({ value: String(c.props.value ?? textOf(c.props.children)), label: textOf(c.props.children), group, disabled: c.props.disabled });
  });
  return out;
}

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");

export interface SearchSelectProps {
  id?: string;
  name?: string;
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (e: { target: { value: string } }) => void;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  "aria-label"?: string;
  size?: "sm" | "default";
  children: React.ReactNode;
}

/**
 * A dropdown you can search: the same options as <NativeSelect> (swap the tag, keep the children), but it opens a list
 * with a search box. Type to filter (every word must match), ↑ ↓ to move, Enter or Tab to choose, Esc to close. A
 * letter typed on the closed button opens it with that letter searched. For lists that grow (accounts, people,
 * contacts); short fixed lists stay native selects.
 */
export function SearchSelect({ id, name, value, defaultValue, onChange, disabled, required, className, "aria-label": ariaLabel, size = "default", children }: SearchSelectProps) {
  const options = useMemo(() => readOptions(children), [children]);
  const controlled = value !== undefined;
  const [own, setOwn] = useState(defaultValue !== undefined ? String(defaultValue) : (options[0]?.value ?? ""));
  const current = controlled ? String(value) : own;
  const picked = options.find((o) => o.value === current);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [mark, setMark] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();

  const words = norm(query).split(/\s+/).filter(Boolean);
  const shown = options.filter((o) => !o.disabled || o.value === current).filter((o) => words.every((w) => norm(`${o.label} ${o.group ?? ""}`).includes(w)));

  useEffect(() => {
    list.current?.querySelector("[data-marked]")?.scrollIntoView({ block: "nearest" });
  }, [mark, open]);

  const choose = (o: Opt | undefined) => {
    if (!o || o.disabled) return;
    setOpen(false);
    setQuery("");
    if (o.value === current) return;
    if (!controlled) setOwn(o.value);
    onChange?.({ target: { value: o.value } });
  };

  return (
    <div className={cn("relative w-fit min-w-0", className)} data-slot="native-select-wrapper">
      {name && <input type="hidden" name={name} value={current} required={required} />}
      <Popover
        open={open}
        onOpenChange={(o) => {
          setOpen(o);
          if (!o) setQuery("");
          // opening marks the chosen option
          else if (!query) setMark(Math.max(0, options.filter((x) => !x.disabled || x.value === current).findIndex((x) => x.value === current)));
        }}
      >
        <PopoverTrigger
          id={id}
          disabled={disabled}
          aria-label={ariaLabel}
          aria-haspopup="listbox"
          data-slot="select-trigger"
          onKeyDown={(e) => {
            if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
              e.preventDefault();
              setQuery(e.key);
              setMark(0);
              setOpen(true);
            } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setOpen(true);
            }
          }}
          className={cn(
            "flex w-full min-w-0 items-center gap-2 rounded-lg border border-input bg-transparent pr-8 pl-2.5 text-left text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
            size === "sm" ? "h-7" : "h-8"
          )}
        >
          <span className={cn("min-w-0 flex-1 truncate", !picked && "text-muted-foreground")}>{picked?.label || "Choose…"}</span>
          <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-(--anchor-width) min-w-60 gap-0 overflow-hidden p-0">
          <div className="flex items-center gap-2 border-b px-2.5">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <input
              autoFocus
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-label="Search the list"
              placeholder="Search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setMark(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  if (!shown.length) return;
                  setMark((m) => (m + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length);
                } else if (e.key === "Enter" || (e.key === "Tab" && shown.length)) {
                  e.preventDefault();
                  choose(shown[mark]);
                } else if (e.key === "Home" || e.key === "End") {
                  e.preventDefault();
                  setMark(e.key === "Home" ? 0 : shown.length - 1);
                }
              }}
              className="h-9 w-full min-w-0 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <div ref={list} id={listId} role="listbox" className="max-h-72 overflow-y-auto p-1">
            {shown.length === 0 && <p className="px-2 py-3 text-center text-xs text-muted-foreground">Nothing matches “{query}”</p>}
            {shown.map((o, i) => {
              const head = o.group && o.group !== shown[i - 1]?.group ? o.group : null;
              return (
                <Fragment key={`${o.group ?? ""}:${o.value}`}>
                  {head && <p className="px-2 pt-2 pb-0.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{head}</p>}
                  <div
                    role="option"
                    aria-selected={o.value === current}
                    aria-disabled={o.disabled || undefined}
                    data-marked={i === mark ? "" : undefined}
                    onMouseMove={() => i !== mark && setMark(i)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => choose(o)}
                    className={cn("relative flex min-h-8 cursor-default items-center gap-2 rounded-md px-2 text-sm", o.disabled && "opacity-50")}
                  >
                    <span className="min-w-0 flex-1 truncate">{o.label}</span>
                    {o.value === current && <Check className="size-4 shrink-0 text-primary" />}
                  </div>
                </Fragment>
              );
            })}
          </div>
          <ListKeys />
        </PopoverContent>
      </Popover>
    </div>
  );
}
