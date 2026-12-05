"use client";

import { useQuery } from "@tanstack/react-query";
import { FolderKanban, Handshake, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { SuggestInput } from "@/components/suggest-input";
import { stageLabel } from "@/lib/sales";

export interface DealHit {
  id: number;
  title: string;
  stage: string;
  kind: "product" | "project";
  companyId: number;
  companyName: string;
  contactName: string;
  /** ZPJ number, for a project. */
  projectNumber: string | null;
  valueAed: number | null;
}

/** What the invoice keeps of a picked deal. */
export type PickedDeal = Pick<DealHit, "id" | "title" | "kind" | "companyId" | "companyName" | "projectNumber">;

/**
 * The deal (or project) an invoice is for, found by company, deal title, contact or ZPJ number. With a customer picked,
 * their open deals are listed before anything is typed.
 */
export function DealPicker({ id, kind, companyId, value, onChange, locked = false }: { id: string; kind: "product" | "project"; companyId: number | null; value: PickedDeal | null; onChange: (d: PickedDeal | null) => void; locked?: boolean }) {
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);
  const hits = useQuery<{ deals: DealHit[] }>({
    queryKey: ["invoice-deals", kind, companyId, debounced],
    queryFn: () => fetch(`/api/accounts/deals?${new URLSearchParams({ kind, q: debounced, ...(companyId ? { company: String(companyId) } : {}) })}`).then((r) => r.json()),
    enabled: !value && (debounced.length >= 2 || (!!companyId && focused)),
  });
  const Icon = kind === "project" ? FolderKanban : Handshake;
  if (value) {
    return (
      <div className="flex items-center gap-2 rounded-md border bg-muted/30 px-2.5 py-1.5 text-sm">
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="grid min-w-0 flex-1 leading-tight">
          <span className="truncate font-medium" title={value.title}>
            {value.projectNumber ? `${value.projectNumber} · ` : ""}
            {value.title}
          </span>
          <span className="truncate text-xs text-muted-foreground">{value.companyName}</span>
        </span>
        {!locked && (
          <Button variant="ghost" size="icon-xs" aria-label="Remove the deal" onClick={() => onChange(null)}>
            <X />
          </Button>
        )}
      </div>
    );
  }
  const list = hits.data?.deals ?? [];
  return (
    <SuggestInput
      id={id}
      value={q}
      onValueChange={setQ}
      onFocus={() => setFocused(true)}
      items={list}
      itemKey={(d) => d.id}
      renderItem={(d) => (
        <>
          <span className="truncate">
            {d.projectNumber ? `${d.projectNumber} · ` : ""}
            {d.title}
          </span>
          <span className="truncate text-xs text-muted-foreground">{[d.companyName, d.contactName, stageLabel(d.stage)].filter(Boolean).join(" · ")}</span>
        </>
      )}
      onPick={(d) => {
        onChange({ id: d.id, title: d.title, kind: d.kind, companyId: d.companyId, companyName: d.companyName, projectNumber: d.projectNumber });
        setQ("");
      }}
      empty={hits.data && (debounced.length >= 2 || companyId) ? (kind === "project" ? "No open project found." : "No open deal found. The invoice works without one.") : null}
      placeholder={kind === "project" ? "Project name, ZPJ number or company…" : "Optional: company, deal or contact…"}
    />
  );
}
