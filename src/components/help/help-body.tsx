import { Info } from "lucide-react";
import Link from "next/link";
import type { HelpBlock } from "@/lib/help/types";

/** **a button** and [a page](/address) inside a line of help. */
function Line({ text }: { text: string }) {
  return text.split(/(\*\*[^*]+\*\*|\[[^\]]+\]\(\/[^)]*\))/).map((part, i) => {
    if (part.startsWith("**"))
      return (
        <strong key={i} className="font-semibold text-heading">
          {part.slice(2, -2)}
        </strong>
      );
    const link = /^\[([^\]]+)\]\((.+)\)$/.exec(part);
    return link ? (
      <Link key={i} href={link[2]} className="font-medium text-primary underline-offset-2 hover:underline">
        {link[1]}
      </Link>
    ) : (
      part
    );
  });
}

/** The text of one article, the same on its page and in the panel. */
export function HelpBody({ body }: { body: readonly HelpBlock[] }) {
  return (
    <div className="grid gap-2.5 text-sm leading-relaxed">
      {body.map((b, i) => {
        if (typeof b === "string")
          return (
            <p key={i}>
              <Line text={b} />
            </p>
          );
        if ("title" in b)
          return (
            <h3 key={i} className="mt-1 font-semibold text-heading">
              {b.title}
            </h3>
          );
        if ("note" in b)
          return (
            <p key={i} className="flex gap-2 rounded-lg border bg-muted/40 px-3 py-2">
              <Info className="mt-1 size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              <span>
                <Line text={b.note} />
              </span>
            </p>
          );
        return (
          <ol key={i} className="grid gap-2">
            {b.steps.map((s, n) => (
              <li key={n} className="flex gap-2.5">
                <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-accent text-xs font-semibold text-heading tabular-nums" aria-hidden>
                  {n + 1}
                </span>
                <span className="min-w-0">
                  <Line text={s} />
                </span>
              </li>
            ))}
          </ol>
        );
      })}
    </div>
  );
}
