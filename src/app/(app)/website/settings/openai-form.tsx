"use client";

import { Check, Copy, Eye, FileDown, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { ExportButton } from "@/components/export-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import type { OpenAIFeedCheck } from "@/lib/website/openai-feed";
import type { FeedIssue, MarketStatus, OpenAIFeedSettings } from "@/lib/website/openai-feed-core";
import { previewOpenAIFeedAction, saveOpenAIFeedAction, validateOpenAIFeedAction } from "./actions";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });
const kb = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

function CopyUrl({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-xs">{url}</code>
      <Button
        size="icon-sm"
        variant="outline"
        aria-label={`Copy ${url}`}
        onClick={() => {
          void navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      </Button>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string | number; tone?: "warn" }) {
  return (
    <div className="grid gap-0.5 rounded-md border px-2.5 py-1.5">
      <span className="text-[11px] text-muted-foreground">{label}</span>
      <span className={`text-sm font-semibold tabular-nums ${tone === "warn" && value !== 0 ? "text-amber-700" : ""}`}>{value}</span>
    </div>
  );
}

/** Issues grouped by code, biggest group first, each product linking to its edit page. */
function IssueList({ title, list, tone }: { title: string; list: FeedIssue[]; tone: "muted" | "warn" }) {
  if (!list.length) return null;
  const by = new Map<string, FeedIssue[]>();
  for (const i of list) by.set(i.code, [...(by.get(i.code) ?? []), i]);
  return (
    <details className="rounded-md border">
      <summary className="cursor-pointer px-2.5 py-1.5 text-xs font-medium">
        {title} <span className={tone === "warn" ? "text-amber-700" : "text-muted-foreground"}>({list.length})</span>
      </summary>
      <div className="grid max-h-80 gap-2 overflow-y-auto border-t px-2.5 py-2">
        {[...by.values()]
          .sort((a, b) => b.length - a.length)
          .map((items) => (
            <div key={items[0].code} className="grid gap-0.5">
              <span className="text-xs font-medium">
                {items[0].message.split(":")[0]} <span className="text-muted-foreground">· {items.length} · {items[0].fix}</span>
              </span>
              {items.map((i) => (
                <Link key={`${i.productId}-${i.code}`} href={`/website/products/${i.productId}`} className="truncate text-xs text-muted-foreground hover:text-foreground hover:underline" title={i.message}>
                  {i.name}
                  {i.message.includes(": ") && <span className="text-muted-foreground/70"> · {i.message.split(": ").slice(1).join(": ")}</span>}
                </Link>
              ))}
            </div>
          ))}
      </div>
    </details>
  );
}

/**
 * ChatGPT product feed (owner 2026-12-09): market status first (development only until OpenAI confirms AE / AED),
 * the eligibility flags (search on, ads and checkout always off), the feed links, Validate / Preview / downloads, the
 * last check, and the settings.
 */
export function OpenAIFeedForm({ settings, check, market, feedBase, canEdit }: { settings: OpenAIFeedSettings; check: OpenAIFeedCheck | null; market: MarketStatus; feedBase: string; canEdit: boolean }) {
  const router = useRouter();
  const [f, setF] = useState(settings);
  const [excluded, setExcluded] = useState(settings.excluded.join("\n"));
  const [targets, setTargets] = useState(settings.targetCountries.join(", "));
  const [preview, setPreview] = useState<{ text: string; total: number } | null>(null);
  const [saving, startSave] = useTransition();
  const [checking, startCheck] = useTransition();
  const [loading, startPreview] = useTransition();
  const patch = (p: Partial<OpenAIFeedSettings>) => setF((x) => ({ ...x, ...p }));
  const errors = check?.issues.filter((i) => i.severity === "error") ?? [];
  const warnings = check?.issues.filter((i) => i.severity === "warning") ?? [];
  const lastOk = check?.runs.find((r) => r.ok);
  const lastRun = check?.runs[0];

  return (
    <div className="grid gap-3 text-sm">
      {!market.ready && (
        <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <span className="font-medium">Development only.</span> {market.reason}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 ring-1 ring-emerald-600/20 ring-inset">
          <ShieldCheck className="size-3.5" /> Organic search {f.searchEligible ? "on" : "off"}
        </span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground ring-1 ring-border ring-inset">Ads off (always)</span>
        <span className="rounded-full bg-muted px-2 py-0.5 text-muted-foreground ring-1 ring-border ring-inset">ChatGPT checkout off (always)</span>
        <span className="text-muted-foreground">Buyers are sent to zeronixtech.com to buy or ask for a quote.</span>
      </div>

      <div className="grid gap-1.5">
        <label className="flex items-center gap-2 font-medium">
          <Checkbox checked={f.enabled} disabled={!canEdit} onCheckedChange={(on) => patch({ enabled: on === true })} />
          Public feed on
        </label>
        <CopyUrl url={`${feedBase}.jsonl`} />
        <CopyUrl url={`${feedBase}.csv`} />
        <p className="text-xs text-muted-foreground">
          Off: both addresses answer 404 (downloads below still work). The site refreshes its copy within 10 minutes of a product change, and at once on Validate. Nothing is sent to OpenAI by itself: submit in ChatGPT Business Hub when the market is confirmed.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          size="sm"
          pending={checking}
          onClick={() =>
            startCheck(async () => {
              const res = await validateOpenAIFeedAction();
              if (res.error !== undefined) return void toast.error(res.error);
              const v = res.value;
              toast.success(`Checked: ${v.included} products in, ${v.errors} left out, ${v.warnings} to improve${v.siteRefreshed ? "" : ". The site could not be reached; it refreshes by itself within 10 minutes."}`);
              router.refresh();
            })
          }
        >
          <ShieldCheck className="size-3.5" /> Validate and refresh
        </Button>
        <Button
          size="sm"
          variant="outline"
          pending={loading}
          onClick={() =>
            startPreview(async () => {
              const res = await previewOpenAIFeedAction();
              if (res.error !== undefined) return void toast.error(res.error);
              setPreview(res.value);
            })
          }
        >
          <Eye className="size-3.5" /> Preview
        </Button>
        <ExportButton size="sm" variant="outline" url="/api/website/openai-feed?format=jsonl" label="ChatGPT feed (JSONL)">
          <FileDown className="size-3.5" /> JSONL
        </ExportButton>
        <ExportButton size="sm" variant="outline" url="/api/website/openai-feed?format=csv" label="ChatGPT feed (CSV)">
          <FileDown className="size-3.5" /> CSV
        </ExportButton>
        <ExportButton size="sm" variant="outline" url="/api/website/openai-feed?format=report" label="ChatGPT feed check" disabled={!check}>
          <FileDown className="size-3.5" /> Check report
        </ExportButton>
        <Link href="/website/settings/merchant" className="ml-auto text-xs text-muted-foreground hover:text-foreground hover:underline">
          Google Merchant Center feed →
        </Link>
      </div>

      {preview && (
        <div className="grid gap-1">
          <span className="text-xs text-muted-foreground">First {Math.min(5, preview.total)} of {preview.total} rows, exactly as in the JSONL file:</span>
          <pre className="max-h-72 overflow-auto rounded-md border bg-muted/40 p-2 text-[11px] leading-snug whitespace-pre-wrap break-all">{preview.text || "(no rows)"}</pre>
        </div>
      )}

      {check ? (
        <>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
            <Stat label="Published products" value={check.summary.published} />
            <Stat label="In the feed" value={check.summary.included} />
            <Stat label="Left out" value={check.summary.excluded} />
            <Stat label="With data errors" value={check.summary.withErrors} tone="warn" />
            <Stat label="No part number or barcode" value={check.summary.missingIdentifiers} tone="warn" />
            <Stat label="No public price" value={check.summary.missingPrices} />
            <Stat label="No picture" value={check.summary.missingImages} tone="warn" />
            <Stat label="Stock unknown" value={check.summary.unknownAvailability} tone="warn" />
            <Stat label="Feed size" value={kb(check.summary.size)} />
            <Stat label="Last good check" value={lastOk ? when(lastOk.at) : "–"} />
          </div>
          {lastRun && !lastRun.ok && <p className="text-xs text-destructive">The last check failed ({when(lastRun.at)}): {lastRun.error}. The result above is from the check before.</p>}
          <div className="grid gap-1.5">
            <IssueList title="Left out of the feed" list={errors} tone="muted" />
            <IssueList title="To improve" list={warnings} tone="warn" />
            <details className="rounded-md border">
              <summary className="cursor-pointer px-2.5 py-1.5 text-xs font-medium">Check log ({check.runs.length})</summary>
              <table className="w-full border-t text-xs">
                <tbody className="divide-y">
                  {check.runs.map((r) => (
                    <tr key={r.at} className={r.ok ? "" : "text-destructive"}>
                      <td className="px-2.5 py-1">{when(r.at)}</td>
                      <td className="px-2 py-1">{r.ok ? `${r.included} in · ${r.errors} left out · ${r.warnings} to improve` : `Failed: ${r.error}`}</td>
                      <td className="px-2.5 py-1 text-right text-muted-foreground tabular-nums">{(r.ms / 1000).toFixed(1)} s</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </div>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">Not checked yet: press Validate and refresh.</p>
      )}

      <div className="grid gap-3 rounded-md border p-3 sm:grid-cols-2">
        <label className="grid gap-1 text-xs">
          <span className="font-medium">Seller name</span>
          <Input value={f.sellerName} disabled={!canEdit} onChange={(e) => patch({ sellerName: e.target.value })} className="h-8" />
        </label>
        <div className="grid grid-cols-3 gap-2">
          <label className="grid gap-1 text-xs">
            <span className="font-medium">Store country</span>
            <Input value={f.storeCountry} disabled={!canEdit} maxLength={2} onChange={(e) => patch({ storeCountry: e.target.value.toUpperCase() })} className="h-8" />
          </label>
          <label className="grid gap-1 text-xs">
            <span className="font-medium">Sells to</span>
            <Input value={targets} disabled={!canEdit} onChange={(e) => setTargets(e.target.value.toUpperCase())} className="h-8" placeholder="AE" />
          </label>
          <label className="grid gap-1 text-xs">
            <span className="font-medium">Currency</span>
            <Input value={f.currency} disabled={!canEdit} maxLength={3} onChange={(e) => patch({ currency: e.target.value.toUpperCase() })} className="h-8" />
          </label>
        </div>
        <label className="flex items-start gap-2 text-xs sm:col-span-2">
          <Checkbox checked={f.marketConfirmed} disabled={!canEdit} onCheckedChange={(on) => patch({ marketConfirmed: on === true })} className="mt-0.5" />
          <span>
            <span className="font-medium">OpenAI has confirmed {f.storeCountry || "this country"} / {f.currency || "this currency"} for our account</span>
            <span className="block text-muted-foreground">Tick only after Business Hub accepts the country and currency. Never change the store country or currency to get past the check: the shop is in the UAE and prices are AED including VAT.</span>
          </span>
        </label>
        <label className="flex items-center gap-2 text-xs sm:col-span-2">
          <Checkbox checked={f.searchEligible} disabled={!canEdit} onCheckedChange={(on) => patch({ searchEligible: on === true })} />
          <span className="font-medium">Show in ChatGPT search</span>
          <span className="text-muted-foreground">(off sends every product with search turned off)</span>
        </label>
        <label className="grid gap-1 text-xs">
          <span className="font-medium">&quot;Ships soon&quot; products</span>
          <NativeSelect value={f.shipsSoon} disabled={!canEdit} onChange={(e) => patch({ shipsSoon: e.target.value as "backorder" | "exclude" })} className="h-8 text-xs">
            <NativeSelectOption value="backorder">Send as backorder</NativeSelectOption>
            <NativeSelectOption value="exclude">Leave out</NativeSelectOption>
          </NativeSelect>
        </label>
        <label className="grid gap-1 text-xs">
          <span className="font-medium">&quot;Ordered in for you&quot; products</span>
          <NativeSelect value={f.onOrder} disabled={!canEdit} onChange={(e) => patch({ onOrder: e.target.value as "backorder" | "exclude" })} className="h-8 text-xs">
            <NativeSelectOption value="exclude">Leave out</NativeSelectOption>
            <NativeSelectOption value="backorder">Send as backorder</NativeSelectOption>
          </NativeSelect>
        </label>
        <div className="grid gap-1 text-xs sm:col-span-2">
          <span className="font-medium">Trust an &quot;in stock&quot; label for</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <Input type="number" min={0} max={365} value={f.stockFreshDays} disabled={!canEdit} onChange={(e) => patch({ stockFreshDays: Math.max(0, Math.min(365, Math.floor(Number(e.target.value) || 0))) })} className="h-7 w-16 px-1.5 text-xs" aria-label="Days an in-stock label is trusted" />
            days after the product was last saved; after that
            <NativeSelect value={f.staleStock} disabled={!canEdit || f.stockFreshDays === 0} onChange={(e) => patch({ staleStock: e.target.value as "unknown" | "exclude" })} className="h-7 w-auto text-xs">
              <NativeSelectOption value="unknown">send stock as unknown</NativeSelectOption>
              <NativeSelectOption value="exclude">leave the product out</NativeSelectOption>
            </NativeSelect>
          </div>
          <span className="text-muted-foreground">0 = always trust it. The stock label is set by hand on each product, so an old one may no longer be true.</span>
        </div>
        <label className="grid gap-1 text-xs sm:col-span-2">
          <span className="font-medium">Leave these out of the ChatGPT feed</span>
          <Textarea rows={3} value={excluded} disabled={!canEdit} placeholder={"One per line: a product's web address name (slug), its part number, or a category slug"} onChange={(e) => setExcluded(e.target.value)} className="text-xs" />
          <span className="text-muted-foreground">They stay on the website and in the Google feed.</span>
        </label>
      </div>

      {canEdit && (
        <Button
          size="sm"
          className="justify-self-start"
          pending={saving}
          onClick={() =>
            startSave(async () => {
              const res = await saveOpenAIFeedAction({ ...f, targetCountries: targets.split(/[\s,]+/).filter(Boolean), excluded: excluded.split(/\r?\n/) });
              if (res.error !== undefined) return void toast.error(res.error);
              toast.success(res.value.siteRefreshed ? "Saved. Press Validate and refresh to see the result." : "Saved. The site refreshes the feed within 10 minutes.");
              router.refresh();
            })
          }
        >
          Save ChatGPT feed settings
        </Button>
      )}
    </div>
  );
}
