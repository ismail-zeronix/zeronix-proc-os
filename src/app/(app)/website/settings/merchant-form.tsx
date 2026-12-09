"use client";

import { Check, Copy, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { categorySetting, GOOGLE_CATEGORIES, type MerchantIssue, type MerchantSettings } from "@/lib/website/merchant-core";
import { regenerateMerchantAction, saveMerchantAction } from "./actions";

type Check = { at: string; included: number; skipped: (MerchantIssue & { reason: string })[]; warnings: MerchantIssue[]; byCategory: Record<string, number> };

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });
/** "Laptops" from "Electronics > Computers > Laptops". */
const leaf = (path: string) => path.split(" > ").pop()!;

/** Issues grouped by their text (the size or count in it removed), biggest group first. */
type Issue = MerchantIssue & { reason?: string };

function groups(list: Issue[]) {
  const by = new Map<string, Issue[]>();
  for (const i of list) {
    const key = i.reason ?? i.text.replace(/\s*\(.*?\)|:.*$/g, "").replace(/\d+ × \d+/, "too small");
    by.set(key, [...(by.get(key) ?? []), i]);
  }
  return [...by.entries()].sort((a, b) => b[1].length - a[1].length);
}

function IssueList({ title, list, tone }: { title: string; list: Issue[]; tone: "muted" | "warn" }) {
  if (!list.length) return null;
  return (
    <details className="rounded-md border">
      <summary className="cursor-pointer px-2.5 py-1.5 text-xs font-medium">
        {title} <span className={tone === "warn" ? "text-amber-700" : "text-muted-foreground"}>({list.length})</span>
      </summary>
      <div className="grid max-h-72 gap-2 overflow-y-auto border-t px-2.5 py-2">
        {groups(list).map(([label, items]) => (
          <div key={label} className="grid gap-0.5">
            <span className="text-xs font-medium">
              {label} <span className="text-muted-foreground">· {items.length}</span>
            </span>
            {items.map((i) => (
              <Link key={`${i.productId}-${i.text}`} href={`/website/products/${i.productId}`} className="truncate text-xs text-muted-foreground hover:text-foreground hover:underline" title={i.text}>
                {i.name}
                {i.reason ? "" : <span className="text-muted-foreground/70"> · {i.text}</span>}
              </Link>
            ))}
          </div>
        ))}
      </div>
    </details>
  );
}

/**
 * Google Merchant Center (owner 2026-12-02): the feed address, what goes in (categories with their Google category,
 * left-out products, "ships soon" items, delivery on each item), and "Regenerate and check" with what Google will see.
 */
export function MerchantForm({
  merchant,
  categories,
  check,
  feedUrl,
  canEdit,
}: {
  merchant: MerchantSettings;
  categories: { slug: string; name: string; published: boolean }[];
  check: Check | null;
  feedUrl: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [f, setF] = useState(merchant);
  const [excluded, setExcluded] = useState(merchant.excluded.join("\n"));
  const [saving, startSave] = useTransition();
  const [checking, startCheck] = useTransition();
  const [copied, setCopied] = useState(false);
  const patch = (p: Partial<MerchantSettings>) => setF((x) => ({ ...x, ...p }));
  const patchShip = (p: Partial<MerchantSettings["shipping"]>) => setF((x) => ({ ...x, shipping: { ...x.shipping, ...p } }));
  const setCat = (slug: string, p: Partial<{ include: boolean; googleCategory: string }>) => setF((x) => ({ ...x, categories: { ...x.categories, [slug]: { ...categorySetting(x, slug), ...p } } }));
  const dayInput = (value: number, on: (n: number) => void, label: string) => (
    <Input type="number" min={0} max={30} value={value} disabled={!canEdit || !f.shipping.enabled} aria-label={label} onChange={(e) => on(Math.max(0, Math.min(30, Math.floor(Number(e.target.value) || 0))))} className="h-7 w-14 px-1.5 text-xs" />
  );

  return (
    <div className="grid gap-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2">
          <Checkbox checked={f.enabled} disabled={!canEdit} onCheckedChange={(on) => patch({ enabled: on === true })} />
          Product feed on
        </label>
        <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-xs">{feedUrl}</code>
        <Button
          size="sm"
          variant="outline"
          onClick={() => {
            void navigator.clipboard.writeText(feedUrl);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />} Copy
        </Button>
        <Button
          size="sm"
          variant="outline"
          pending={checking}
          onClick={() =>
            startCheck(async () => {
              const res = await regenerateMerchantAction();
              if (res.error !== undefined) return void toast.error(res.error);
              const v = res.value;
              toast.success(`Feed regenerated: ${v.included} products in, ${v.skipped} left out, ${v.warnings} to improve${v.siteRefreshed ? "" : ". The site could not be reached; it refreshes by itself within 10 minutes."}`);
              router.refresh();
            })
          }
        >
          <RefreshCw className="size-3.5" /> Regenerate and check
        </Button>
      </div>
      <p className="-mt-1 text-xs text-muted-foreground">
        In Merchant Center, add this address as a scheduled fetch (daily). The feed also refreshes by itself within 10 minutes of a product change.
        {check ? ` Last check ${when(check.at)}: ${check.included} products in the feed, ${check.skipped.length} left out, ${check.warnings.length} to improve.` : " Not checked yet."}
      </p>

      <div className="grid gap-1.5 rounded-md border p-3 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-x-3">
        <label className="flex items-center gap-2 font-medium">
          Send at most
          <Input type="number" min={0} max={150000} step={1} value={f.maxItems || ""} placeholder="All" disabled={!canEdit} aria-label="Most products sent to Google" onChange={(e) => patch({ maxItems: Math.max(0, Math.min(150000, Math.floor(Number(e.target.value) || 0))) })} className="h-8 w-24" />
          products
        </label>
        <p className="text-xs text-muted-foreground">
          Empty = all. Use it when Merchant Center says &quot;Over capacity&quot;: enter the product limit your account shows, and the best products go first (in stock, fewest warnings, most pictures). Raise it when Google grants more.
        </p>
      </div>

      {check && (
        <div className="grid gap-1.5">
          <IssueList title="To improve" list={check.warnings} tone="warn" />
          <IssueList title="Left out of the feed" list={check.skipped} tone="muted" />
        </div>
      )}

      <div className="grid gap-1">
        <span className="font-medium">Categories</span>
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-xs">
            <thead className="bg-muted/50 text-muted-foreground">
              <tr>
                <th className="px-2 py-1.5 text-left font-medium">Site category</th>
                <th className="px-2 py-1.5 text-left font-medium">In feed</th>
                <th className="px-2 py-1.5 text-left font-medium">Google category</th>
                <th className="px-2 py-1.5 text-right font-medium">Products in</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {categories.map((c) => {
                const s = categorySetting(f, c.slug);
                return (
                  <tr key={c.slug} className={c.published ? "" : "text-muted-foreground"}>
                    <td className="px-2 py-1">
                      {c.name}
                      {!c.published && " (not published)"}
                    </td>
                    <td className="px-2 py-1">
                      <Checkbox checked={s.include} disabled={!canEdit} aria-label={`${c.name} in the feed`} onCheckedChange={(on) => setCat(c.slug, { include: on === true })} />
                    </td>
                    <td className="px-2 py-1">
                      <NativeSelect value={s.googleCategory} disabled={!canEdit || !s.include} onChange={(e) => setCat(c.slug, { googleCategory: e.target.value })} className="h-7 w-full min-w-48 text-xs" aria-label={`Google category for ${c.name}`}>
                        <NativeSelectOption value="">Let Google decide</NativeSelectOption>
                        {GOOGLE_CATEGORIES.map((g) => (
                          <NativeSelectOption key={g.id} value={g.id} title={g.path}>
                            {leaf(g.path)} ({g.id})
                          </NativeSelectOption>
                        ))}
                      </NativeSelect>
                    </td>
                    <td className="px-2 py-1 text-right tabular-nums">{check?.byCategory[c.slug] ?? "–"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">Pick a Google category only when every product in the category fits it; for mixed categories (accessories, workstations) let Google decide.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid content-start gap-1.5">
          <span className="font-medium">&quot;Ships soon&quot; products</span>
          <NativeSelect value={f.backorderDays > 0 ? "backorder" : "out"} disabled={!canEdit} onChange={(e) => patch({ backorderDays: e.target.value === "backorder" ? f.backorderDays || 7 : 0 })} className="h-8 text-xs">
            <NativeSelectOption value="out">Leave out of the feed</NativeSelectOption>
            <NativeSelectOption value="backorder">Send as backorder</NativeSelectOption>
          </NativeSelect>
          {f.backorderDays > 0 && (
            <label className="flex items-center gap-2 text-xs">
              Available in
              <Input type="number" min={1} max={365} value={f.backorderDays} disabled={!canEdit} onChange={(e) => patch({ backorderDays: Math.max(1, Math.min(365, Math.floor(Number(e.target.value) || 1))) })} className="h-7 w-16 px-1.5 text-xs" />
              days
            </label>
          )}
          <p className="text-xs text-muted-foreground">&quot;On order&quot; and &quot;price on request&quot; products never go to Google.</p>
        </div>
        <div className="grid content-start gap-1.5">
          <label className="flex items-center gap-2 font-medium">
            <Checkbox checked={f.shipping.enabled} disabled={!canEdit} onCheckedChange={(on) => patchShip({ enabled: on === true })} />
            Delivery on each item
          </label>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            Handling {dayInput(f.shipping.minHandlingDays, (n) => patchShip({ minHandlingDays: n }), "Fewest handling days")} to {dayInput(f.shipping.maxHandlingDays, (n) => patchShip({ maxHandlingDays: n }), "Most handling days")} days
          </div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            Transit {dayInput(f.shipping.minTransitDays, (n) => patchShip({ minTransitDays: n }), "Fewest transit days")} to {dayInput(f.shipping.maxTransitDays, (n) => patchShip({ maxTransitDays: n }), "Most transit days")} days
          </div>
          <p className="text-xs text-muted-foreground">Working days, UAE. The price comes from Store › delivery charges. Keep it the same as the /shipping page and Merchant Center.</p>
        </div>
      </div>

      <div className="grid gap-1.5">
        <span className="font-medium">Leave these products out</span>
        <Textarea rows={3} value={excluded} disabled={!canEdit} placeholder={"One per line: the product's web address name (slug) or part number"} onChange={(e) => setExcluded(e.target.value)} className="text-xs" />
      </div>

      {canEdit && (
        <Button
          size="sm"
          className="justify-self-start"
          pending={saving}
          onClick={() =>
            startSave(async () => {
              const res = await saveMerchantAction({ ...f, excluded: excluded.split(/\r?\n/) });
              if (res.error !== undefined) return void toast.error(res.error);
              toast.success(res.value.siteRefreshed ? "Saved. The feed is updated; press Regenerate and check to see the result." : "Saved. The site refreshes the feed within 10 minutes.");
              router.refresh();
            })
          }
        >
          Save Merchant Center settings
        </Button>
      )}
    </div>
  );
}
