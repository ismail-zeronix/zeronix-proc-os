import { CheckCircle2, ChevronRight, Circle } from "lucide-react";
import Link from "next/link";
import { eq, sql } from "drizzle-orm";
import { cache } from "react";
import { db, schema } from "@/db";
import { getBrandRow } from "@/lib/brand";
import { printedBank } from "@/lib/printed-bank";
import { companyVat, orgProfile } from "@/lib/org";
import { getSetting } from "@/lib/settings";

/** A new company's first steps, each read from the real settings, so it ticks itself. Once per request. */
export const setupSteps = cache(async () => {
  const [vat, brand, trn, bank, docStyle, [people]] = await Promise.all([
    companyVat(),
    getBrandRow(),
    getSetting("quote_trn"),
    printedBank().catch(() => null),
    getSetting("doc_style"),
    db.select({ n: sql<number>`count(*)::int` }).from(schema.users).where(eq(schema.users.isActive, true)),
  ]);
  return [
    { done: !!brand?.address.trim() && !!brand?.mainPhone.trim(), label: "Company name, address and phone", hint: "They print on every quote and invoice.", href: "/settings/company" },
    { done: !!brand?.logoB64, label: "Your logo", hint: "Shown on your papers and emails.", href: "/settings/company?find=logo" },
    // not registered for VAT: no number to ask for
    ...(vat ? [{ done: !!trn.trim(), label: "VAT registration number", hint: "A tax invoice must show it. Not registered? Empty the date there.", href: "/settings/tax" }] : []),
    { done: !!(bank && (bank.iban || bank.accountNumber)), label: "Bank account for customer payments", hint: "Printed on invoices and proformas.", href: "/settings/accounting" },
    { done: !!docStyle.trim(), label: "Choose how documents look", hint: "Classic, Bold or Minimal, in your colours.", href: "/settings/paper" },
    { done: people.n > 1, label: "Invite your team", hint: "A one-time link each; they choose their own password.", href: "/settings/people" },
  ];
});

/**
 * What a new company's documents need before the first quote and tax invoice go out, for its admins on the home
 * screen. The whole list while most is still to do; one line with the next step once half is done; gone when all are.
 */
export async function GettingStarted() {
  if ((await orgProfile()).setupState === "later")
    return (
      <Link href="/welcome" className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border border-warning/40 bg-warning-subtle px-3 py-2 text-sm text-warning-fg outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className="font-medium">Finish setting up your company</span>
        <span>VAT, the first day of your books and your papers are not decided yet.</span>
        <ChevronRight className="ms-auto size-4 rtl:rotate-180" aria-hidden />
      </Link>
    );
  const steps = await setupSteps();
  const left = steps.filter((s) => !s.done);
  if (!left.length) return null;
  const count = (
    <span className="text-xs text-muted-foreground">
      {steps.length - left.length} of {steps.length} done
    </span>
  );
  if (left.length <= steps.length / 2) {
    const next = left[0];
    return (
      <Link href={next.href} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border bg-card px-3 py-2 text-sm outline-none hover:bg-surface-sunken focus-visible:bg-surface-sunken">
        <span className="font-medium text-heading">Getting started</span>
        {count}
        <span className="text-muted-foreground">· next:</span>
        <span className="font-medium text-primary">{next.label}</span>
        <ChevronRight className="ms-auto size-4 text-muted-foreground rtl:rotate-180" aria-hidden />
      </Link>
    );
  }
  return (
    <section aria-label="Getting started" className="grid gap-2 rounded-lg border bg-card p-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-heading">Getting started</h2>
        {count}
      </div>
      <ul className="grid gap-1 sm:grid-cols-2 xl:grid-cols-3">
        {steps.map((s) => (
          <li key={s.label}>
            <Link href={s.href} className="flex items-start gap-2 rounded-md p-1.5 text-sm hover:bg-muted">
              {s.done ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success-fg" /> : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
              <span className="grid">
                <span className={s.done ? "text-muted-foreground line-through" : "font-medium"}>{s.label}</span>
                {!s.done && <span className="text-xs text-muted-foreground">{s.hint}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
