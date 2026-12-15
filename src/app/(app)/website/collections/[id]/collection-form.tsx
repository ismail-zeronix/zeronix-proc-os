"use client";

import { Archive, CircleAlert, CircleCheck, CircleX, Copy, Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { BLANK_RULE, COLLECTION_SORT_LABELS, COLLECTION_SORTS, MAX_COLLECTION_PRODUCTS, MIN_COLLECTION_PRODUCTS } from "@/lib/website/collections-core";
import type { SiteProductSummary } from "@/lib/website/contract";
import type { SiteCheck, SiteCollectionRule } from "@/lib/website/types";
import { FaqRows, Field, ImagesField, LinesInput, Panel } from "../../catalog-ui";
import { collectionPreviewLinkAction, duplicateCollectionAction, previewCollectionAction, saveCollectionAction, setCollectionStatusAction, type CollectionFormInput } from "../../collection-actions";
import { MultiPick } from "../../multi-pick";
import { SitePreview } from "../../site-preview";

const blank: CollectionFormInput = { slug: "", name: "", heading: "", summary: "", criteria: "", intro: "", rule: BLANK_RULE, pickMpns: [], faq: [], seo: {}, image: null, sort: 0 };

const LEVEL = {
  ok: <CircleCheck className="size-4 shrink-0 text-emerald-600" aria-label="OK" />,
  warn: <CircleAlert className="size-4 shrink-0 text-amber-600" aria-label="Check" />,
  fail: <CircleX className="size-4 shrink-0 text-destructive" aria-label="Missing" />,
};

const num = (v: string) => (v.trim() === "" ? null : Math.max(0, Number(v) || 0));
const aed = (p: SiteProductSummary) => (p.price ? `AED ${Number(p.price).toLocaleString("en-AE", { maximumFractionDigits: 2 })}` : p.priceMode === "public" ? "No price" : "On request");

/**
 * Website › Collections › one collection. Left: what the page says and which products it shows, with the products and
 * checks updated as you type. Right: the real page on the site as saved, at phone to desktop widths, and Publish (admins).
 */
export function CollectionForm({
  id,
  status,
  isAdmin,
  initial,
  categories,
  brands,
  tags,
}: {
  id?: number;
  status: "draft" | "published" | "archived";
  isAdmin: boolean;
  initial?: Partial<CollectionFormInput>;
  categories: { slug: string; name: string }[];
  brands: { slug: string; name: string }[];
  tags: string[];
}) {
  const router = useRouter();
  const [f, setF] = useState<CollectionFormInput>({ ...blank, ...initial, rule: { ...BLANK_RULE, ...initial?.rule }, seo: initial?.seo ?? {} });
  const patch = (p: Partial<CollectionFormInput>) => setF((cur) => ({ ...cur, ...p }));
  const rule = (p: Partial<SiteCollectionRule>) => setF((cur) => ({ ...cur, rule: { ...cur.rule, ...p } }));
  const [saved, setSaved] = useState(() => JSON.stringify(f));
  const dirty = JSON.stringify(f) !== saved;
  const [pending, start] = useTransition();
  const [version, setVersion] = useState(0);
  const [live, setLive] = useState<{ products: SiteProductSummary[]; checks: SiteCheck[]; missing: string[] } | null>(null);

  // the products and checks for the form as it stands, a moment after the last change
  const key = JSON.stringify({ r: f.rule, p: f.pickMpns, n: f.name, s: f.summary, c: f.criteria, i: f.intro, q: f.faq.length, seo: f.seo });
  useEffect(() => {
    const t = setTimeout(async () => {
      const res = await previewCollectionAction(f);
      if (res.error === undefined) setLive(res.value);
    }, 600);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // leaving with unsaved changes asks first
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = (then?: (id: number) => Promise<void>) =>
    start(async () => {
      const res = await saveCollectionAction({ ...f, pickMpns: f.pickMpns.map((m) => m.trim()).filter(Boolean) }, id);
      if (res.error !== undefined) return void toast.error(res.error);
      setSaved(JSON.stringify(f));
      if (then) await then(res.value);
      else toast.success("Saved");
      if (!id) return router.replace(`/website/collections/${res.value}`);
      setVersion((v) => v + 1);
      router.refresh();
    });

  const setStatus = (to: "draft" | "published" | "archived", verb: string) =>
    save(async (savedId) => {
      const res = await setCollectionStatusAction([savedId], to);
      if (res.error !== undefined) return void toast.error(res.error);
      toast.success(`Saved and ${verb}`);
    });

  const getLink = useCallback(() => collectionPreviewLinkAction(id ?? 0), [id]);
  const shown = live?.products ?? [];

  return (
    <form
      className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {/* one track of minmax(0,1fr): a long hint in a panel title must not push the panels under the preview */}
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3">
        <Panel title="Collection" hint="A buyer's question a category cannot answer: AI laptops, laptops under AED 3,000, mini PCs for AI agents">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="name" label="Name">
              <Input id="name" value={f.name} placeholder="AI laptops" onChange={(e) => patch({ name: e.target.value })} />
            </Field>
            <Field id="slug" label="Web address" hint={`/collections/${f.slug || "made-from-the-name"}: keep it for good, no year in it`}>
              <Input id="slug" value={f.slug} placeholder="ai-laptops" onChange={(e) => patch({ slug: e.target.value })} />
            </Field>
          </div>
          <Field id="heading" label="Page heading" hint="Empty = the name. e.g. AI laptops in the UAE">
            <Input id="heading" value={f.heading} onChange={(e) => patch({ heading: e.target.value })} />
          </Field>
          <Field id="summary" label="Short answer" hint="40–60 words under the heading: what Google snippets and AI assistants quote. Answer the question directly.">
            <Textarea id="summary" rows={3} value={f.summary} onChange={(e) => patch({ summary: e.target.value })} />
          </Field>
          <Field id="criteria" label="Why these qualify" hint="What a product needs to be here, in plain words: e.g. an NPU of 40+ TOPS or an RTX GPU with 8 GB+, and 16 GB memory or more">
            <Textarea id="criteria" rows={2} value={f.criteria} onChange={(e) => patch({ criteria: e.target.value })} />
          </Field>
        </Panel>

        <Panel title="Products" hint="Picked products first, in their order, then every published product matching all the filters you set. Prices and stock stay live.">
          <Field id="picks" label="Pick by hand" hint="Part numbers, one per line">
            <LinesInput id="picks" value={f.pickMpns} onChange={(pickMpns) => patch({ pickMpns })} rows={3} />
          </Field>
          {live && live.missing.length > 0 && <p className="text-xs text-destructive">No product has the part number {live.missing.join(", ")}.</p>}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="cats" label="Categories" hint="A parent includes its sub-categories">
              <MultiPick id="cats" value={f.rule.categories} options={categories.map((c) => ({ value: c.slug, label: c.name }))} onChange={(categories) => rule({ categories })} placeholder="Any category" />
            </Field>
            <Field id="brands" label="Brands">
              <MultiPick id="brands" value={f.rule.brands} options={brands.map((b) => ({ value: b.slug, label: b.name }))} onChange={(brands) => rule({ brands })} placeholder="Any brand" />
            </Field>
            <Field id="tags" label="Tags" hint="Products with any of these tags (set in Website › Products)">
              <MultiPick id="tags" value={f.rule.tags} options={tags.map((t) => ({ value: t, label: t }))} onChange={(tags) => rule({ tags })} placeholder={tags.length ? "Any tag" : "No tags on products yet"} />
            </Field>
            <div className="grid grid-cols-2 gap-2">
              <Field id="pmin" label="Price from (AED)">
                <Input id="pmin" type="number" min={0} inputMode="numeric" value={f.rule.priceMin ?? ""} onChange={(e) => rule({ priceMin: num(e.target.value) })} />
              </Field>
              <Field id="pmax" label="Price up to (AED)">
                <Input id="pmax" type="number" min={0} inputMode="numeric" value={f.rule.priceMax ?? ""} onChange={(e) => rule({ priceMax: num(e.target.value) })} />
              </Field>
            </div>
            <Field id="sort" label="Order">
              <NativeSelect id="sort" value={f.rule.sort} onChange={(e) => rule({ sort: e.target.value as SiteCollectionRule["sort"] })}>
                {COLLECTION_SORTS.map((s) => (
                  <NativeSelectOption key={s} value={s}>
                    {COLLECTION_SORT_LABELS[s]}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
            <Field id="limit" label="Most products" hint={`${MIN_COLLECTION_PRODUCTS}–${MAX_COLLECTION_PRODUCTS}`}>
              <Input id="limit" type="number" min={MIN_COLLECTION_PRODUCTS} max={MAX_COLLECTION_PRODUCTS} value={f.rule.limit} onChange={(e) => rule({ limit: Math.min(MAX_COLLECTION_PRODUCTS, Math.max(MIN_COLLECTION_PRODUCTS, Number(e.target.value) || MIN_COLLECTION_PRODUCTS)) })} />
            </Field>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={f.rule.inStockOnly} onCheckedChange={(on) => rule({ inStockOnly: on === true })} /> Only products marked In stock
          </label>
          <div className="rounded-md border">
            <p className="border-b px-2.5 py-1.5 text-xs text-muted-foreground">{live ? `${shown.length} product${shown.length === 1 ? "" : "s"} on the page now` : "Finding products…"}</p>
            <ol className="max-h-64 overflow-y-auto text-sm">
              {shown.map((p, i) => (
                <li key={p.slug} className="flex items-center gap-2 border-b px-2.5 py-1 last:border-b-0">
                  <span className="w-5 text-right text-xs text-muted-foreground tabular-nums">{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate">{p.name}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{p.mpn}</span>
                  <span className="w-24 shrink-0 text-right text-xs tabular-nums">
                    {aed(p)}
                    {p.compareAtPrice && <span className="ml-1 text-emerald-700">sale</span>}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </Panel>

        <Panel title="Buying advice" hint={`Markdown under the products: how to choose, what matters, who it suits. 120+ words to be in search.`}>
          <Textarea aria-label="Buying advice" rows={10} value={f.intro} onChange={(e) => patch({ intro: e.target.value })} />
        </Panel>

        <Panel title="Questions and answers" hint="Shown on the page and as FAQ data for search engines">
          <FaqRows value={f.faq} onChange={(faq) => patch({ faq })} />
        </Panel>

        <Panel title="Search and sharing">
          <Field id="seo-title" label="Search title" hint="Empty = the heading. 60 characters or fewer.">
            <Input id="seo-title" value={f.seo.title ?? ""} onChange={(e) => patch({ seo: { ...f.seo, title: e.target.value } })} />
          </Field>
          <Field id="seo-desc" label="Search description" hint="Empty = the short answer. 110–160 characters.">
            <Textarea id="seo-desc" rows={2} value={f.seo.description ?? ""} onChange={(e) => patch({ seo: { ...f.seo, description: e.target.value } })} />
          </Field>
          <Field id="share" label="Share picture" hint="For links shared on WhatsApp, LinkedIn and others; empty = a product picture">
            <ImagesField value={f.image ? [f.image] : []} onChange={(v) => patch({ image: v[0] ?? null })} altDefault={f.name} />
          </Field>
        </Panel>
      </div>

      <div className="grid content-start gap-3 lg:sticky lg:top-14 lg:h-[calc(100dvh-4.5rem)] lg:grid-rows-[auto_auto_minmax(0,1fr)]">
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card p-2">
          <Button type="submit" size="sm" pending={pending} disabled={!dirty && Boolean(id)}>
            {dirty || !id ? "Save" : "Saved"}
          </Button>
          {id && isAdmin && status !== "published" && (
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setStatus("published", "published")}>
              <Eye /> Publish
            </Button>
          )}
          {id && isAdmin && status === "published" && (
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setStatus("draft", "moved to draft")}>
              <EyeOff /> Unpublish
            </Button>
          )}
          {id && isAdmin && status !== "archived" && (
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setStatus("archived", "archived")}>
              <Archive /> Archive
            </Button>
          )}
          {id && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const res = await duplicateCollectionAction(id);
                  if (res.error !== undefined) return void toast.error(res.error);
                  toast.success("Copied as a draft");
                  router.push(`/website/collections/${res.value}`);
                })
              }
            >
              <Copy /> Duplicate
            </Button>
          )}
          <span className="ml-auto text-xs text-muted-foreground">{!isAdmin ? "An admin publishes" : status === "published" ? "Live: saving changes the site" : "Not on the site yet"}</span>
        </div>

        {live && (
          <ul className="grid gap-1 rounded-lg border bg-card p-2 text-sm sm:grid-cols-2">
            {live.checks.map((c) => (
              <li key={c.key} className="flex items-start gap-2" title={c.detail}>
                {LEVEL[c.level]}
                <span className="min-w-0">
                  <span className="font-medium">{c.label}</span>
                  {c.detail && <span className="block text-xs text-muted-foreground">{c.detail}</span>}
                </span>
              </li>
            ))}
          </ul>
        )}

        {id ? (
          <SitePreview getLink={getLink} version={version} className="min-h-[32rem] lg:min-h-0" />
        ) : (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">Save the collection to see it on the site, at phone, tablet and desktop sizes, before it goes live.</p>
        )}
      </div>
    </form>
  );
}

