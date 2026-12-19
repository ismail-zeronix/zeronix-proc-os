"use client";

import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Mail } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { loadHelp } from "@/app/(app)/help/actions";
import { SidePanel } from "@/components/app/side-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findHelp, helpOn, type HelpText } from "@/lib/help";
import { HelpBody } from "./help-body";

/** The help of this person, asked for once. */
export const useHelp = (on: boolean) => useQuery({ queryKey: ["help"], queryFn: () => loadHelp(), enabled: on, staleTime: Infinity });

/** Help beside the page: what is about the page that is open, a search over the rest. It stays open while the person works along. */
export function HelpPanel({ open, onClose, path, email }: { open: boolean; onClose: () => void; path: string; email: string }) {
  const { data, isError } = useHelp(open);
  const [q, setQ] = useState("");
  const [slug, setSlug] = useState<string | null>(null);
  const article = data?.find((a) => a.slug === slug);
  const here = data ? helpOn(data, path) : [];
  const found = data && q.trim() ? findHelp(data, q).slice(0, 12) : null;
  const close = () => {
    setSlug(null);
    setQ("");
    onClose();
  };
  const list = (items: HelpText[]) => (
    <ul className="grid divide-y rounded-lg border">
      {items.map((a) => (
        <li key={a.slug}>
          <button type="button" onClick={() => setSlug(a.slug)} className="flex w-full items-center gap-2 px-3 py-2 text-start outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50">
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-heading">{a.title}</span>
              <span className="block text-xs text-muted-foreground">{a.about}</span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <SidePanel
      browse
      open={open}
      onClose={close}
      title={
        article ? (
          <span className="flex items-center gap-1">
            <Button variant="ghost" size="icon-sm" className="-ms-2" aria-label="Back to the list of help" onClick={() => setSlug(null)}>
              <ChevronLeft className="rtl:rotate-180" />
            </Button>
            {article.title}
          </span>
        ) : (
          "Help"
        )
      }
      footer={
        <>
          <Button variant="ghost" size="sm" className="me-auto" nativeButton={false} render={<a href={email} />}>
            <Mail /> Write to us
          </Button>
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/help" onClick={close} />}>
            All help
          </Button>
        </>
      }
    >
      {article ? (
        <HelpBody body={article.body} />
      ) : (
        <div className="grid gap-3">
          <Input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="What do you want to do?" aria-label="Search the help" />
          {isError && <p className="text-sm text-muted-foreground">The help could not be loaded. Close it and try again.</p>}
          {found ? (
            found.length ? (
              list(found)
            ) : (
              <p className="text-sm text-muted-foreground">Nothing about that yet. Try another word, or write to us.</p>
            )
          ) : (
            data && (
              <>
                {here.length > 0 && <p className="text-xs font-medium text-muted-foreground">About this page</p>}
                {here.length > 0 && list(here)}
                {!here.length && <p className="text-sm text-muted-foreground">Type what you want to do, such as “credit note” or “add a person”.</p>}
              </>
            )
          )}
        </div>
      )}
    </SidePanel>
  );
}
