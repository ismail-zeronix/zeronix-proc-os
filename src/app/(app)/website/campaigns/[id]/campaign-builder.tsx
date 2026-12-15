"use client";

import { closestCenter, DndContext, type DragEndEvent, KeyboardSensor, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  Archive,
  CircleAlert,
  CircleCheck,
  CircleX,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FileText,
  GripVertical,
  HelpCircle,
  House,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
  type LucideIcon,
  Megaphone,
  MoreHorizontal,
  PanelTop,
  Plus,
  Settings2,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Upload,
  Undo2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { CAMPAIGN_SECTION_LABELS, campaignState, dubaiInputToIso, isoToDubaiInput, newSection, newSectionId, themeColors, type CampaignContent, type CampaignSection } from "@/lib/website/campaign-core";
import { CAMPAIGN_SECTION_TYPES, CAMPAIGN_THEME_KEYS, CAMPAIGN_THEMES, type CampaignSectionType } from "@/lib/website/contract";
import type { SiteCheck } from "@/lib/website/types";
import { cn } from "@/lib/utils";
import { Field } from "../../catalog-ui";
import { campaignPreviewLinkAction, duplicateCampaignAction, saveCampaignDraftAction, setCampaignHomeAction, setCampaignStatusAction } from "../../campaign-actions";
import { SitePreview } from "../../site-preview";
import { CampaignStateBadge } from "../state-badge";
import { type BuilderLists, LayoutFields, PictureField, SectionForm } from "./section-forms";

const ICON: Record<CampaignSectionType, LucideIcon> = {
  hero: PanelTop,
  products: ShoppingBag,
  banners: ImageIcon,
  chips: Link2,
  tiles: LayoutGrid,
  text: FileText,
  trust: ShieldCheck,
  faq: HelpCircle,
  countdown: Clock,
  cta: Megaphone,
};

const LEVEL = {
  ok: <CircleCheck className="size-4 shrink-0 text-emerald-600" aria-label="OK" />,
  warn: <CircleAlert className="size-4 shrink-0 text-amber-600" aria-label="Check" />,
  fail: <CircleX className="size-4 shrink-0 text-destructive" aria-label="Missing" />,
};

const AUTOSAVE_MS = 800;

/** What the list shows for a section: its heading, else what it is. */
const sectionTitle = (s: CampaignSection) => s.heading.trim() || (s.type === "hero" ? s.title.trim() : "") || CAMPAIGN_SECTION_LABELS[s.type].label;

function SectionRow({ s, active, onSelect, onToggle, onDuplicate, onDelete, onMove, index, count }: { s: CampaignSection; active: boolean; onSelect: () => void; onToggle: () => void; onDuplicate: () => void; onDelete: () => void; onMove: (to: number) => void; index: number; count: number }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: s.id });
  const Icon = ICON[s.type];
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn("group flex items-center gap-1 rounded-md border bg-card pr-1 text-sm", active ? "border-primary ring-1 ring-primary" : "hover:border-foreground/25", isDragging && "z-10 shadow-lg", s.hidden && "opacity-55")}>
      <button type="button" className="cursor-grab touch-none px-1 py-2 text-muted-foreground active:cursor-grabbing" aria-label={`Drag ${sectionTitle(s)}`} {...attributes} {...listeners}>
        <GripVertical className="size-4" />
      </button>
      <button type="button" onClick={onSelect} className="flex min-w-0 flex-1 items-center gap-2 py-1.5 text-left">
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="grid min-w-0">
          <span className="truncate text-[13px] font-medium">{sectionTitle(s)}</span>
          <span className="truncate text-[11px] text-muted-foreground">{CAMPAIGN_SECTION_LABELS[s.type].label}</span>
        </span>
      </button>
      <Button type="button" size="icon-xs" variant="ghost" aria-label={s.hidden ? "Show" : "Hide"} title={s.hidden ? "Hidden: show it" : "Hide it (kept here)"} onClick={onToggle}>
        {s.hidden ? <EyeOff /> : <Eye />}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button type="button" size="icon-xs" variant="ghost" aria-label="More" />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem disabled={index === 0} onClick={() => onMove(index - 1)}>
            Move up
          </DropdownMenuItem>
          <DropdownMenuItem disabled={index === count - 1} onClick={() => onMove(index + 1)}>
            Move down
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onDuplicate}>
            <Copy /> Duplicate
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={onDelete}>
            <Trash2 /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

type Saved = { state: "saved" | "saving" | "dirty" | "error"; at?: string; error?: string };

/**
 * Website › Campaigns › one campaign: the section list (drag to reorder), the real page in a preview at phone to
 * desktop widths, and the selected section's fields. Every change saves the draft by itself; the live page changes only
 * when an admin publishes.
 */
export function CampaignBuilder({
  id,
  initial,
  status,
  publishedOnce,
  promoteHome,
  isAdmin,
  lists,
  initialChecks,
  liveSame,
}: {
  id: number;
  initial: { name: string; slug: string; content: CampaignContent };
  status: "draft" | "published" | "archived";
  publishedOnce: boolean;
  promoteHome: boolean;
  isAdmin: boolean;
  lists: BuilderLists;
  initialChecks: SiteCheck[];
  /** The live page shows the saved draft as it is. */
  liveSame: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(initial.name);
  const [slug, setSlug] = useState(initial.slug);
  const [c, setC] = useState<CampaignContent>(initial.content);
  const [sel, setSel] = useState<string>(initial.content.sections[0]?.id ?? "page");
  const [saved, setSaved] = useState<Saved>({ state: "saved" });
  const [checks, setChecks] = useState(initialChecks);
  const [version, setVersion] = useState(0);
  const [changedSincePublish, setChangedSincePublish] = useState(!liveSame);
  const [adding, setAdding] = useState(false);
  const [pending, start] = useTransition();
  const frame = useRef<HTMLIFrameElement | null>(null);
  // what the server has: a save runs only when the page differs from it (also right in dev, where effects run twice)
  const savedKey = useRef<string | null>(null);

  const sections = c.sections;
  const current = sections.find((s) => s.id === sel) ?? null;
  const colors = themeColors(c.theme);
  const state = campaignState(status, c.startsAt, c.endsAt);

  const patch = (p: Partial<CampaignContent>) => setC((cur) => ({ ...cur, ...p }));
  const setSections = (fn: (all: CampaignSection[]) => CampaignSection[]) => setC((cur) => ({ ...cur, sections: fn(cur.sections) }));
  const putSection = (s: CampaignSection) => setSections((all) => all.map((x) => (x.id === s.id ? s : x)));

  // auto-save: a moment after the last change, the draft (never the live page)
  const key = JSON.stringify({ name, slug, c });
  useEffect(() => {
    if (savedKey.current === null) savedKey.current = key;
    if (key === savedKey.current) return void setSaved((s) => (s.state === "dirty" ? { ...s, state: "saved" } : s));
    setSaved({ state: "dirty" });
    const t = setTimeout(async () => {
      setSaved({ state: "saving" });
      const res = await saveCampaignDraftAction(id, { name, slug, content: c });
      if (res.error !== undefined) return setSaved({ state: "error", error: res.error });
      savedKey.current = key;
      setSaved({ state: "saved", at: res.value.savedAt });
      setChecks(res.value.checks);
      setChangedSincePublish(true);
      if (res.value.slug !== slug) setSlug(res.value.slug);
      setVersion((v) => v + 1);
    }, AUTOSAVE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // leaving before the last change is saved asks first
  const unsaved = saved.state === "dirty" || saved.state === "saving" || saved.state === "error";
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  // the preview and the list stay on the same section: tell the frame which one, and listen for clicks in it
  const tellFrame = useCallback((id: string) => frame.current?.contentWindow?.postMessage({ type: "cp-select", id }, "*"), []);
  useEffect(() => {
    if (sel !== "page") tellFrame(sel);
  }, [sel, tellFrame]);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const d = e.data as { type?: string; id?: string };
      if (d?.type === "cp-pick" && typeof d.id === "string") setSel(d.id);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    setSections((all) => arrayMove(all, all.findIndex((s) => s.id === e.active.id), all.findIndex((s) => s.id === e.over!.id)));
  };

  const add = (type: CampaignSectionType) => {
    const s = newSection(type);
    setSections((all) => {
      const at = all.findIndex((x) => x.id === sel);
      return at < 0 ? [...all, s] : [...all.slice(0, at + 1), s, ...all.slice(at + 1)];
    });
    setSel(s.id);
    setAdding(false);
  };

  const getLink = useCallback(() => campaignPreviewLinkAction(id), [id]);

  const run = (fn: () => Promise<{ error?: string }>, ok: string, after?: () => void) =>
    start(async () => {
      if (unsaved) return void toast.error("Wait a moment: the last change is still saving.");
      const res = await fn();
      if (res.error !== undefined) return void toast.error(res.error);
      toast.success(ok);
      after?.();
      router.refresh();
    });

  const blocking = checks.filter((x) => x.level === "fail");

  return (
    <div className="grid gap-3">
      {/* top bar: name, where it stands, saving, publish */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2">
        <Input aria-label="Campaign name" value={name} onChange={(e) => setName(e.target.value)} className="h-8 w-56 font-semibold" />
        <CampaignStateBadge state={state} />
        <span className={cn("text-xs", saved.state === "error" ? "text-destructive" : "text-muted-foreground")} role="status">
          {saved.state === "saving" ? "Saving…" : saved.state === "dirty" ? "Changes…" : saved.state === "error" ? `Not saved: ${saved.error}` : saved.at ? `Draft saved ${new Date(saved.at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : "Draft saved"}
        </span>
        {status === "published" && changedSincePublish && <span className="text-xs text-amber-600">The live page does not show these changes yet</span>}
        <span className="flex-1" />
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(async () => duplicateCampaignAction(id).then((r) => (r.error === undefined && router.push(`/website/campaigns/${r.value}`), r)), "Copied")}>
          <Copy /> Duplicate
        </Button>
        {isAdmin && status === "published" && (
          <>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setCampaignStatusAction([id], "draft"), "Taken off the site")}>
              <Undo2 /> Unpublish
            </Button>
            <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setCampaignStatusAction([id], "archived"), "Archived")}>
              <Archive /> Archive
            </Button>
          </>
        )}
        {isAdmin ? (
          <Button size="sm" pending={pending} disabled={blocking.length > 0} title={blocking.length ? blocking.map((b) => b.label).join(", ") : undefined} onClick={() => run(() => setCampaignStatusAction([id], "published"), status === "published" ? "Changes are live" : "Published", () => setChangedSincePublish(false))}>
            <Upload /> {status === "published" ? "Publish changes" : "Publish"}
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">An admin publishes it</span>
        )}
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)] xl:grid-cols-[15.5rem_minmax(0,1fr)_23rem]">
        {/* sections */}
        <div className="grid min-w-0 content-start gap-2 lg:col-start-1 lg:row-start-1">
          <button type="button" onClick={() => setSel("page")} className={cn("flex items-center gap-2 rounded-md border bg-card px-2.5 py-2 text-left text-sm", sel === "page" ? "border-primary ring-1 ring-primary" : "hover:border-foreground/25")}>
            <Settings2 className="size-4 text-muted-foreground" />
            <span className="grid">
              <span className="text-[13px] font-medium">Page settings</span>
              <span className="text-[11px] text-muted-foreground">Heading, theme, dates, search, home page</span>
            </span>
          </button>
          <DndContext id="campaign-sections" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={sections.map((s) => s.id)} strategy={verticalListSortingStrategy}>
              <ol className="grid gap-1.5">
                {sections.map((s, i) => (
                  <SectionRow
                    key={s.id}
                    s={s}
                    index={i}
                    count={sections.length}
                    active={sel === s.id}
                    onSelect={() => setSel(s.id)}
                    onToggle={() => putSection({ ...s, hidden: !s.hidden })}
                    onDuplicate={() => {
                      const copy = { ...structuredClone(s), id: newSectionId() };
                      setSections((all) => [...all.slice(0, i + 1), copy, ...all.slice(i + 1)]);
                      setSel(copy.id);
                    }}
                    onDelete={() => {
                      setSections((all) => all.filter((x) => x.id !== s.id));
                      setSel(sections[i + 1]?.id ?? sections[i - 1]?.id ?? "page");
                    }}
                    onMove={(to) => setSections((all) => arrayMove(all, i, to))}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
          <Button type="button" variant="outline" size="sm" onClick={() => setAdding(true)}>
            <Plus /> Add section
          </Button>
          <p className="text-[11px] text-muted-foreground">Drag to reorder, or use the keyboard: focus the handle, Space, arrows, Space. Click a section in the preview to open it.</p>
        </div>

        {/* the selected section or the page */}
        <div className="min-w-0 lg:col-start-1 lg:row-start-2 xl:col-start-3 xl:row-start-1">
          <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-3 rounded-lg border bg-card p-3 xl:sticky xl:top-3 xl:max-h-[calc(100dvh-5rem)] xl:overflow-y-auto">
            {current ? (
              <>
                <div className="flex items-start gap-2">
                  {(() => {
                    const Icon = ICON[current.type];
                    return <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />;
                  })()}
                  <div className="grid min-w-0">
                    <h2 className="text-sm font-semibold">{CAMPAIGN_SECTION_LABELS[current.type].label}</h2>
                    <span className="text-xs text-muted-foreground">{CAMPAIGN_SECTION_LABELS[current.type].hint}</span>
                  </div>
                </div>
                <SectionForm key={current.id} section={current} lists={lists} title={c.title || name} onChange={putSection} />
                <details className="group rounded-md border" open>
                  <summary className="cursor-pointer px-2.5 py-1.5 text-xs font-semibold select-none">Layout: space, width, columns</summary>
                  <div className="border-t p-2.5">
                    <LayoutFields type={current.type} layout={current.layout} colors={colors} onChange={(layout) => putSection({ ...current, layout } as CampaignSection)} />
                  </div>
                </details>
              </>
            ) : (
              <PageSettings c={c} patch={patch} name={name} slug={slug} setSlug={setSlug} publishedOnce={publishedOnce} lists={lists} isAdmin={isAdmin} promoteHome={promoteHome} id={id} checks={checks} />
            )}
          </div>
        </div>

        {/* the real page */}
        <div className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 xl:row-span-1">
          <div className="grid gap-2 lg:sticky lg:top-3">
            <SitePreview
              getLink={getLink}
              version={version}
              className="h-[70vh] lg:h-[calc(100dvh-6.5rem)]"
              onFrameLoad={(f) => {
                frame.current = f;
                if (sel !== "page") setTimeout(() => tellFrame(sel), 50);
              }}
            />
            <ChecksStrip checks={checks} />
          </div>
        </div>
      </div>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Add a section</DialogTitle>
            <DialogDescription>It goes under the selected section. Drag it anywhere afterwards.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {CAMPAIGN_SECTION_TYPES.map((t) => {
              const Icon = ICON[t];
              return (
                <button key={t} type="button" onClick={() => add(t)} className="grid gap-1 rounded-lg border p-3 text-left hover:border-primary hover:bg-primary/5">
                  <Icon className="size-5 text-primary" />
                  <span className="text-sm font-medium">{CAMPAIGN_SECTION_LABELS[t].label}</span>
                  <span className="text-[11px] text-muted-foreground">{CAMPAIGN_SECTION_LABELS[t].hint}</span>
                </button>
              );
            })}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** The checks as one line under the preview, with the problems spelled out. */
function ChecksStrip({ checks }: { checks: SiteCheck[] }) {
  const bad = checks.filter((x) => x.level !== "ok");
  if (!bad.length)
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {LEVEL.ok} Every check passes
      </p>
    );
  return (
    <ul className="grid gap-1 rounded-lg border bg-card p-2 text-xs">
      {bad.map((x) => (
        <li key={x.key} className="flex items-start gap-1.5">
          {LEVEL[x.level]}
          <span>
            <b className="font-medium">{x.label}</b>
            {x.detail && <span className="text-muted-foreground">: {x.detail}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

function PageSettings({
  c,
  patch,
  name,
  slug,
  setSlug,
  publishedOnce,
  lists,
  isAdmin,
  promoteHome,
  id,
  checks,
}: {
  c: CampaignContent;
  patch: (p: Partial<CampaignContent>) => void;
  name: string;
  slug: string;
  setSlug: (v: string) => void;
  publishedOnce: boolean;
  lists: BuilderLists;
  isAdmin: boolean;
  promoteHome: boolean;
  id: number;
  checks: SiteCheck[];
}) {
  const router = useRouter();
  const [home, setHome] = useState(promoteHome);
  const [pending, start] = useTransition();
  const theme = c.theme;
  return (
    <div className="grid gap-3">
      <h2 className="text-sm font-semibold">Page settings</h2>
      <Field id="pg-title" label="Page heading (H1)" hint="With the year in it is fine; not in the web address">
        <Input id="pg-title" value={c.title} onChange={(e) => patch({ title: e.target.value })} />
      </Field>
      <Field id="pg-sum" label="Short answer" hint="30–60 words: what is on offer, for whom, until when. Shown under the heading, quoted by Google and AI assistants.">
        <Textarea id="pg-sum" rows={4} value={c.summary} onChange={(e) => patch({ summary: e.target.value })} />
      </Field>
      <Field id="pg-slug" label="Web address" hint={publishedOnce ? "Fixed after the first publish, so shared links keep working" : "Kept for good and reused next season: no year in it"}>
        <Input id="pg-slug" value={slug} disabled={publishedOnce} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "-"))} />
      </Field>
      <p className="-mt-2 text-[11px] text-muted-foreground">/offers/{slug || name}</p>

      <section className="grid gap-2">
        <h3 className="text-xs font-semibold">Theme</h3>
        <div className="grid grid-cols-2 gap-1.5">
          {CAMPAIGN_THEME_KEYS.map((k) => {
            const t = CAMPAIGN_THEMES[k];
            return (
              <button key={k} type="button" onClick={() => patch({ theme: { preset: k, primary: null, accent: null } })} className={cn("grid gap-1 rounded-md border p-1.5 text-left text-[11px]", theme.preset === k ? "ring-2 ring-primary" : "hover:border-foreground/30")}>
                <span className="flex h-5 overflow-hidden rounded">
                  <span className="flex-1" style={{ background: `linear-gradient(135deg, ${t.colors.heroFrom}, ${t.colors.heroTo})` }} />
                  <span className="w-2.5" style={{ background: t.colors.primary }} />
                  <span className="w-2.5" style={{ background: t.colors.accent }} />
                  <span className="w-2.5" style={{ background: t.colors.highlight }} />
                </span>
                {t.label}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-2">
          {(["primary", "accent"] as const).map((k) => (
            <label key={k} className="grid gap-1 text-xs">
              {k === "primary" ? "Main colour" : "Second colour"}
              <span className="flex items-center gap-1.5">
                <input type="color" value={theme[k] ?? CAMPAIGN_THEMES[theme.preset].colors[k]} onChange={(e) => patch({ theme: { ...theme, [k]: e.target.value } })} className="h-7 w-10 cursor-pointer rounded border" />
                {theme[k] && (
                  <button type="button" className="text-[11px] text-muted-foreground underline" onClick={() => patch({ theme: { ...theme, [k]: null } })}>
                    Theme&apos;s own
                  </button>
                )}
              </span>
            </label>
          ))}
        </div>
      </section>

      <section className="grid gap-2">
        <h3 className="text-xs font-semibold">Dates (Dubai time)</h3>
        <div className="grid grid-cols-2 gap-2">
          <Field id="pg-start" label="Starts" hint="Empty = when published">
            <Input id="pg-start" type="datetime-local" value={isoToDubaiInput(c.startsAt)} onChange={(e) => patch({ startsAt: dubaiInputToIso(e.target.value) })} />
          </Field>
          <Field id="pg-end" label="Ends" hint="The countdown counts to this">
            <Input id="pg-end" type="datetime-local" value={isoToDubaiInput(c.endsAt)} onChange={(e) => patch({ endsAt: dubaiInputToIso(e.target.value) })} />
          </Field>
        </div>
        <p className="text-[11px] text-muted-foreground">Before the start the page shows &ldquo;Starts …&rdquo; and is already in search, so Google finds it before the season. After the end it says the offer ended, at normal prices, and the same address comes back next year. Sale prices are set on each product (Website › Products › sale first and last day).</p>
      </section>

      <section className="grid gap-2">
        <h3 className="text-xs font-semibold">Search and sharing</h3>
        <Field id="pg-seo-t" label="Search title" hint="Empty = the heading. 60 characters or fewer.">
          <Input id="pg-seo-t" value={c.seo.title} onChange={(e) => patch({ seo: { ...c.seo, title: e.target.value } })} />
        </Field>
        <Field id="pg-seo-d" label="Search description" hint="Empty = the short answer. 110–160 characters.">
          <Textarea id="pg-seo-d" rows={2} value={c.seo.description} onChange={(e) => patch({ seo: { ...c.seo, description: e.target.value } })} />
        </Field>
        <PictureField label="Share picture" size="share" value={c.seo.image} folder={lists.folder} altDefault={c.title || name} onChange={(image) => patch({ seo: { ...c.seo, image } })} />
      </section>

      <section className="grid gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold">
          <House className="size-3.5" /> Home page
        </h3>
        <Field id="pg-strip" label="Strip text" hint="One line at the top of the home page while the offer is live">
          <Input id="pg-strip" value={c.stripText} onChange={(e) => patch({ stripText: e.target.value })} />
        </Field>
        <label className={cn("flex items-center justify-between gap-2 text-sm", !isAdmin && "opacity-60")}>
          Show on the home page while live
          <Switch
            checked={home}
            disabled={!isAdmin || pending}
            onCheckedChange={(on) =>
              start(async () => {
                const res = await setCampaignHomeAction(id, on);
                if (res.error !== undefined) return void toast.error(res.error);
                setHome(on);
                toast.success(on ? "On the home page while it is live" : "Off the home page");
                router.refresh();
              })
            }
          />
        </label>
        {!isAdmin && <p className="text-[11px] text-muted-foreground">An admin turns this on.</p>}
      </section>

      <section className="grid gap-1.5">
        <h3 className="text-xs font-semibold">Checks</h3>
        <ul className="grid gap-1.5 text-xs">
          {checks.map((x) => (
            <li key={x.key} className="flex items-start gap-1.5">
              {LEVEL[x.level]}
              <span>
                <b className="font-medium">{x.label}</b>
                {x.detail && <span className="text-muted-foreground">: {x.detail}</span>}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
