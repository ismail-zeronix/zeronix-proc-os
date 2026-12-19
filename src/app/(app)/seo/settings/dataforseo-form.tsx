"use client";

import { CheckCircle2, CircleAlert, PlugZap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DfsKind } from "@/lib/website/dataforseo-core";
import { KIND_LABEL, MAX_CALLS_PER_HOUR } from "@/lib/website/dfs-guard-core";
import { saveDfsAction, testDfsAction } from "../dataforseo-actions";

export interface DfsView {
  login: string;
  connected: boolean;
  budgetUsd: number;
  dailyUsd: number;
  lastError: string;
  byProject: { domain: string; usd: number }[];
  byKind: { kind: DfsKind; calls: number; usd: number; reused: number; saved: number }[];
}

/** DataForSEO: API login (password write-only), the spending limits, and where the money went. */
export function DataForSeoForm({ dfs }: { dfs: DfsView }) {
  const router = useRouter();
  const [login, setLogin] = useState(dfs.login);
  const [password, setPassword] = useState("");
  const [budget, setBudget] = useState(String(dfs.budgetUsd));
  const [daily, setDaily] = useState(String(dfs.dailyUsd));
  const [saving, startSave] = useTransition();
  const [testing, startTest] = useTransition();

  return (
    <div className="grid gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {dfs.connected && !dfs.lastError ? <CheckCircle2 className="size-4 text-emerald-600" aria-hidden /> : <CircleAlert className="size-4 text-amber-600" aria-hidden />}
        <span className="font-medium">{dfs.connected ? `Connected as ${dfs.login}` : "Not connected"}</span>
      </div>
      {dfs.lastError && <p className="rounded-md bg-red-50 px-2 py-1 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-300">{dfs.lastError}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="dfs-login">API login</Label>
          <Input id="dfs-login" value={login} onChange={(e) => setLogin(e.target.value)} placeholder="you@company.com" autoComplete="off" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="dfs-password">API password</Label>
          <Input id="dfs-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={dfs.connected ? "Saved" : ""} autoComplete="new-password" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="dfs-budget">Monthly budget (USD)</Label>
          <Input id="dfs-budget" type="number" min={0} step={1} value={budget} onChange={(e) => setBudget(e.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="dfs-daily">Daily limit (USD)</Label>
          <Input id="dfs-daily" type="number" min={0} step={0.5} value={daily} onChange={(e) => setDaily(e.target.value)} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        dataforseo.com › API Access gives the login and password (not your account password). USD 10 a month covers one website&apos;s weekly ranking check, monthly site check and AI questions.
      </p>
      <section className="rounded-md border bg-muted/40 px-3 py-2">
        <p className="text-xs font-medium">How the money is guarded</p>
        <ul className="mt-1 grid list-disc gap-0.5 pl-4 text-xs text-muted-foreground">
          <li>Nothing is sent once the month&apos;s budget or the day&apos;s limit is reached. A monthly budget of 0 switches everything off.</li>
          <li>At most {MAX_CALLS_PER_HOUR} paid requests an hour, so a mistake cannot repeat itself for long.</li>
          <li>A button that may cost USD 0.20 or more, or was used a short time ago, shows the price and asks first.</li>
          <li>The same question again is answered from the saved answer, for nothing (a day to a month, by kind).</li>
        </ul>
      </section>
      {dfs.byKind.length > 0 && (
        <div className="grid gap-1.5">
          <Label>Where the money went this month</Label>
          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="px-3 py-1.5 font-medium">What</th>
                  <th className="px-2 py-1.5 text-right font-medium">Requests</th>
                  <th className="px-2 py-1.5 text-right font-medium" title="Answered from a saved answer, for nothing">
                    Reused
                  </th>
                  <th className="px-3 py-1.5 text-right font-medium">Cost</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {dfs.byKind.map((k) => (
                  <tr key={k.kind}>
                    <td className="px-3 py-1.5">{KIND_LABEL[k.kind] ?? k.kind}</td>
                    <td className="px-2 py-1.5 text-right tabular-nums">{k.calls.toLocaleString("en-US")}</td>
                    <td className="px-2 py-1.5 text-right text-muted-foreground tabular-nums">{k.reused ? `${k.reused} (saved $${k.saved.toFixed(2)})` : "—"}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">${k.usd.toFixed(k.usd && k.usd < 0.01 ? 4 : 2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      <div className="grid gap-1.5">
        <Label>Spent this month, by project</Label>
        <ul className="divide-y rounded-md border">
          {dfs.byProject.map((p) => (
            <li key={p.domain} className="flex items-center justify-between gap-3 px-3 py-1.5">
              <Link href={`/seo/${p.domain}/settings`} className="truncate font-medium hover:underline">
                {p.domain}
              </Link>
              <span className="tabular-nums text-muted-foreground">${p.usd.toFixed(2)}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          pending={saving}
          onClick={() =>
            startSave(async () => {
              const res = await saveDfsAction({ login, password, budgetUsd: Number(budget) || 0, dailyUsd: Number(daily) || 0 });
              if (res.error !== undefined) return void toast.error(res.error);
              setPassword("");
              toast.success("Saved");
              router.refresh();
            })
          }
        >
          Save
        </Button>
        <Button
          size="sm"
          variant="outline"
          pending={testing}
          disabled={!dfs.connected}
          onClick={() =>
            startTest(async () => {
              const res = await testDfsAction();
              if (res.error !== undefined) return void toast.error(res.error);
              toast.success(res.value.balance === null ? "Works" : `Works: account balance USD ${res.value.balance.toFixed(2)}`);
              router.refresh();
            })
          }
        >
          <PlugZap /> Test
        </Button>
      </div>
    </div>
  );
}
