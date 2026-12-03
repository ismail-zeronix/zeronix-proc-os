"use client";

import { Check, CircleAlert, ImageOff, Images, LoaderCircle, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteMediaAction, pickMediaAction, updateMediaAction } from "@/app/(app)/admin/media/actions";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ago } from "@/lib/format";
import { bytesLabel, savingLabel } from "@/lib/image-compress";
import type { MediaRow } from "@/lib/website/media-library";
import { PICTURE_ACCEPT, uploadSitePicture } from "@/lib/website/picture-upload";
import type { SiteImage } from "@/lib/website/types";

/**
 * The site's picture library (Admin › Media library) and the "Choose from library" picker of the Website app. Uploads
 * are made smaller in the browser first: same width and height, re-encoded as WebP.
 */

const src = (id: number) => `/api/website-media/${id}`;
const KIND: Record<string, string> = { post: "Post", product: "Product", category: "Category", industry: "Industry", brand: "Brand", author: "Author" };

function Thumb({ id, alt, className = "" }: { id: number; alt: string; className?: string }) {
  const [missing, setMissing] = useState(false);
  // the site's own "no picture" look: the ZeronixTech mark, faded
  if (missing)
    return (
      <span className={`@container grid place-items-center bg-muted text-muted-foreground ${className}`} title="The file is missing on the server">
        <span className="grid justify-items-center gap-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- a small static mark */}
          <img src="/images/zeronixtech-mark.png" alt="" className="h-auto w-[28cqw] max-w-12 min-w-5 rounded-md opacity-40 grayscale-[30%]" />
          <span className="hidden text-[10px] @[6rem]:block">File missing</span>
        </span>
      </span>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element -- portal preview of an uploaded file
    <img
      // a picture that failed before the page woke up never fires onError: look once it is mounted
      ref={(el) => {
        if (el?.complete && el.naturalWidth === 0) setMissing(true);
      }}
      src={src(id)}
      alt={alt}
      loading="lazy"
      decoding="async"
      onError={() => setMissing(true)}
      className={`bg-muted object-contain ${className}`}
    />
  );
}

// ---------- upload ----------

type Job = { key: string; name: string; state: "waiting" | "working" | "done" | "failed"; note: string };

/** Pick or drop pictures; each is made smaller in the browser, then uploaded. `onUploaded` gets the new pictures. */
export function UploadPictures({ onUploaded, multiple = true, alt = "" }: { onUploaded: (images: SiteImage[]) => void; multiple?: boolean; alt?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const patch = (key: string, p: Partial<Job>) => setJobs((all) => all.map((j) => (j.key === key ? { ...j, ...p } : j)));

  const run = async (list: FileList | File[] | null) => {
    const files = [...(list ?? [])].filter((f) => f.type.startsWith("image/")).slice(0, multiple ? 20 : 1);
    if (!files.length || busy) return;
    const queued = files.map((f, i) => ({ file: f, key: `${Date.now()}-${i}` }));
    setJobs(queued.map(({ file, key }) => ({ key, name: file.name, state: "waiting", note: bytesLabel(file.size) })));
    setBusy(true);
    const added: SiteImage[] = [];
    for (const { file, key } of queued) {
      patch(key, { state: "working", note: "Making it smaller…" });
      try {
        const up = await uploadSitePicture(file, alt);
        added.push(up.image);
        patch(key, { state: "done", note: savingLabel(up.saving) });
      } catch (e) {
        patch(key, { state: "failed", note: (e as Error).message });
      }
    }
    setBusy(false);
    if (input.current) input.current.value = "";
    if (added.length) onUploaded(added);
  };

  return (
    <div className="grid gap-3">
      <button
        type="button"
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void run(e.dataTransfer.files);
        }}
        className={`grid place-items-center gap-1 rounded-lg border-2 border-dashed px-4 py-8 text-center text-sm transition-colors ${over ? "border-primary bg-primary/5" : "border-muted-foreground/25 hover:bg-muted/50"}`}
      >
        <Upload className="size-5 text-muted-foreground" />
        <span className="font-medium">{multiple ? "Drop pictures here or click to choose" : "Drop a picture here or click to choose"}</span>
        <span className="text-xs text-muted-foreground">JPG, PNG, WebP or AVIF. Made smaller before upload: same size in pixels, saved as WebP.</span>
      </button>
      <input ref={input} type="file" accept={PICTURE_ACCEPT} multiple={multiple} hidden onChange={(e) => void run(e.target.files)} />
      {jobs.length > 0 && (
        <ul className="grid max-h-64 gap-1 overflow-y-auto text-sm">
          {jobs.map((j) => (
            <li key={j.key} className="flex items-center gap-2">
              {j.state === "done" ? (
                <Check className="size-4 shrink-0 text-emerald-600" />
              ) : j.state === "failed" ? (
                <CircleAlert className="size-4 shrink-0 text-destructive" />
              ) : (
                <LoaderCircle className={`size-4 shrink-0 text-muted-foreground ${j.state === "working" ? "animate-spin" : ""}`} />
              )}
              <span className="min-w-0 flex-1 truncate">{j.name}</span>
              <span className={`shrink-0 text-xs tabular-nums ${j.state === "failed" ? "text-destructive" : "text-muted-foreground"}`}>{j.note}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The library page's Upload button: a dialog that uploads, then shows the new pictures in the list. */
export function MediaUploadButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  return (
    <>
      <Button
        size="sm"
        onClick={() => {
          setRound((r) => r + 1);
          setOpen(true);
        }}
      >
        <Upload /> Upload
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Upload pictures</DialogTitle>
            <DialogDescription>Each picture is made smaller in your browser before it is sent. Its width and height stay the same.</DialogDescription>
          </DialogHeader>
          <UploadPictures key={round} onUploaded={(imgs) => (toast.success(imgs.length === 1 ? "Picture uploaded" : `${imgs.length} pictures uploaded`), router.refresh())} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ---------- browse ----------

/** Grid or list of pictures with selection, a details dialog, and delete for pictures no page uses. */
export function MediaBrowser({ rows, layout }: { rows: MediaRow[]; layout: "grid" | "list" }) {
  const router = useRouter();
  const [selected, setSelected] = useState<number[]>([]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [pending, start] = useTransition();
  const open = rows.find((r) => r.id === openId) ?? null;
  const toggle = (id: number) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const chosen = rows.filter((r) => selected.includes(r.id));
  const usedChosen = chosen.filter((r) => r.uses.length).length;

  const remove = (ids: number[]) =>
    start(async () => {
      const res = await deleteMediaAction(ids);
      if (res.error !== undefined) return void toast.error(res.error);
      toast.success(res.value === 1 ? "Picture deleted" : `${res.value} pictures deleted`);
      setSelected([]);
      setOpenId(null);
      router.refresh();
    });

  if (!rows.length) {
    return (
      <div className="grid place-items-center gap-2 rounded-lg border bg-card py-12 text-sm text-muted-foreground">
        <ImageOff className="size-6" />
        No pictures here.
      </div>
    );
  }

  return (
    <>
      {selected.length > 0 && (
        <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-lg border bg-card px-3 py-2 text-sm shadow-sm">
          <span className="font-medium">{selected.length} selected</span>
          {usedChosen > 0 && <span className="text-xs text-muted-foreground">{usedChosen} still used on the site</span>}
          <span className="flex-1" />
          <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
            Clear
          </Button>
          <Button size="sm" variant="destructive" pending={pending} disabled={usedChosen > 0} title={usedChosen ? "Only pictures no page uses can be deleted" : undefined} onClick={() => remove(selected)}>
            <Trash2 /> Delete
          </Button>
        </div>
      )}

      {layout === "grid" ? (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2">
          {rows.map((r) => (
            <li key={r.id} className={`group relative overflow-hidden rounded-lg border bg-card ${selected.includes(r.id) ? "ring-2 ring-primary" : ""}`}>
              <button type="button" className="block w-full text-left" onClick={() => setOpenId(r.id)}>
                <Thumb id={r.id} alt={r.alt} className="aspect-square w-full" />
                <div className="grid gap-0.5 px-2 py-1.5">
                  <span className="truncate text-xs font-medium" title={r.name}>
                    {r.name}
                  </span>
                  <span className="flex justify-between gap-1 text-[11px] text-muted-foreground tabular-nums">
                    <span>{bytesLabel(r.size)}</span>
                    <span>{r.uses.length ? `Used ${r.uses.length}×` : "Not used"}</span>
                  </span>
                </div>
              </button>
              <Checkbox
                aria-label={`Select ${r.name}`}
                checked={selected.includes(r.id)}
                onCheckedChange={() => toggle(r.id)}
                className={`absolute top-1.5 left-1.5 bg-background ${selected.length ? "" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}`}
              />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-3 py-1.5 text-sm hover:bg-muted/40">
              <Checkbox aria-label={`Select ${r.name}`} checked={selected.includes(r.id)} onCheckedChange={() => toggle(r.id)} />
              <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setOpenId(r.id)}>
                <Thumb id={r.id} alt={r.alt} className="size-10 shrink-0 rounded border" />
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-medium">{r.name}</span>
                  <span className={`truncate text-xs ${r.alt ? "text-muted-foreground" : "text-amber-600"}`}>{r.alt || "No description"}</span>
                </span>
                <span className="hidden w-40 truncate text-xs text-muted-foreground md:block">{r.uses.length ? r.uses.map((u) => u.label).join(", ") : "Not used"}</span>
                <span className="w-16 shrink-0 text-right text-xs text-muted-foreground tabular-nums">{bytesLabel(r.size)}</span>
                <span className="hidden w-20 shrink-0 text-right text-xs text-muted-foreground sm:block">{ago(r.createdAt)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!open} onOpenChange={(v) => !v && setOpenId(null)}>
        {open && <MediaDetails key={open.id} row={open} pending={pending} onDelete={() => remove([open.id])} onSaved={() => router.refresh()} />}
      </Dialog>
    </>
  );
}

function MediaDetails({ row, pending, onDelete, onSaved }: { row: MediaRow; pending: boolean; onDelete: () => void; onSaved: () => void }) {
  const [alt, setAlt] = useState(row.alt);
  const [source, setSource] = useState(row.source);
  const [saving, start] = useTransition();
  const [dims, setDims] = useState("");
  const dirty = alt.trim() !== row.alt || source.trim() !== row.source;
  const save = () =>
    start(async () => {
      const res = await updateMediaAction(row.id, alt, source);
      if (res.error !== undefined) return void toast.error(res.error);
      toast.success("Saved");
      onSaved();
    });
  return (
    <DialogContent className="sm:max-w-3xl">
      <DialogHeader>
        <DialogTitle className="truncate pr-6">{row.name}</DialogTitle>
        <DialogDescription>
          #{row.id} · {bytesLabel(row.size)} · {row.mime.replace("image/", "").toUpperCase()}
          {dims && ` · ${dims}`} · {row.uploader ? `${row.uploader}, ` : ""}
          {ago(row.createdAt)}
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 md:grid-cols-[1fr_16rem]">
        {/* eslint-disable-next-line @next/next/no-img-element -- portal preview of an uploaded file */}
        <img src={src(row.id)} alt={row.alt} onLoad={(e) => setDims(`${e.currentTarget.naturalWidth}×${e.currentTarget.naturalHeight}`)} className="max-h-[60vh] w-full rounded-md border bg-muted object-contain" />
        <div className="grid content-start gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="media-alt">Description (alt text)</Label>
            <Input id="media-alt" value={alt} onChange={(e) => setAlt(e.target.value)} placeholder="What the picture shows" />
            <span className="text-xs text-muted-foreground">Read by Google and screen readers. New uses of this picture start with it.</span>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="media-source">Source</Label>
            <Input id="media-source" value={source} onChange={(e) => setSource(e.target.value)} placeholder="Our photo, brand press kit…" />
          </div>
          <div className="grid gap-1">
            <span className="text-sm font-medium">Used in</span>
            {row.uses.length ? (
              <ul className="grid gap-0.5 text-sm">
                {row.uses.map((u) => (
                  <li key={`${u.kind}-${u.id}`} className="flex gap-1.5">
                    <span className="w-16 shrink-0 text-xs text-muted-foreground">{KIND[u.kind]}</span>
                    {u.href ? (
                      <Link href={u.href} className="truncate hover:underline">
                        {u.label}
                      </Link>
                    ) : (
                      <span className="truncate">{u.label}</span>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <span className="text-sm text-muted-foreground">No page uses it.</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <CopyButton text={`![${alt.trim() || row.name}](/media/${row.id})`} label="Copy for a post" />
          </div>
        </div>
      </div>
      <DialogFooter className="gap-2 sm:justify-between">
        <Button variant="ghost" className="text-destructive" pending={pending} disabled={row.uses.length > 0} title={row.uses.length ? "Remove it from the pages that use it first" : undefined} onClick={onDelete}>
          <Trash2 /> Delete
        </Button>
        <Button pending={saving} disabled={!dirty} onClick={save}>
          Save
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

// ---------- picker ----------

/** "Choose from library": search the site's pictures and pick one (or several). Opens fresh every time. */
export function MediaPicker({ open, onOpenChange, multiple = false, onPick }: { open: boolean; onOpenChange: (v: boolean) => void; multiple?: boolean; onPick: (images: SiteImage[]) => void }) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ rows: MediaRow[]; total: number } | null>(null);
  const [picked, setPicked] = useState<MediaRow[]>([]);
  const [loading, start] = useTransition();
  const [wasOpen, setWasOpen] = useState(false);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setQ("");
      setPage(1);
      setPicked([]);
      setData(null);
    }
  }
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(
      () =>
        start(async () => {
          const res = await pickMediaAction({ q: q.trim() || undefined, page });
          if (res.error !== undefined) return void toast.error(res.error);
          setData(res.value);
        }),
      q ? 300 : 0,
    );
    return () => clearTimeout(t);
  }, [open, q, page]);

  const pages = data ? Math.max(1, Math.ceil(data.total / 24)) : 1;
  const toggle = (r: MediaRow) => setPicked((p) => (p.some((x) => x.id === r.id) ? p.filter((x) => x.id !== r.id) : multiple ? [...p, r] : [r]));
  const finish = (rows: MediaRow[]) => {
    onPick(rows.map((r) => ({ fileId: r.id, alt: r.alt })));
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Choose from the library</DialogTitle>
          <DialogDescription>Pictures already uploaded for the site, newest first.</DialogDescription>
        </DialogHeader>
        <Input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="Search name, description or id"
          aria-label="Search pictures"
        />
        <div className="max-h-[55vh] min-h-48 overflow-y-auto">
          {!data ? (
            <div className="grid place-items-center py-12 text-muted-foreground">
              <LoaderCircle className="size-5 animate-spin" />
            </div>
          ) : data.rows.length ? (
            <ul className={`grid grid-cols-[repeat(auto-fill,minmax(7.5rem,1fr))] gap-2 ${loading ? "opacity-60" : ""}`}>
              {data.rows.map((r) => {
                const on = picked.some((x) => x.id === r.id);
                return (
                  <li key={r.id}>
                    <button
                      type="button"
                      onClick={() => toggle(r)}
                      onDoubleClick={() => !multiple && finish([r])}
                      className={`grid w-full gap-1 overflow-hidden rounded-lg border bg-card text-left ${on ? "ring-2 ring-primary" : "hover:border-foreground/30"}`}
                    >
                      <Thumb id={r.id} alt={r.alt} className="aspect-square w-full" />
                      <span className="truncate px-1.5 pb-1 text-[11px]" title={r.name}>
                        {r.name}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-12 text-center text-sm text-muted-foreground">No pictures match.</p>
          )}
        </div>
        <DialogFooter className="items-center gap-2 sm:justify-between">
          <span className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
            <Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            Page {page} of {pages}
            <Button size="sm" variant="outline" disabled={page >= pages || loading} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </span>
          <Button disabled={!picked.length} onClick={() => finish(picked)}>
            <Images /> {multiple && picked.length > 1 ? `Use ${picked.length} pictures` : "Use picture"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
