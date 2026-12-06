"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { SiteTrending } from "@/lib/website/contract";
import { saveBlogSettingsAction } from "./actions";

/** Trending searches on the blog: the list as the site shows it now, pins on top, searches to hide. */
export function BlogForm({ pins: pins0, hidden: hidden0, live, site, canEdit }: { pins: string; hidden: string; live: SiteTrending[]; site: string; canEdit: boolean }) {
  const router = useRouter();
  const [pins, setPins] = useState(pins0);
  const [hidden, setHidden] = useState(hidden0);
  const [saving, start] = useTransition();

  return (
    <div className="grid gap-3 text-sm">
      <div className="grid gap-1.5">
        <p className="font-medium">Shown now</p>
        {live.length ? (
          <ul className="flex flex-wrap gap-1.5">
            {live.map((t) => (
              <li key={t.label}>
                <a href={`${site}${t.href}`} target="_blank" rel="noreferrer" className="rounded-full border px-2.5 py-0.5 text-xs hover:bg-muted" title={t.href}>
                  {t.label}
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">No search has reached a blog post 3 times in the last 28 days yet, and nothing is pinned.</p>
        )}
        <p className="text-xs text-muted-foreground">
          Google searches of the last 28 days (Search Console) that landed on a post or a blog page, at most 2 per page and 8 in all. Our own name and part numbers are left out.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="blog-pins">Pinned (shown first)</Label>
          <Textarea id="blog-pins" rows={5} value={pins} disabled={!canEdit} onChange={(e) => setPins(e.target.value)} className="font-mono text-xs" placeholder={"thinkpad vs elitebook | /blog/lenovo-thinkpad-vs-hp-elitebook"} />
          <p className="text-xs text-muted-foreground">One per line: the words, a bar, then the page on the site.</p>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="blog-hidden">Never show</Label>
          <Textarea id="blog-hidden" rows={5} value={hidden} disabled={!canEdit} onChange={(e) => setHidden(e.target.value)} className="font-mono text-xs" />
          <p className="text-xs text-muted-foreground">One search per line, exactly as listed above.</p>
        </div>
      </div>
      {canEdit && (
        <Button
          size="sm"
          className="w-fit"
          pending={saving}
          onClick={() =>
            start(async () => {
              const res = await saveBlogSettingsAction({ pins, hidden });
              if (res.error !== undefined) return void toast.error(res.error);
              toast.success(`Saved: ${res.value.pins} pinned, ${res.value.hidden} hidden${res.value.siteRefreshed ? "" : " (the site refreshes within 10 minutes)"}`);
              router.refresh();
            })
          }
        >
          Save
        </Button>
      )}
    </div>
  );
}
