"use client";

import { ArrowRightLeft, Building2, CircleAlert, Trophy } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { markDealWon, moveDeal, type StageFill, wonCheck } from "@/app/(app)/crm/actions";
import { NextActionPicker, type NextStep, NextStepPicker, nextStepTime } from "@/components/quick-log";
import type { WorkHours } from "@/lib/attendance";
import type { StageNeed } from "@/lib/next-step";
import { Textarea } from "@/components/ui/textarea";
import { money, quoteStatusLabel } from "@/lib/quotation";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { LOST_REASONS, OPEN_STAGES, STAGE_SHORT, STAGES, stageLabel } from "@/lib/sales";
import { errorText } from "@/lib/user-error";

/**
 * Change a deal's stage. `variant="select"` is a drop-down showing the stage (lists, deal page);
 * `variant="icon"` is a small button with a menu (cards, where space is tight). Choosing "Lost" first asks why;
 * choosing "Won" opens Mark as won (the customer, the winning quote, missing details).
 */
export function StageMenu({
  dealId,
  stage,
  size = "sm",
  label,
  variant = "select",
  days,
}: {
  dealId: number;
  stage: string;
  size?: "sm" | "default";
  label?: string;
  variant?: "select" | "icon" | "path";
  /** For the path: days at the current stage. */
  days?: number;
}) {
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState<string>(LOST_REASONS[0]);
  const [other, setOther] = useState("");
  const { pending, move: moveTo, dialog } = useStageMove(dealId);
  const move = (to: string, why = "") => moveTo(to, why, undefined, () => setAsking(false));
  const [winning, setWinning] = useState(false);
  const choose = (to: string) => (to === "lost" ? setAsking(true) : to === "won" ? setWinning(true) : move(to));

  const at = STAGES.findIndex((s) => s.key === stage);
  // on a phone the path scrolls sideways: bring the current step into view (sideways only, the page stays put)
  const pathRef = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const ol = pathRef.current;
    const cur = ol?.querySelector<HTMLElement>("[aria-current]");
    if (ol && cur && ol.scrollWidth > ol.clientWidth) ol.scrollLeft = cur.offsetLeft - (ol.clientWidth - cur.offsetWidth) / 2;
  }, [stage]);
  return (
    <>
      {variant === "path" ? (
        // the pipeline as steps (Pipedrive style): done steps filled, the current one strong; Won and Lost at the end
        <nav aria-label={label ?? "Deal stage"} className="flex min-w-0 flex-wrap items-stretch gap-1">
          <ol ref={pathRef} className="relative flex min-w-0 flex-1 overflow-x-auto rounded-lg border p-0.5 text-xs">
            {OPEN_STAGES.map((s, i) => {
              const current = s.key === stage;
              const done = at > i && stage !== "lost";
              return (
                <li key={s.key} className="min-w-fit flex-1">
                  <button
                    type="button"
                    disabled={pending || current}
                    onClick={() => choose(s.key)}
                    title={s.hint}
                    aria-current={current ? "step" : undefined}
                    className={`w-full rounded-md px-2 py-1 whitespace-nowrap ${
                      current ? "bg-primary font-medium text-primary-foreground" : done ? "bg-primary/15 text-foreground hover:bg-primary/25" : "text-muted-foreground hover:bg-muted"
                    }`}
                  >
                    {STAGE_SHORT[s.key] ?? s.label}
                    {current && days !== undefined && <span className="ml-1 opacity-80">· {days}d</span>}
                  </button>
                </li>
              );
            })}
          </ol>
          <Button size="sm" variant={stage === "won" ? "default" : "outline"} disabled={pending || stage === "won"} onClick={() => choose("won")} className={stage === "won" ? "bg-emerald-600 text-white" : ""}>
            <Trophy /> Won
          </Button>
          <Button size="sm" variant={stage === "lost" ? "destructive" : "outline"} disabled={pending || stage === "lost"} onClick={() => choose("lost")}>
            Lost
          </Button>
        </nav>
      ) : variant === "select" ? (
        <NativeSelect size={size} aria-label={label ?? "Move to stage"} value={stage} disabled={pending} onChange={(e) => choose(e.target.value)}>
          {STAGES.map((s) => (
            <NativeSelectOption key={s.key} value={s.key}>
              {s.label}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      ) : (
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Move to another stage" title="Move to another stage" pending={pending} />}>
            <ArrowRightLeft />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Move to</DropdownMenuLabel>
              {STAGES.filter((s) => s.key !== stage).map((s) => (
                <DropdownMenuItem key={s.key} onClick={() => choose(s.key)}>
                  {s.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {winning && <WonDialog dealId={dealId} onClose={() => setWinning(false)} />}
      {dialog}
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Why was this deal lost?</DialogTitle>
            <DialogDescription>Knowing why helps us win the next one.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor={`lost-reason-${dealId}`}>Reason</Label>
              <NativeSelect id={`lost-reason-${dealId}`} value={reason} onChange={(e) => setReason(e.target.value)}>
                {LOST_REASONS.map((r) => (
                  <NativeSelectOption key={r} value={r}>
                    {r}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            {reason === "Other" && (
              <div className="grid gap-1.5">
                <Label htmlFor={`lost-other-${dealId}`}>Tell us more</Label>
                <Input id={`lost-other-${dealId}`} value={other} onChange={(e) => setOther(e.target.value)} />
              </div>
            )}
            <div className="flex gap-2">
              <Button pending={pending} disabled={(reason === "Other" && !other.trim())} onClick={() => move("lost", reason === "Other" ? `Other: ${other.trim()}` : reason)}>
                Mark as lost
              </Button>
              <Button variant="ghost" onClick={() => setAsking(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

type Check = Awaited<ReturnType<typeof wonCheck>>;

/**
 * Mark as won: shows the company the deal becomes a customer under (the existing record, nothing new is made), asks for
 * the winning quote or what was agreed, and lists customer details still missing. Missing details never block the win:
 * the owner gets a follow-up task, and the invoice waits for the details it needs.
 */
function WonDialog({ dealId, onClose }: { dealId: number; onClose: () => void }) {
  const [check, setCheck] = useState<Check | null>(null);
  const [quoteId, setQuoteId] = useState<string>("");
  const [terms, setTerms] = useState("");
  const [pending, start] = useTransition();
  // load once per deal (onClose is a new function on every render of the menu)
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    wonCheck(dealId)
      .then((c) => {
        setCheck(c);
        const pick = c.quotes.find((q) => q.status === "accepted") ?? c.quotes.find((q) => q.status === "sent") ?? c.quotes[0];
        setQuoteId(pick ? String(pick.id) : "");
      })
      .catch((e) => {
        toast.error(errorText(e));
        close.current();
      });
  }, [dealId]);
  const can = !!check && (quoteId ? true : terms.trim().length >= 3);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Trophy className="size-4 text-emerald-600" /> Mark as won
          </DialogTitle>
          <DialogDescription>The company becomes a customer in Sales. Nothing is copied.</DialogDescription>
        </DialogHeader>
        {!check ? (
          <p className="text-sm text-muted-foreground">Checking the customer…</p>
        ) : (
          <div className="grid gap-3">
            <div className="flex items-center gap-2 rounded-md border px-3 py-2 text-sm">
              <Building2 className="size-4 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate font-medium">{check.company.name}</span>
              {check.contactName && <span className="truncate text-xs text-muted-foreground">{check.contactName}</span>}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`won-quote-${dealId}`}>Winning quote</Label>
              <NativeSelect id={`won-quote-${dealId}`} value={quoteId} onChange={(e) => setQuoteId(e.target.value)}>
                {check.quotes.map((q) => (
                  <NativeSelectOption key={q.id} value={String(q.id)}>
                    {q.number} · {quoteStatusLabel(q.status)} · {money(q.total)}
                  </NativeSelectOption>
                ))}
                <NativeSelectOption value="">No quote in the portal: write what was agreed</NativeSelectOption>
              </NativeSelect>
            </div>
            {!quoteId && (
              <div className="grid gap-1.5">
                <Label htmlFor={`won-terms-${dealId}`}>What was agreed</Label>
                <Textarea id={`won-terms-${dealId}`} rows={2} value={terms} onChange={(e) => setTerms(e.target.value)} maxLength={500} placeholder="Amount, their PO number, payment terms" />
              </div>
            )}
            {check.gaps.length > 0 ? (
              <div className="grid gap-1 rounded-md border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs">
                <span className="flex items-center gap-1.5 font-medium">
                  <CircleAlert className="size-3.5 text-amber-600" /> Customer details missing (the deal can still be won)
                </span>
                <ul className="ml-5 list-disc">
                  {check.gaps.map((g) => (
                    <li key={g.key}>
                      {g.label}
                      {g.blocksInvoice ? " · needed before the invoice" : ""}
                    </li>
                  ))}
                </ul>
                <span className="text-muted-foreground">The deal owner gets a follow-up task to complete them.</span>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Customer details are complete.</p>
            )}
            <div className="flex gap-2">
              <Button
                pending={pending}
                disabled={!can}
                onClick={() =>
                  start(async () => {
                    try {
                      const r = await markDealWon(dealId, { quoteId: quoteId ? Number(quoteId) : null, terms });
                      toast.success(r.gaps.length ? "Won. A task to complete the customer details was added." : "Marked as won");
                      onClose();
                    } catch (e) {
                      toast.error(errorText(e));
                    }
                  })
                }
              >
                <Trophy /> Mark as won
              </Button>
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Lead → deal: moves it to Qualified (we know what, how many, by when), where it shows on CRM › Deals. */
export function QualifyButton({ dealId }: { dealId: number }) {
  const { pending, move, dialog } = useStageMove(dealId);
  return (
    <>
      <Button variant="outline" size="xs" pending={pending} title="We know what, how many and by when: make it a deal" onClick={() => move("requirement")}>
        Qualify
      </Button>
      {dialog}
    </>
  );
}

/**
 * Moving a deal to a stage it is not ready for (no next step, Quoted without a value, Negotiation without a close
 * date): moveDeal changes nothing and says what is missing; this asks for exactly that and moves it in one go.
 */
function useStageMove(dealId: number) {
  const [pending, start] = useTransition();
  const [asked, setAsked] = useState<{ to: string; why: string; need: StageNeed[]; hours: WorkHours } | null>(null);
  const move = (to: string, why = "", fill?: StageFill, after?: () => void) =>
    start(async () => {
      try {
        const r = await moveDeal(dealId, to, why, fill);
        if (r.need.length) {
          setAsked({ to, why, need: r.need, hours: r.hours! });
          after?.();
          return;
        }
        toast.success(to === "won" ? "Marked as won" : to === "lost" ? "Marked as lost" : `Moved to ${stageLabel(to)}`);
        setAsked(null);
        after?.();
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  const dialog = asked && <StageFillDialog key={`${asked.to}-${asked.need.join()}`} asked={asked} pending={pending} onClose={() => setAsked(null)} onMove={(fill) => move(asked.to, asked.why, fill)} />;
  return { pending, move, dialog };
}

function StageFillDialog({
  asked,
  pending,
  onClose,
  onMove,
}: {
  asked: { to: string; need: StageNeed[]; hours: WorkHours };
  pending: boolean;
  onClose: () => void;
  onMove: (fill: StageFill) => void;
}) {
  const [what, setWhat] = useState("");
  const [next, setNext] = useState<NextStep>(null);
  const [value, setValue] = useState("");
  const [close, setClose] = useState("");
  const needs = (n: StageNeed) => asked.need.includes(n);
  const when = nextStepTime(next, asked.hours);
  const amount = Number(value.replace(/,/g, ""));
  const ready = (!needs("next") || (!!when && what.trim().length >= 2)) && (!needs("value") || amount > 0) && (!needs("close") || !!close);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Before {stageLabel(asked.to)}</DialogTitle>
          <DialogDescription>Every open deal has a next step, so nothing is forgotten. Fill in what is missing and it moves.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!ready) return;
            onMove({
              ...(needs("next") ? { followUpAt: when!.toISOString(), nextStep: what.trim() } : {}),
              ...(needs("value") ? { valueAed: amount } : {}),
              ...(needs("close") ? { expectedClose: close } : {}),
            });
          }}
        >
          {needs("next") && (
            <div className="grid gap-1.5 rounded-md border p-2.5">
              <NextActionPicker value={what} onChange={setWhat} required />
              <NextStepPicker value={next} onChange={setNext} hours={asked.hours} required existing={null} />
            </div>
          )}
          {needs("value") && (
            <div className="grid gap-1.5">
              <Label htmlFor="fill-value">Deal value (AED, before VAT)</Label>
              <Input id="fill-value" inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} autoFocus={!needs("next")} />
            </div>
          )}
          {needs("close") && (
            <div className="grid gap-1.5">
              <Label htmlFor="fill-close">Expected close</Label>
              <Input id="fill-close" type="date" value={close} onChange={(e) => setClose(e.target.value)} />
            </div>
          )}
          <div className="flex gap-2">
            <Button type="submit" pending={pending} disabled={!ready}>
              Move to {stageLabel(asked.to)}
            </Button>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
