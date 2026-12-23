"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Building2, Pencil, Plus, Truck, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useCompany } from "@/components/app/company-context";
import { ListKeys, marksOnMove, step } from "@/components/key-hints";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { PickedRow } from "@/lib/contacts/data";
import { ContactWindow, type Role } from "./contact-window";

export interface PickedContact {
  id: number;
  name: string;
  /** Days we have to pay them; null or left out = our usual terms. */
  supplierTerms?: number | null;
}

/**
 * The one way to choose a customer or supplier on any form: type a name, tax number or phone. One that does not exist
 * yet is added from the same box, and the one chosen can be corrected without leaving the form. `onChange` also runs
 * after such a correction, so the form takes over the new address.
 */
export function ContactPicker({ id, role, value, onChange, locked = false, autoFocus = false, placeholder, otherThan }: { id: string; role: Role; value: PickedContact | null; onChange: (c: PickedContact | null) => void; locked?: boolean; autoFocus?: boolean; placeholder?: string; /** Picks one we have beside this one (merging two): nothing is added or changed from here, and the list pushes the dialog open. */ otherThan?: number }) {
  const { rights } = useCompany();
  const listId = useId();
  const box = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  /** The cursor put in by the page, not by a person: the list stays shut until they type, tap or press an arrow. */
  const quiet = useRef(false);
  // only where there is a keyboard: on a phone it would pop the keyboard and the list over the form before a tap
  useEffect(() => {
    if (!autoFocus || !matchMedia("(pointer: fine)").matches) return;
    quiet.current = true;
    input.current?.focus();
    quiet.current = false;
  }, [autoFocus]);
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [win, setWin] = useState<"new" | "edit" | null>(null);
  const makes = !otherThan && rights.includes(role === "customer" ? "customers.make" : "suppliers.make");
  const edits = !otherThan && rights.includes(role === "customer" ? "customers.edit" : "suppliers.edit");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);
  const hits = useQuery<{ companies: PickedRow[] }>({
    queryKey: ["contact-picker", role, debounced],
    queryFn: () => fetch(`/api/search?kind=${role}&q=${encodeURIComponent(debounced)}`).then((r) => r.json()),
    enabled: !value && open,
    placeholderData: keepPreviousData,
    staleTime: 10_000,
  });
  const rows = (hits.data?.companies ?? []).filter((c) => c.id !== otherThan);
  const Icon = role === "customer" ? Building2 : Truck;
  const marked = open ? rows[at]?.id : undefined;
  useEffect(() => {
    if (marked) document.getElementById(`${listId}-${marked}`)?.scrollIntoView({ block: "nearest" });
  }, [marked, listId]);
  const choose = (c: PickedContact) => {
    setOpen(false);
    setQ("");
    onChange(c);
  };
  const onSaved = (c: PickedContact) => {
    setWin(null);
    choose(c);
  };

  if (value)
    return (
      <div className="flex h-8 items-center gap-2 rounded-lg border bg-muted/30 pr-1 pl-2.5 text-sm">
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1 truncate font-medium" title={value.name}>
          {value.name}
        </span>
        {edits && (
          <Button type="button" variant="ghost" size="icon-xs" aria-label={`Edit ${value.name}`} title="Edit their details" onClick={() => setWin("edit")}>
            <Pencil />
          </Button>
        )}
        {!locked && (
          <Button type="button" variant="ghost" size="icon-xs" aria-label={`Pick another ${role}`} title={`Pick another ${role}`} onClick={() => onChange(null)}>
            <X />
          </Button>
        )}
        <ContactWindow open={win === "edit"} onClose={() => setWin(null)} id={value.id} role={role} onSaved={onSaved} />
      </div>
    );
  return (
    <div ref={box} className={`relative flex min-w-0 gap-1.5 ${otherThan ? "flex-col" : ""}`} onBlur={(e) => !box.current?.contains(e.relatedTarget) && setOpen(false)}>
      <Input
        id={id}
        className={`min-w-0 ${otherThan ? "" : "flex-1"}`}
        value={q}
        ref={input}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-activedescendant={open && rows[at] ? `${listId}-${rows[at].id}` : undefined}
        autoComplete="off"
        placeholder={placeholder ?? `Find a ${role}: name, tax number, phone`}
        onFocus={() => !quiet.current && setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
          setAt(0);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (open) setAt((n) => Math.max(0, step(n, e.key, rows.length)));
            else setOpen(true);
          } else if (e.key === "Enter") {
            // Enter picks; it never sends the form this box stands in
            e.preventDefault();
            if (open && rows[at]) choose(rows[at]);
          } else if (e.key === "Escape" && open) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {makes && (
        <Button type="button" variant="outline" size="icon" title={`Add a new ${role}`} aria-label={`Add a new ${role}`} onClick={() => setWin("new")}>
          <Plus />
        </Button>
      )}
      {open && hits.data && (
        <div className={`overflow-hidden rounded-lg border bg-popover text-popover-foreground ${otherThan ? "" : "absolute inset-x-0 top-full z-50 mt-1 shadow-(--shadow-pop)"}`}>
        <ul id={listId} role="listbox" aria-label={role === "customer" ? "Customers" : "Suppliers"} className={`grid overflow-y-auto p-1 ${otherThan ? "max-h-56" : "max-h-72"}`}>
          {rows.map((c, i) => (
            <li
              key={c.id}
              id={`${listId}-${c.id}`}
              role="option"
              aria-selected={i === at}
              // mousedown, so the box does not lose the focus (and close) before the click lands
              onMouseDown={(e) => {
                e.preventDefault();
                choose(c);
              }}
              {...marksOnMove(() => setAt(i))}
              data-marked={i === at || undefined}
              className="flex cursor-pointer scroll-my-1 items-center gap-2 rounded-md px-2.5 py-1.5 text-sm"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate">{c.name}</span>
                {c.hint && <span className="block truncate text-xs text-muted-foreground">{c.hint}</span>}
              </span>
              {role === "customer" && !c.isCustomer && <Badge variant="secondary">{c.isSupplier ? "Supplier" : "Prospect"}</Badge>}
              {role === "supplier" && !c.isSupplier && <Badge variant="secondary">{c.isCustomer ? "Customer" : "Prospect"}</Badge>}
            </li>
          ))}
          {!rows.length && (
            <li className="px-2 py-1.5 text-xs text-muted-foreground">
              {q.trim() ? `Nobody found for “${q.trim()}”.` : `No ${role}s yet.`} {makes ? "Use + to add them." : otherThan ? "" : `Ask whoever adds ${role}s.`}
            </li>
          )}
        </ul>
        {!!rows.length && <ListKeys />}
        </div>
      )}
      <ContactWindow open={win === "new"} onClose={() => setWin(null)} role={role} name={q.trim()} onSaved={onSaved} />
    </div>
  );
}
