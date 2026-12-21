"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Package, Plus } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { saveItem } from "@/app/(app)/items/actions";
import { useCompany, useMoney } from "@/components/app/company-context";
import { useSave } from "@/components/app/use-save";
import { ItemChip, itemOfCode, looksScanned, newItem } from "@/components/item-picker";
import { ListKeys, marksOnMove, step } from "@/components/key-hints";
import { Input } from "@/components/ui/input";
import type { PickedItem } from "@/lib/items-data";

/**
 * The first field of a document line. Type, and items that match the words, the code or the part number are offered
 * below: arrow keys and Enter (or Tab, or a click) take one, with its price and VAT code. On an empty line the down arrow
 * opens the items sold most. Plain words are fine too. Once an item
 * is taken the words can still be changed; a scanned barcode takes its item at once; the code under the line shows which item it is, and its cross lets go of it.
 */
export function ItemField({ value, sku, onText, onPick, onUnlink, kind = "goods", placeholder, autoFocus, items: search = true, children }: {
  value: string;
  sku: string | null | undefined;
  onText: (v: string) => void;
  onPick: (item: PickedItem) => void;
  onUnlink: () => void;
  /** What "add as a new item" makes. */
  kind?: "goods" | "service";
  placeholder?: string;
  autoFocus?: boolean;
  /** False for a line that is never an item (an opening balance). */
  items?: boolean;
  children?: React.ReactNode;
}) {
  const { money } = useMoney();
  const { rights, sellFirst, refLabel } = useCompany();
  /** Selling before buying, a new goods item needs its maker's code first: it is what finds the item next time. */
  const [asking, setAsking] = useState(false);
  const [ref, setRef] = useState("");
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  /** -1: nothing marked, so Enter never swaps typed words for an item by surprise. */
  const [at, setAt] = useState(-1);
  const [q, setQ] = useState("");
  /** The down arrow on an empty line: the items sold most. */
  const [usual, setUsual] = useState(false);
  const [adding, save] = useSave();
  const typed = value.trim();
  useEffect(() => {
    const t = setTimeout(() => setQ(typed.slice(0, 80)), 180);
    return () => clearTimeout(t);
  }, [typed]);
  const browse = usual && !typed;
  const on = search && !sku && open && (browse || q.length >= 2);
  const hits = useQuery<{ items: PickedItem[] }>({
    queryKey: ["item-picker", browse ? "" : q],
    queryFn: () => fetch(browse ? "/api/items/search?usual=1" : `/api/items/search?q=${encodeURIComponent(q)}`).then((r) => r.json()),
    enabled: on,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
  const rows = hits.data?.items ?? [];
  const mayAdd = rights.includes("items.make") && typed.length >= 2 && !rows.some((i) => i.name.toLowerCase() === typed.toLowerCase());
  const shown = on && !!hits.data && (rows.length > 0 || mayAdd);
  const count = rows.length + (mayAdd ? 1 : 0);
  useEffect(() => {
    if (shown && at >= 0) document.getElementById(`${listId}-${at}`)?.scrollIntoView({ block: "nearest" });
  }, [shown, at, listId]);
  /** On to the quantity of this line, marked, so it can be typed over. */
  const onward = () => {
    const next = box.current?.closest("[data-line]")?.querySelector<HTMLInputElement>("[data-cells] input");
    next?.focus();
    next?.select();
  };
  const take = (it: PickedItem) => {
    setOpen(false);
    setUsual(false);
    setAt(-1);
    onPick(it);
    onward();
  };
  /** A barcode (or a whole code) and Enter: that item, in the unit the barcode is on, without waiting for the list. */
  const scan = async () => {
    const it = await itemOfCode(typed).catch(() => null);
    // typed on meanwhile: not what was scanned any more
    if (box.current?.querySelector("input")?.value.trim() !== typed) return;
    if (it) take(it);
    else onward();
  };
  const add = () => {
    if (sellFirst && kind === "goods" && !ref.trim()) return setAsking(true);
    save(
      () => saveItem({ name: typed, kind, ...(ref.trim() ? { partNumber: ref.trim() } : {}) }),
      (r) => `Item ${r.sku} added`,
      {
        after: (r) => {
          setAsking(false);
          setRef("");
          take(newItem(r, typed, kind));
        },
      },
    );
  };
  return (
    <div className="grid min-w-0 gap-0.5">
      <div ref={box} className="relative min-w-0" onBlur={(e) => !box.current?.contains(e.relatedTarget) && setOpen(false)}>
        <Input
          aria-label="Item or description"
          role="combobox"
          aria-expanded={shown}
          aria-controls={listId}
          aria-activedescendant={shown && at >= 0 ? `${listId}-${at}` : undefined}
          autoComplete="off"
          autoFocus={autoFocus}
          maxLength={500}
          value={value}
          title={value}
          placeholder={placeholder}
          // a line typed by hand: a click shows what matches it and "Save as new item", as the issue check asks
          onClick={() => search && !sku && typed && !open && setOpen(true)}
          onChange={(e) => {
            onText(e.target.value);
            setAsking(false);
            setOpen(true);
            setUsual(false);
            setAt(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              if (shown) setAt((n) => step(n, e.key, count));
              else if (search && !sku && e.key === "ArrowDown" && !typed) {
                setUsual(true);
                setOpen(true);
                setAt(0);
              } else if (search && !sku && typed) setOpen(true);
              // an item is chosen: up and down go to the line above or below (DocLines)
              else return;
              e.preventDefault();
            } else if (e.key === "Tab" && !e.shiftKey && shown && rows[at]) {
              e.preventDefault();
              take(rows[at]);
            } else if (e.key === "Enter") {
              e.preventDefault();
              if (shown && at >= 0) {
                if (rows[at]) take(rows[at]);
                else if (!adding) add();
              } else if (search && !sku && looksScanned(typed)) void scan();
              else if (typed) onward();
            } else if (e.key === "Escape" && shown) {
              e.stopPropagation();
              setOpen(false);
            }
          }}
        />
        {shown && (
          <div className="absolute start-0 top-full z-50 mt-1 w-full min-w-72 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-(--shadow-pop)">
          {browse && <p className="px-3 pt-2 text-[11px] font-medium text-muted-foreground">Sold most</p>}
          <ul id={listId} role="listbox" aria-label="Items" className="grid max-h-72 overflow-y-auto p-1">
            {rows.map((it, i) => (
              <li
                key={it.id}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === at}
                // mousedown, so the field does not lose the focus (and close the list) before the click lands
                onMouseDown={(e) => {
                  e.preventDefault();
                  take(it);
                }}
                {...marksOnMove(() => setAt(i))}
                data-marked={i === at || undefined}
                className="flex cursor-pointer scroll-my-1 items-center gap-2 rounded-md px-2.5 py-1"
              >
                <Package className="size-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-sm">{it.name}</span>
                    {it.twin && (
                      <span className="shrink-0 rounded bg-warning-subtle px-1 text-[10px] font-medium text-warning-fg" title="Its numbers match what you typed: probably this item, written another way">
                        Same item?
                      </span>
                    )}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{[it.sku, it.partNumber, it.brand, it.trackStock ? `${it.onHand} ${it.unit} in stock` : it.kind === "service" ? "service" : ""].filter(Boolean).join(" · ")}</span>
                </span>
                {it.salePrice != null && <span className="shrink-0 text-xs tabular-nums">{money(it.salePrice)}</span>}
              </li>
            ))}
            {mayAdd && (
              <li
                id={`${listId}-${rows.length}`}
                role="option"
                aria-selected={at === rows.length}
                onMouseDown={(e) => {
                  e.preventDefault();
                  if (!adding) add();
                }}
                {...marksOnMove(() => setAt(rows.length))}
                data-marked={at === rows.length || undefined}
                className={`flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-1.5 text-sm ${rows.length ? "border-t" : ""}`}
              >
                <Plus className="size-4 shrink-0" /> <span className="truncate">Save “{typed}” as a new item</span>
              </li>
            )}
            {mayAdd && asking && (
              <li className="grid gap-1 px-2.5 pt-1 pb-1.5">
                <label className="text-[11px] text-muted-foreground" htmlFor={`${listId}-ref`}>
                  {refLabel} of “{typed}”: it finds this item next time
                </label>
                <Input
                  id={`${listId}-ref`}
                  autoFocus
                  className="h-7 text-sm"
                  value={ref}
                  maxLength={80}
                  placeholder={`The maker's ${refLabel.toLowerCase()}`}
                  onChange={(e) => setRef(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      e.stopPropagation();
                      if (ref.trim() && !adding) add();
                    } else if (e.key === "Escape") {
                      e.stopPropagation();
                      setAsking(false);
                    }
                  }}
                />
              </li>
            )}
          </ul>
          <ListKeys enter={at >= 0 ? "choose" : "keep my words"} />
          </div>
        )}
      </div>
      {(sku || children) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 px-1 text-[11px] text-muted-foreground">
          {sku && <ItemChip sku={sku} onClear={onUnlink} />}
          {children}
        </div>
      )}
    </div>
  );
}
