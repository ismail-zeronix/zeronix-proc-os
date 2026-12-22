import Link from "next/link";
import { docTimeline, type StepTone, type TimelineKind } from "@/lib/doc-timeline";
import { orgProfile } from "@/lib/org";
import { cn } from "@/lib/utils";

const DOT: Record<StepTone | "plain", string> = {
  good: "bg-success",
  bad: "bg-danger",
  info: "bg-info",
  plain: "bg-(--border-strong)",
};

/**
 * "What happened" beside a quote, invoice or bill: each step with its day and time, who did it, and a link to the
 * receipt, note or order it made. The page has already checked that this person may see the document.
 */
export async function DocTimeline({ kind, id, className }: { kind: TimelineKind; id: number; className?: string }) {
  const [steps, org] = await Promise.all([docTimeline(kind, id), orgProfile()]);
  if (!steps.length) return null;
  const when = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: org.timezone });
  return (
    <section aria-label="What happened" className={cn("rounded-xl border bg-card", className)}>
      <h2 className="border-b px-3 py-2 text-sm font-medium">What happened</h2>
      <ol className="mx-3 my-2.5 grid gap-2.5 border-s-2 border-border ps-4">
        {steps.map((s, i) => (
          <li key={i} className="relative grid gap-0.5 text-sm">
            <span aria-hidden className={cn("absolute top-1.5 -start-[1.3rem] size-2 rounded-full ring-2 ring-card", DOT[s.tone ?? "plain"])} />
            {s.href ? (
              <Link href={s.href} className="font-medium text-link hover:underline">
                {s.label}
              </Link>
            ) : (
              <span className="font-medium">{s.label}</span>
            )}
            <span className="text-xs text-muted-foreground tabular-nums">
              {when.format(s.at)}
              {s.who && ` · ${s.who}`}
            </span>
            {s.note && <span className="text-xs break-words text-muted-foreground">{s.note}</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}
