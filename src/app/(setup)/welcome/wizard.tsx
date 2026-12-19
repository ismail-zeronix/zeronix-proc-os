"use client";

import { ArrowLeft, ArrowRight, Check, FileText } from "lucide-react";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { logout } from "@/app/(auth)/login/actions";
import { BrandLogo } from "@/components/brand/graphics";
import { FitWidth } from "@/components/fit-width";
import { SalesDocument } from "@/components/sales-document";
import { Button } from "@/components/ui/button";
import { stepProblem, STEPS, type SetupDraft, type SetupFacts } from "@/lib/onboarding/draft";
import { sampleInvoice } from "@/lib/onboarding/sample";
import type { SetupResult } from "@/lib/onboarding/setup";
import { errorText } from "@/lib/user-error";
import { completeSetup, saveSetup, setupLater } from "./actions";
import { Done } from "./done";
import { STEP_VIEWS } from "./steps";

/**
 * The set-up of a new company: one subject at a time, kept as it goes, and an invoice beside it that fills in with what
 * is typed. Nothing reaches the company's records before the last step, which saves all of it together.
 */
export function Wizard({ initial, facts, logo, logoDark, me, mail }: { initial: SetupDraft; facts: SetupFacts; logo: string | null; logoDark: string | null; me: string; mail: boolean }) {
  const [d, setD] = useState(initial);
  const [step, setStep] = useState(initial.step);
  const [seen, setSeen] = useState(initial.step);
  const [tried, setTried] = useState(false);
  const [result, setResult] = useState<SetupResult | null>(null);
  const [paper, setPaper] = useState(false);
  const [pending, start] = useTransition();
  const router = useRouter();
  const top = useRef<HTMLHeadingElement>(null);
  const set = (p: Partial<SetupDraft>) => setD((cur) => ({ ...cur, ...p }));

  const problems = useMemo(() => STEPS.map((s) => stepProblem(s.key, d, facts)), [d, facts]);
  const current = STEPS[step];
  const last = step === STEPS.length - 1;
  const open = problems.findIndex(Boolean);
  const problem = last && open >= 0 ? `${STEPS[open].label}: ${problems[open]}` : problems[step];

  // what was typed is kept a moment after the typing stops, so a closed tab loses nothing
  const saved = useRef(JSON.stringify(initial));
  useEffect(() => {
    if (result || pending) return;
    const now = JSON.stringify({ ...d, step });
    if (now === saved.current) return;
    const t = setTimeout(() => {
      saved.current = now;
      saveSetup(JSON.parse(now)).catch((e) => {
        saved.current = "";
        toast.error(errorText(e), { id: "setup-save" });
      });
    }, 1200);
    return () => clearTimeout(t);
  }, [d, step, result, pending]);

  const go = (to: number) => {
    setStep(to);
    setSeen((s) => Math.max(s, to));
    setTried(false);
    window.scrollTo({ top: 0 });
    top.current?.focus();
  };
  const next = () => {
    if (problem) return setTried(true);
    if (!last) return go(step + 1);
    start(async () => {
      try {
        const r = await completeSetup({ ...d, step });
        if (r.ok) setResult(r.result);
        else toast.error(r.error);
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  };
  const later = () =>
    start(async () => {
      try {
        await setupLater({ ...d, step });
        router.push("/");
      } catch (e) {
        toast.error(errorText(e));
      }
    });

  const shown = useDeferredValue(d);
  const sample = useMemo(() => sampleInvoice(shown, facts), [shown, facts]);
  const View = STEP_VIEWS[current.key];

  if (result) return <Done result={result} name={d.name || d.legalName} mail={mail} />;
  return (
    <div className="min-h-svh bg-background lg:grid lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="hidden border-e bg-card lg:sticky lg:top-0 lg:flex lg:h-svh lg:flex-col lg:p-4">
        <BrandLogo className="h-7 w-auto self-start" />
        <p className="mt-6 text-sm font-semibold text-heading">Welcome, {me}</p>
        <p className="text-xs text-muted-foreground">You can stop at any point and go on later.</p>
        <ol className="mt-4 grid gap-0.5">
          {STEPS.map((s, i) => {
            const done = !problems[i] && i !== step && i < seen;
            const missing = !!problems[i] && i !== step && i < seen;
            return (
              <li key={s.key}>
                <button
                  type="button"
                  onClick={() => go(i)}
                  aria-current={i === step ? "step" : undefined}
                  className={`flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-start text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 ${i === step ? "bg-selected font-medium text-heading" : "text-muted-foreground"}`}
                >
                  <span className={`grid size-5 shrink-0 place-items-center rounded-full text-xs ${done ? "bg-success text-white" : missing ? "border border-warning text-warning-fg" : i === step ? "bg-primary-solid text-primary-solid-foreground" : "border"}`}>{done ? <Check className="size-3" /> : i + 1}</span>
                  {s.label}
                  {missing && <span className="sr-only">: something is missing</span>}
                </button>
              </li>
            );
          })}
        </ol>
        <div className="mt-auto grid gap-1 text-xs">
          <button type="button" onClick={later} disabled={pending} className="w-fit rounded px-2 py-1 text-muted-foreground hover:text-foreground hover:underline">
            Look around first, set up later
          </button>
          <form action={logout}>
            <button className="rounded px-2 py-1 text-muted-foreground hover:text-foreground hover:underline">Sign out</button>
          </form>
        </div>
      </aside>

      <div className="min-w-0">
        <div className="sticky top-0 z-10 border-b bg-card px-4 py-2 lg:hidden">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-medium text-heading">
              Step {step + 1} of {STEPS.length}
            </span>
            <button type="button" onClick={later} disabled={pending} className="text-muted-foreground underline">
              Set up later
            </button>
          </div>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full bg-primary-solid transition-[width]" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
          </div>
        </div>

        <div className="mx-auto grid max-w-7xl items-start gap-6 p-4 xl:grid-cols-[minmax(0,36rem)_minmax(0,1fr)] xl:p-6">
          <form
            className="grid min-w-0 gap-4"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              next();
            }}
          >
            <header>
              <h1 ref={top} tabIndex={-1} className="text-xl font-semibold text-heading outline-none">
                {current.label}
              </h1>
              <p className="text-sm text-muted-foreground">{current.about}</p>
            </header>
            <View d={d} set={set} facts={facts} go={go} logo={logo} logoDark={logoDark} />
            <div className="sticky bottom-0 z-10 -mx-4 grid gap-2 border-t bg-background px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              {tried && problem && (
                <p role="alert" className="text-sm text-danger-fg">
                  {problem}
                </p>
              )}
              <div className="flex items-center gap-2">
                {step > 0 && (
                  <Button type="button" variant="ghost" onClick={() => go(step - 1)} disabled={pending}>
                    <ArrowLeft className="rtl:rotate-180" /> Back
                  </Button>
                )}
                <Button type="button" variant="outline" className="ms-auto xl:hidden" onClick={() => {
                    setPaper(!paper);
                    window.scrollTo({ top: 0 });
                  }} aria-expanded={paper}>
                  <FileText /> {paper ? "Hide paper" : "See paper"}
                </Button>
                <Button type="submit" pending={pending} className="xl:ms-auto">
                  {last ? "Save and finish" : "Continue"}
                  {!last && <ArrowRight className="rtl:rotate-180" />}
                </Button>
              </div>
            </div>
          </form>
          <div className={`min-w-0 max-xl:order-first xl:sticky xl:top-6 xl:block ${paper ? "" : "hidden"}`}>
            <p className="mb-1.5 text-xs text-muted-foreground">Your invoice, with made-up lines</p>
            <div className="overflow-hidden rounded-lg border bg-white shadow-sm">
              <FitWidth>
                <SalesDocument d={sample.data} brand={{ ...sample.brand, logoSrc: logo, logoDarkSrc: logoDark }} />
              </FitWidth>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
