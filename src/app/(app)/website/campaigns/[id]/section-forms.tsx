"use client";

import { ArrowDown, ArrowUp, ImagePlus, Images, Plus, Trash2, X } from "lucide-react";
import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { MediaPicker } from "@/components/media-library";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { savingLabel } from "@/lib/image-compress";
import { type CampaignSection } from "@/lib/website/campaign-core";
import { COLLECTION_SORT_LABELS, COLLECTION_SORTS, MAX_COLLECTION_PRODUCTS, MIN_COLLECTION_PRODUCTS } from "@/lib/website/collections-core";
import { bannerSize, CAMPAIGN_BGS, CAMPAIGN_GAPS, CAMPAIGN_PADS, CAMPAIGN_PICTURE_SIZES, CAMPAIGN_SPACES, SITE_ICONS, type CampaignLayout, type CampaignPictureSize, type CampaignThemeColors } from "@/lib/website/contract";
import { PICTURE_ACCEPT, uploadSitePicture } from "@/lib/website/picture-upload";
import type { SiteCollectionRule, SiteImage } from "@/lib/website/types";
import { cn } from "@/lib/utils";
import { FaqRows, Field, LinesInput, Rows } from "../../catalog-ui";
import { MultiPick } from "../../multi-pick";

/** What the section forms pick from (loaded once by the builder page). */
export interface BuilderLists {
  categories: { slug: string; name: string }[];
  brands: { slug: string; name: string }[];
  tags: string[];
  collections: { slug: string; name: string }[];
  /** The campaign's media library folder: uploads go there and the picker opens there. */
  folder: number | null;
}

// ---------- small controls ----------

/** A row of small buttons for one choice (named steps, never free numbers). */
export function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: readonly { value: T; label: string; title?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="inline-flex max-w-full flex-wrap rounded-lg border bg-muted/50 p-0.5" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          title={o.title}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn("h-6 min-w-7 rounded-md px-1.5 text-[11px] font-medium", value === o.value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const opts = <T extends string>(list: readonly T[], labels: Partial<Record<T, string>> = {}) => list.map((v) => ({ value: v, label: labels[v] ?? v.toUpperCase() }));
const nums = (n: number) => Array.from({ length: n }, (_, i) => ({ value: i + 1, label: String(i + 1) }));

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-center gap-2">
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Space, width, background, columns and gap of one section. */
export function LayoutFields({ type, layout, onChange, colors }: { type: CampaignSection["type"]; layout: CampaignLayout; onChange: (l: CampaignLayout) => void; colors: CampaignThemeColors }) {
  const set = (p: Partial<CampaignLayout>) => onChange({ ...layout, ...p });
  const grid = type === "products" || type === "banners" || type === "tiles" || type === "trust";
  const bgColor: Record<CampaignLayout["bg"], string> = { none: "transparent", panel: colors.panel, soft: colors.soft, primary: colors.primary, accent: colors.accent };
  return (
    <div className="grid gap-2">
      <Row label="Space above">
        <Seg label="Space above" value={layout.mt} options={opts(CAMPAIGN_SPACES, { none: "0" })} onChange={(mt) => set({ mt })} />
      </Row>
      <Row label="Space below">
        <Seg label="Space below" value={layout.mb} options={opts(CAMPAIGN_SPACES, { none: "0" })} onChange={(mb) => set({ mb })} />
      </Row>
      <Row label="Inner space">
        <Seg label="Inner space" value={layout.pad} options={opts(CAMPAIGN_PADS, { none: "0" })} onChange={(pad) => set({ pad })} />
      </Row>
      <Row label="Width">
        <Seg label="Width" value={layout.width} options={[{ value: "container", label: "Page width" }, { value: "full", label: "Edge to edge" }]} onChange={(width) => set({ width })} />
      </Row>
      <Row label="Background">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Background">
          {CAMPAIGN_BGS.map((b) => (
            <button
              key={b}
              type="button"
              title={{ none: "None (page colour)", panel: "Panel", soft: "Soft", primary: "Main colour", accent: "Second colour" }[b]}
              aria-pressed={layout.bg === b}
              onClick={() => set({ bg: b })}
              className={cn("size-6 rounded-md border", layout.bg === b && "ring-2 ring-primary ring-offset-1", b === "none" && "bg-[repeating-linear-gradient(45deg,transparent_0_3px,rgba(0,0,0,.12)_3px_4px)]")}
              style={b === "none" ? undefined : { background: bgColor[b] }}
            />
          ))}
        </div>
      </Row>
      <Row label="Align text">
        <Seg label="Align" value={layout.align} options={[{ value: "left", label: "Left" }, { value: "center", label: "Centre" }]} onChange={(align) => set({ align })} />
      </Row>
      {grid && (
        <>
          <Row label="Columns, desktop">
            <Seg label="Desktop columns" value={layout.cols.d} options={nums(6)} onChange={(d) => set({ cols: { ...layout.cols, d } })} />
          </Row>
          <Row label="Tablet">
            <Seg label="Tablet columns" value={layout.cols.t} options={nums(4)} onChange={(t) => set({ cols: { ...layout.cols, t } })} />
          </Row>
          <Row label="Phone">
            <Seg label="Phone columns" value={layout.cols.m} options={nums(3)} onChange={(m) => set({ cols: { ...layout.cols, m } })} />
          </Row>
          <Row label="Gap">
            <Seg label="Gap" value={layout.gap} options={opts(CAMPAIGN_GAPS)} onChange={(gap) => set({ gap })} />
          </Row>
        </>
      )}
    </div>
  );
}

/** A picture for a banner: the size to design at, upload (into the campaign's folder) or choose from the library. */
export function PictureField({ label, size, value, onChange, folder, altDefault }: { label: string; size: CampaignPictureSize; value: SiteImage | null; onChange: (v: SiteImage | null) => void; folder: number | null; altDefault: string }) {
  const s = CAMPAIGN_PICTURE_SIZES[size];
  const input = useRef<HTMLInputElement>(null);
  const [picking, setPicking] = useState(false);
  const [pending, start] = useTransition();
  const upload = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    start(async () => {
      try {
        const up = await uploadSitePicture(file, altDefault, folder);
        onChange({ ...up.image, alt: up.image.alt || altDefault });
        toast.success(`${up.name}: ${savingLabel(up.saving)}`);
      } catch (e) {
        toast.error((e as Error).message);
      }
      if (input.current) input.current.value = "";
    });
  };
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-medium">{label}</span>
        <span className="text-[11px] text-muted-foreground tabular-nums">
          {s.w} × {s.h} px
        </span>
      </div>
      <div className="relative overflow-hidden rounded-md border bg-muted/40" style={{ aspectRatio: `${s.w} / ${s.h}`, maxHeight: "9rem" }}>
        {value ? (
          // eslint-disable-next-line @next/next/no-img-element -- portal preview of an uploaded file
          <img src={`/api/website-media/${value.fileId}`} alt={value.alt} className="size-full object-cover" />
        ) : (
          <div className="grid size-full place-items-center border-2 border-dashed border-muted-foreground/25 text-center text-[11px] text-muted-foreground">
            <span>
              {s.label}
              <br />
              <b className="tabular-nums">
                {s.w} × {s.h} px
              </b>
            </span>
          </div>
        )}
        {value && (
          <button type="button" aria-label="Remove picture" onClick={() => onChange(null)} className="absolute top-1 right-1 rounded-full bg-background/90 p-0.5">
            <X className="size-3.5" />
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button type="button" size="xs" variant="outline" pending={pending} onClick={() => input.current?.click()}>
          <ImagePlus /> {value ? "Replace" : "Upload"}
        </Button>
        <Button type="button" size="xs" variant="outline" disabled={pending} onClick={() => setPicking(true)}>
          <Images /> Library
        </Button>
      </div>
      {value && <Input aria-label={`${label}: description`} className="h-7 text-xs" placeholder="The words on the banner (alt text)" value={value.alt} onChange={(e) => onChange({ ...value, alt: e.target.value })} />}
      <input ref={input} type="file" accept={PICTURE_ACCEPT} hidden onChange={(e) => upload(e.target.files)} />
      <MediaPicker open={picking} onOpenChange={setPicking} folder={folder} alt={altDefault} onPick={(imgs) => imgs[0] && onChange({ ...imgs[0], alt: imgs[0].alt || altDefault })} />
    </div>
  );
}

function ButtonFields({ value, onChange, label = "Button" }: { value: { label: string; href: string }; onChange: (v: { label: string; href: string }) => void; label?: string }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Field id={`${label}-text`} label={`${label} text`}>
        <Input value={value.label} placeholder="Shop the deals" onChange={(e) => onChange({ ...value, label: e.target.value })} />
      </Field>
      <Field id={`${label}-link`} label="Link" hint="/products/laptops, #deals or https://">
        <Input value={value.href} placeholder="/products/laptops" onChange={(e) => onChange({ ...value, href: e.target.value })} />
      </Field>
    </div>
  );
}

const num = (v: string) => (v.trim() === "" ? null : Math.max(0, Number(v) || 0));

function RuleFields({ rule, onChange, lists }: { rule: SiteCollectionRule; onChange: (r: SiteCollectionRule) => void; lists: BuilderLists }) {
  const set = (p: Partial<SiteCollectionRule>) => onChange({ ...rule, ...p });
  return (
    <div className="grid gap-2">
      <div className="grid gap-2 sm:grid-cols-2">
        <Field id="r-cats" label="Categories">
          <MultiPick id="r-cats" value={rule.categories} options={lists.categories.map((c) => ({ value: c.slug, label: c.name }))} onChange={(categories) => set({ categories })} placeholder="Any category" />
        </Field>
        <Field id="r-brands" label="Brands">
          <MultiPick id="r-brands" value={rule.brands} options={lists.brands.map((b) => ({ value: b.slug, label: b.name }))} onChange={(brands) => set({ brands })} placeholder="Any brand" />
        </Field>
        <Field id="r-tags" label="Tags">
          <MultiPick id="r-tags" value={rule.tags} options={lists.tags.map((t) => ({ value: t, label: t }))} onChange={(tags) => set({ tags })} placeholder={lists.tags.length ? "Any tag" : "No tags yet"} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field id="r-min" label="Price from">
            <Input id="r-min" type="number" min={0} value={rule.priceMin ?? ""} onChange={(e) => set({ priceMin: num(e.target.value) })} />
          </Field>
          <Field id="r-max" label="Price up to">
            <Input id="r-max" type="number" min={0} value={rule.priceMax ?? ""} onChange={(e) => set({ priceMax: num(e.target.value) })} />
          </Field>
        </div>
        <Field id="r-sort" label="Order">
          <NativeSelect id="r-sort" value={rule.sort} onChange={(e) => set({ sort: e.target.value as SiteCollectionRule["sort"] })}>
            {COLLECTION_SORTS.map((s) => (
              <NativeSelectOption key={s} value={s}>
                {COLLECTION_SORT_LABELS[s]}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </Field>
        <Field id="r-limit" label="Most products" hint={`${MIN_COLLECTION_PRODUCTS}–${MAX_COLLECTION_PRODUCTS}`}>
          <Input id="r-limit" type="number" min={MIN_COLLECTION_PRODUCTS} max={MAX_COLLECTION_PRODUCTS} value={rule.limit} onChange={(e) => set({ limit: Math.min(MAX_COLLECTION_PRODUCTS, Math.max(MIN_COLLECTION_PRODUCTS, Number(e.target.value) || MIN_COLLECTION_PRODUCTS)) })} />
        </Field>
      </div>
      <label className="flex items-center gap-2 text-xs">
        <Checkbox checked={Boolean(rule.onSaleOnly)} onCheckedChange={(on) => set({ onSaleOnly: on === true })} /> Only products with a sale running (set the sale in Website › Products)
      </label>
      <label className="flex items-center gap-2 text-xs">
        <Checkbox checked={rule.inStockOnly} onCheckedChange={(on) => set({ inStockOnly: on === true })} /> Only products marked In stock
      </label>
    </div>
  );
}

function MoveButtons({ i, n, move }: { i: number; n: number; move: (from: number, to: number) => void }) {
  return (
    <span className="flex gap-0.5">
      <Button type="button" size="icon-xs" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, i - 1)}>
        <ArrowUp />
      </Button>
      <Button type="button" size="icon-xs" variant="ghost" aria-label="Move down" disabled={i === n - 1} onClick={() => move(i, i + 1)}>
        <ArrowDown />
      </Button>
    </span>
  );
}

const moveIn = <T,>(list: T[], from: number, to: number) => {
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
};

/** The fields of one section, by its type. */
export function SectionForm({ section: s, onChange, lists, title }: { section: CampaignSection; onChange: (s: CampaignSection) => void; lists: BuilderLists; title: string }) {
  // fields of this section type only (the switch below narrows `s`)
  const set = (p: Record<string, unknown>) => onChange({ ...s, ...p } as CampaignSection);
  const heading = (
    <>
      <Field id="s-heading" label="Heading" hint={s.type === "hero" ? "Optional line above the banner" : "Empty = no heading"}>
        <Input id="s-heading" value={s.heading} onChange={(e) => set({ heading: e.target.value })} />
      </Field>
      <Field id="s-sub" label="Line under the heading">
        <Input id="s-sub" value={s.subheading} onChange={(e) => set({ subheading: e.target.value })} />
      </Field>
    </>
  );
  switch (s.type) {
    case "hero":
      return (
        <div className="grid gap-3">
          <PictureField label="Banner, desktop and tablet" size="hero" value={s.image} folder={lists.folder} altDefault={s.title || title} onChange={(image) => set({ image })} />
          <PictureField label="Banner, phone" size="heroMobile" value={s.imageMobile} folder={lists.folder} altDefault={s.title || title} onChange={(imageMobile) => set({ imageMobile })} />
          <p className="text-[11px] text-muted-foreground">No picture yet: the headline below shows on the theme colours instead. With a picture, design the words into it and write them in its description.</p>
          <Field id="h-tag" label="Small label" hint="e.g. Christmas & New Year">
            <Input id="h-tag" value={s.tag} onChange={(e) => set({ tag: e.target.value })} />
          </Field>
          <Field id="h-title" label="Headline">
            <Input id="h-title" value={s.title} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field id="h-text" label="Text">
            <Textarea id="h-text" rows={2} value={s.text} onChange={(e) => set({ text: e.target.value })} />
          </Field>
          <ButtonFields value={s.button} onChange={(button) => set({ button })} />
          <label className="flex items-center justify-between gap-2 text-sm">
            Countdown to the end (or the start)
            <Switch checked={s.countdown} onCheckedChange={(countdown) => set({ countdown })} />
          </label>
          <label className="flex items-center justify-between gap-2 text-sm">
            Falling snow (or sparkles, by theme)
            <Switch checked={s.snow} onCheckedChange={(snow) => set({ snow })} />
          </label>
          {heading}
        </div>
      );
    case "products":
      return (
        <div className="grid gap-3">
          {heading}
          <Seg label="Products from" value={s.source} options={[{ value: "rule", label: "Picks and filters" }, { value: "collection", label: "A collection" }]} onChange={(source) => set({ source })} />
          {s.source === "collection" ? (
            <Field id="p-coll" label="Collection" hint="Its products as they are now (Website › Collections)">
              <NativeSelect id="p-coll" value={s.collection} onChange={(e) => set({ collection: e.target.value })}>
                <NativeSelectOption value="">Choose…</NativeSelectOption>
                {lists.collections.map((c) => (
                  <NativeSelectOption key={c.slug} value={c.slug}>
                    {c.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </Field>
          ) : (
            <>
              <Field id="p-picks" label="Pick by hand" hint="Part numbers, one per line; they come first, in this order">
                <LinesInput id="p-picks" rows={3} value={s.pickMpns} onChange={(pickMpns) => set({ pickMpns })} />
              </Field>
              <RuleFields rule={s.rule} lists={lists} onChange={(rule) => set({ rule })} />
            </>
          )}
          <Field id="p-show" label="Show as">
            <Seg label="Show as" value={s.display} options={[{ value: "grid", label: "Grid" }, { value: "carousel", label: "Sideways row" }]} onChange={(display) => set({ display })} />
          </Field>
          <Field id="p-badge" label="Badge on each card" hint="A word while the offer runs, e.g. Gift idea. Never a price or a %: prices come from the product.">
            <Input id="p-badge" maxLength={24} value={s.badge} onChange={(e) => set({ badge: e.target.value })} />
          </Field>
          <ButtonFields label="View more" value={s.more} onChange={(more) => set({ more })} />
        </div>
      );
    case "banners": {
      const size = bannerSize(s.layout.cols.d);
      const items = s.items;
      return (
        <div className="grid gap-3">
          {heading}
          <p className="text-[11px] text-muted-foreground">Picture size follows the desktop columns (Layout below): {s.layout.cols.d} in a row = {CAMPAIGN_PICTURE_SIZES[size].w} × {CAMPAIGN_PICTURE_SIZES[size].h} px.</p>
          {items.map((b, i) => (
            <div key={i} className="grid gap-2 rounded-md border p-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Banner {i + 1}</span>
                <span className="flex items-center gap-1">
                  <MoveButtons i={i} n={items.length} move={(f, t) => set({ items: moveIn(items, f, t) })} />
                  <Button type="button" size="icon-xs" variant="ghost" aria-label="Remove banner" onClick={() => set({ items: items.filter((_, j) => j !== i) })}>
                    <Trash2 />
                  </Button>
                </span>
              </div>
              <PictureField label="Desktop" size={size} value={b.image} folder={lists.folder} altDefault={title} onChange={(image) => set({ items: items.map((x, j) => (j === i ? { ...x, image } : x)) })} />
              <PictureField label="Phone (optional)" size="bannerMobile" value={b.imageMobile} folder={lists.folder} altDefault={title} onChange={(imageMobile) => set({ items: items.map((x, j) => (j === i ? { ...x, imageMobile } : x)) })} />
              <Field id={`b-link-${i}`} label="Link">
                <Input value={b.href} placeholder="/products/laptops" onChange={(e) => set({ items: items.map((x, j) => (j === i ? { ...x, href: e.target.value } : x)) })} />
              </Field>
            </div>
          ))}
          {items.length < 4 && (
            <Button type="button" size="sm" variant="outline" className="w-fit" onClick={() => set({ items: [...items, { image: null, imageMobile: null, href: "" }] })}>
              <Plus /> Add banner
            </Button>
          )}
        </div>
      );
    }
    case "chips":
      return (
        <div className="grid gap-3">
          {heading}
          <Rows
            items={s.items}
            onChange={(items) => set({ items })}
            blank={{ label: "", href: "" }}
            addLabel="Add link"
            render={(x, put) => (
              <div className="grid grid-cols-2 gap-1.5">
                <Input aria-label="Text" placeholder="Business laptops" value={x.label} onChange={(e) => put({ ...x, label: e.target.value })} />
                <Input aria-label="Link" placeholder="/products/laptops" value={x.href} onChange={(e) => put({ ...x, href: e.target.value })} />
              </div>
            )}
          />
        </div>
      );
    case "tiles":
      return (
        <div className="grid gap-3">
          {heading}
          <Seg label="Tiles of" value={s.kind} options={[{ value: "categories", label: "Categories" }, { value: "brands", label: "Brands" }]} onChange={(kind) => set({ kind, slugs: [] })} />
          <Field id="t-pick" label={s.kind === "categories" ? "Categories, in order" : "Brands, in order"}>
            <MultiPick id="t-pick" value={s.slugs} options={(s.kind === "categories" ? lists.categories : lists.brands).map((c) => ({ value: c.slug, label: c.name }))} onChange={(slugs) => set({ slugs })} placeholder="Choose…" />
          </Field>
        </div>
      );
    case "text":
      return (
        <div className="grid gap-3">
          {heading}
          <Field id="x-md" label="Text" hint="Markdown: **bold**, [link](/products), lists">
            <Textarea id="x-md" rows={8} value={s.md} onChange={(e) => set({ md: e.target.value })} />
          </Field>
          <PictureField label="Picture beside it (optional)" size="text" value={s.image} folder={lists.folder} altDefault={s.heading || title} onChange={(image) => set({ image })} />
          <Field id="x-side" label="Picture on the">
            <Seg label="Picture side" value={s.imageSide} options={[{ value: "left", label: "Left" }, { value: "right", label: "Right" }]} onChange={(imageSide) => set({ imageSide })} />
          </Field>
          <ButtonFields value={s.button} onChange={(button) => set({ button })} />
        </div>
      );
    case "trust":
      return (
        <div className="grid gap-3">
          {heading}
          <Rows
            items={s.items}
            onChange={(items) => set({ items })}
            blank={{ icon: "badge-check", title: "", text: "" }}
            addLabel="Add point"
            render={(x, put) => (
              <div className="grid gap-1.5">
                <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-1.5">
                  <NativeSelect aria-label="Icon" value={x.icon} onChange={(e) => put({ ...x, icon: e.target.value as typeof x.icon })}>
                    {SITE_ICONS.map((ic) => (
                      <NativeSelectOption key={ic} value={ic}>
                        {ic}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                  <Input aria-label="Title" placeholder="UAE warranty" value={x.title} onChange={(e) => put({ ...x, title: e.target.value })} />
                </div>
                <Input aria-label="Text" placeholder="One short line" value={x.text} onChange={(e) => put({ ...x, text: e.target.value })} />
              </div>
            )}
          />
        </div>
      );
    case "faq":
      return (
        <div className="grid gap-3">
          {heading}
          <FaqRows value={s.items} onChange={(items) => set({ items })} />
        </div>
      );
    case "countdown":
      return (
        <div className="grid gap-3">
          <Field id="c-label" label="Words above the clock" hint="It counts to the real end (or to the start while upcoming); it hides once the offer ends">
            <Input id="c-label" value={s.label} onChange={(e) => set({ label: e.target.value })} />
          </Field>
          {heading}
        </div>
      );
    case "cta":
      return (
        <div className="grid gap-3">
          {heading}
          <Field id="cta-text" label="Text">
            <Textarea id="cta-text" rows={2} value={s.text} onChange={(e) => set({ text: e.target.value })} />
          </Field>
          <ButtonFields value={s.button} onChange={(button) => set({ button })} />
        </div>
      );
  }
}
