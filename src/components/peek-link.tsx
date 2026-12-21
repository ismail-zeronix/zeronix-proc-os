"use client";

import { PreviewCard } from "@base-ui/react/preview-card";
import Link from "next/link";
import { useRef, useState } from "react";
import { InvoiceStateBadge } from "@/components/order-bits";
import type { Peek, PeekKind } from "@/lib/peek";
import { cn } from "cn";

/** Cards already fetched in this tab, so going back and forth over a list asks once. */
const seen = new Map<string, Peek | null>();

/**
 * A link that shows a short card when the pointer rests on it (or it has the keyboard focus): what a customer owes and
 * their last invoice, or an invoice's state and what is still to pay. Fetched only then, from /api/peek, which applies
 * the same rights as the page. On a touch screen it is a plain link.
 */
export function PeekLink({ kind, id, href, className, title, can = true, children }: { kind: PeekKind; id: number; href: string; className?: string; title?: string; can?: boolean; children: React.ReactNode }) {
  const key = `${kind}:${id}`;
  const [card, setCard] = useState<Peek | null | undefined>(seen.get(key));
  const asked = useRef(seen.has(key));

  const load = () => {
    if (asked.current) return;
    asked.current = true;
    fetch(`/api/peek?kind=${kind}&id=${id}`)
      .then((r) => (r.ok ? (r.json() as Promise<Peek>) : null))
      .catch(() => null)
      .then((c) => {
        seen.set(key, c);
        setCard(c);
      });
  };

  if (!can)
    return (
      <span className={className} title={title}>
        {children}
      </span>
    );
  return (
    <PreviewCard.Root onOpenChange={(o) => o && load()}>
      <PreviewCard.Trigger delay={450} closeDelay={120} render={<Link href={href} className={className} title={title} />}>
        {children}
      </PreviewCard.Trigger>
      {card !== null && (
        <PreviewCard.Portal>
          <PreviewCard.Positioner side="bottom" align="start" sideOffset={6} className="isolate z-50">
            <PreviewCard.Popup
              data-slot="popover-content"
              className="w-80 origin-(--transform-origin) rounded-lg bg-popover p-3 text-sm text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-none data-[ending-style]:opacity-0 data-[starting-style]:opacity-0 transition-opacity duration-100"
            >
              {card === undefined ? (
                <div className="grid gap-2" aria-busy>
                  <div className="sheet-skeleton h-4 w-40 rounded" />
                  <div className="sheet-skeleton h-3 w-56 rounded" />
                  <div className="sheet-skeleton h-3 w-48 rounded" />
                </div>
              ) : (
                <div className="grid gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-heading">{card.title}</p>
                      {card.sub && <p className="truncate text-xs text-muted-foreground">{card.sub}</p>}
                    </div>
                    {card.state && <InvoiceStateBadge state={card.state} />}
                  </div>
                  <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 border-t pt-2 text-xs">
                    {card.lines.map((l) => (
                      <div key={l.label} className="contents">
                        <dt className="text-muted-foreground">{l.label}</dt>
                        <dd className={cn("text-right tabular-nums break-words", l.tone === "bad" && "font-medium text-danger-fg", l.tone === "good" && "text-success-fg")} title={l.value}>
                          {l.value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              )}
            </PreviewCard.Popup>
          </PreviewCard.Positioner>
        </PreviewCard.Portal>
      )}
    </PreviewCard.Root>
  );
}
