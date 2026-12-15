"use client";

import { Camera, CircleCheck, LoaderCircle, PackageOpen, Star, X } from "lucide-react";
import { useRef, useState } from "react";
import type { SiteReviewForm } from "@/lib/contract";
import { preparePhoto } from "@/lib/review-photo";
import { cn } from "@/lib/utils";
import { Field, input } from "./fields";

const MAX_PHOTOS = 5;
const WORDS = ["", "Poor", "Not great", "OK", "Good", "Excellent"];

type Product = SiteReviewForm["products"][number];

/** 1-5 stars as a radio group: arrow keys move, the number is read out. */
function StarPicker({ value, onChange, label }: { value: number; onChange: (n: number) => void; label: string }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div role="radiogroup" aria-label={label} className="flex" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={`${n} star${n === 1 ? "" : "s"}: ${WORDS[n]}`}
            tabIndex={value === n || (!value && n === 1) ? 0 : -1}
            onMouseEnter={() => setHover(n)}
            onClick={() => onChange(n)}
            onKeyDown={(e) => {
              const step = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
              if (!step) return;
              e.preventDefault();
              onChange(Math.min(5, Math.max(1, (value || (step > 0 ? 0 : 2)) + step)));
            }}
            className="rounded p-0.5 outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
          >
            <Star className={cn("size-7 sm:size-8", n <= shown ? "text-amber-400" : "text-line")} fill="currentColor" strokeWidth={0} />
          </button>
        ))}
      </div>
      {shown > 0 && <span className="text-sm font-semibold text-ink">{WORDS[shown]}</span>}
    </div>
  );
}

async function post(token: string, body: unknown): Promise<string | null> {
  const res = await fetch(`/api/review/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!res) return "We could not reach the shop. Please try again.";
  if (res.ok) return null;
  return ((await res.json().catch(() => ({}))) as { error?: string }).error ?? "Something went wrong. Please try again.";
}

function ProductReview({ token, p, author }: { token: string; p: Product; author: string }) {
  const r = p.review;
  const [rating, setRating] = useState(r?.rating ?? 0);
  const [title, setTitle] = useState(r?.title ?? "");
  const [body, setBody] = useState(r?.body ?? "");
  const [photos, setPhotos] = useState<{ id: number; src: string }[]>(r?.photos ?? []);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<"pending" | "approved" | "rejected" | null>(r?.status ?? null);
  const [editing, setEditing] = useState(!r);
  const file = useRef<HTMLInputElement>(null);
  const [noPic, setNoPic] = useState(false);

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setError("");
    const room = MAX_PHOTOS - photos.length - uploading;
    const list = [...files].slice(0, Math.max(0, room));
    if (files.length > list.length) setError(`Up to ${MAX_PHOTOS} photos per review.`);
    setUploading((n) => n + list.length);
    for (const f of list) {
      try {
        const ready = await preparePhoto(f);
        const res = await fetch(`/api/review/${token}/photo`, { method: "POST", body: ready.blob, headers: { "Content-Type": "application/octet-stream", "x-photo-width": String(ready.width), "x-photo-height": String(ready.height) } });
        const data = (await res.json().catch(() => ({}))) as { id?: number; src?: string; error?: string };
        if (!res.ok || !data.id || !data.src) throw new Error(data.error ?? "The photo could not be added.");
        setPhotos((ps) => [...ps, { id: data.id!, src: data.src! }].slice(0, MAX_PHOTOS));
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setUploading((n) => n - 1);
      }
    }
    if (file.current) file.current.value = "";
  };

  const save = async () => {
    if (!rating) return setError("Choose 1 to 5 stars.");
    if (body.trim().length < 10) return setError("Write a few words about the product (10 characters or more).");
    setSaving(true);
    setError("");
    const err = await post(token, { kind: "review", productId: p.productId, rating, title, body, photoIds: photos.map((x) => x.id) });
    setSaving(false);
    if (err) return setError(err);
    setStatus("pending");
    setEditing(false);
  };

  return (
    <li className="grid gap-4 rounded-card border border-line/70 bg-panel p-4 sm:p-5">
      <div className="flex items-center gap-3">
        <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg border border-line bg-white sm:size-20">
          {p.image && !noPic ? (
            // eslint-disable-next-line @next/next/no-img-element -- a small product picture
            <img src={p.image.src} alt="" onError={() => setNoPic(true)} className="size-full object-contain p-1.5" />
          ) : (
            <PackageOpen className="size-7 text-ink/25" />
          )}
        </span>
        <div className="grid min-w-0 gap-0.5">
          <h2 className="text-sm font-semibold text-ink sm:text-base">{p.name}</h2>
          {p.href && (
            <a href={p.href} target="_blank" rel="noreferrer" className="text-xs font-semibold text-brand-700 hover:text-brand-950">
              View the product page
            </a>
          )}
        </div>
      </div>

      {!editing ? (
        <div className="grid gap-2 rounded-lg bg-surface-soft p-3 text-sm">
          <p className="flex items-center gap-2 font-semibold text-ink">
            <CircleCheck className="size-4 text-emerald-700" />
            {status === "approved" ? "Your review is on the product page. Thank you!" : status === "rejected" ? "Your review could not be shown. You can change it and send it again." : "Thank you! Your review shows on the product page once our team has checked it."}
          </p>
          <button type="button" onClick={() => setEditing(true)} className="w-fit text-xs font-semibold text-brand-700 hover:text-brand-950">
            Change my review
          </button>
        </div>
      ) : (
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <span className="text-sm font-semibold text-ink">Your rating</span>
            <StarPicker value={rating} onChange={setRating} label={`Your rating for ${p.name}`} />
          </div>
          <Field label="Title (optional)">
            <input className={input} value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="Fast, quiet and well built" />
          </Field>
          <Field label="Your review" hint="What you use it for, what you like, what could be better. No phone numbers or emails, please.">
            <textarea className={cn(input, "h-32 py-2.5")} value={body} maxLength={3000} onChange={(e) => setBody(e.target.value)} />
          </Field>
          <div className="grid gap-2">
            <span className="text-sm font-semibold text-ink">Photos (optional, up to {MAX_PHOTOS})</span>
            <ul className="flex flex-wrap gap-2">
              {photos.map((ph, i) => (
                <li key={ph.id} className="relative size-20 overflow-hidden rounded-lg border border-line bg-surface-soft">
                  {/* eslint-disable-next-line @next/next/no-img-element -- the buyer's own photo, before approval */}
                  <img src={ph.src} alt={`Your photo ${i + 1}`} className="size-full object-cover" />
                  <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => setPhotos((ps) => ps.filter((x) => x.id !== ph.id))} className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80">
                    <X className="size-3.5" />
                  </button>
                </li>
              ))}
              {Array.from({ length: uploading }, (_, i) => (
                <li key={`u${i}`} className="grid size-20 place-items-center rounded-lg border border-dashed border-line">
                  <LoaderCircle className="size-5 animate-spin text-muted-ink" />
                </li>
              ))}
              {photos.length + uploading < MAX_PHOTOS && (
                <li>
                  <button type="button" onClick={() => file.current?.click()} className="grid size-20 place-items-center gap-1 rounded-lg border border-dashed border-line text-[0.6875rem] font-semibold text-brand-700 hover:border-brand-700">
                    <Camera className="size-5" />
                    Add photo
                  </button>
                </li>
              )}
            </ul>
            <input ref={file} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple hidden onChange={(e) => void addPhotos(e.target.files)} />
            <p className="text-xs text-muted-ink">Your own photos of the product, please: no screenshots, and no people who have not agreed to be shown.</p>
          </div>
          {error && (
            <p role="alert" className="text-sm font-semibold text-red-700">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void save()} disabled={saving || uploading > 0} className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-brand-900 px-5 text-sm font-semibold text-on-brand transition-colors hover:bg-brand-800 disabled:opacity-60">
              {saving && <LoaderCircle className="size-4 animate-spin" />} Post review
            </button>
            <span className="text-xs text-muted-ink">Shown as &ldquo;{author}&rdquo;, verified buyer</span>
          </div>
        </div>
      )}
    </li>
  );
}

function ServiceRating({ token, initial }: { token: string; initial: SiteReviewForm["service"] }) {
  const [rating, setRating] = useState(initial?.rating ?? 0);
  const [comment, setComment] = useState(initial?.comment ?? "");
  const [state, setState] = useState<"idle" | "saving" | "done">(initial ? "done" : "idle");
  const [error, setError] = useState("");
  const save = async () => {
    if (!rating) return setError("Choose 1 to 5 stars.");
    setState("saving");
    setError("");
    const err = await post(token, { kind: "service", rating, comment });
    if (err) return (setError(err), setState("idle"));
    setState("done");
  };
  return (
    <div className="grid gap-4 rounded-card border border-line/70 bg-panel p-4 sm:p-5">
      <div className="grid gap-1">
        <h2 className="text-base font-semibold text-ink">Delivery and service</h2>
        <p className="text-xs text-muted-ink">For our team only: this is not published.</p>
      </div>
      {state === "done" ? (
        <div className="grid gap-2 rounded-lg bg-surface-soft p-3 text-sm">
          <p className="flex items-center gap-2 font-semibold text-ink">
            <CircleCheck className="size-4 text-emerald-700" /> Thank you, the team has your rating.
          </p>
          <button type="button" onClick={() => setState("idle")} className="w-fit text-xs font-semibold text-brand-700 hover:text-brand-950">
            Change it
          </button>
        </div>
      ) : (
        <>
          <StarPicker value={rating} onChange={setRating} label="Your rating for delivery and service" />
          <Field label="Anything we should know? (optional)">
            <textarea className={cn(input, "h-24 py-2.5")} value={comment} maxLength={2000} onChange={(e) => setComment(e.target.value)} />
          </Field>
          {error && (
            <p role="alert" className="text-sm font-semibold text-red-700">
              {error}
            </p>
          )}
          <button type="button" onClick={() => void save()} disabled={state === "saving"} className="inline-flex h-11 w-fit items-center justify-center gap-2 rounded-lg border border-brand-900 px-5 text-sm font-semibold text-brand-900 transition-colors hover:bg-brand-900 hover:text-on-brand disabled:opacity-60">
            {state === "saving" && <LoaderCircle className="size-4 animate-spin" />} Send to the team
          </button>
        </>
      )}
    </div>
  );
}

export function ReviewForm({ token, form }: { token: string; form: SiteReviewForm }) {
  return (
    <>
      <ul className="grid gap-3 sm:gap-4">
        {form.products.map((p) => (
          <ProductReview key={p.productId} token={token} p={p} author={form.author} />
        ))}
      </ul>
      <ServiceRating token={token} initial={form.service} />
    </>
  );
}
