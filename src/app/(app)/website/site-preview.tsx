"use client";

import { ExternalLink, Laptop, Monitor, RefreshCw, RotateCcw, Smartphone, Tablet } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Result } from "@/lib/prospecting/result";
import { cn } from "@/lib/utils";

/** Screen sizes to check a page at: real widths, so the site's own phone and desktop layouts apply. */
const DEVICES = [
  { key: "mobile", label: "Mobile", icon: Smartphone, w: 390, h: 844 },
  { key: "tablet", label: "Tablet", icon: Tablet, w: 768, h: 1024 },
  { key: "laptop", label: "Laptop", icon: Laptop, w: 1280, h: 800 },
  { key: "desktop", label: "Desktop", icon: Monitor, w: 1440, h: 900 },
] as const;
type DeviceKey = (typeof DEVICES)[number]["key"];

/** A link is good for 30 minutes; ask for a new one a little before. */
const LINK_MS = 25 * 60_000;

/**
 * The live preview of a page as it is saved (a draft too) on the real site, in a frame at a real screen width scaled
 * down to fit. `version` changes after every save, which reloads the frame. `anchor` scrolls the frame to a part of
 * the page (#s-xyz). The link is signed and works for 30 minutes, so it can also be opened on a phone.
 */
export function SitePreview({
  getLink,
  version,
  anchor,
  className,
  onFrameLoad,
}: {
  getLink: () => Promise<Result<string>>;
  version: number;
  anchor?: string;
  className?: string;
  /** The frame finished loading: the campaign builder scrolls it to the selected section (postMessage). */
  onFrameLoad?: (frame: HTMLIFrameElement) => void;
}) {
  const [device, setDevice] = useState<DeviceKey>("laptop");
  const [turned, setTurned] = useState(false);
  const [link, setLink] = useState<{ url: string; at: number } | null>(null);
  const [error, setError] = useState("");
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [loading, setLoading] = useState(true);
  const frameBox = useRef<HTMLDivElement>(null);

  const refreshLink = useCallback(async () => {
    const res = await getLink();
    if (res.error !== undefined) return setError(res.error);
    setError("");
    setLink({ url: res.value, at: Date.now() });
  }, [getLink]);

  // a new link at first and when the old one is about to run out; every save reloads the frame
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async: the link is set once the server answers
    if (!link || Date.now() - link.at > LINK_MS) void refreshLink();
    setLoading(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  useLayoutEffect(() => {
    const el = frameBox.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const d = DEVICES.find((x) => x.key === device)!;
  const portrait = d.key === "mobile" || d.key === "tablet";
  const width = turned && portrait ? d.h : d.w;
  const scale = box.w ? Math.min(1, box.w / width) : 1;
  const height = box.h ? Math.round(box.h / scale) : d.h;
  const src = link ? `${link.url}&v=${version}${anchor ? `#${anchor}` : ""}` : "";

  return (
    <div className={cn("grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-2", className)}>
      <div className="flex flex-wrap items-center gap-1">
        <div className="inline-flex rounded-lg border bg-muted/50 p-0.5" role="group" aria-label="Screen size">
          {DEVICES.map((x) => (
            <button
              key={x.key}
              type="button"
              title={`${x.label} (${x.w} px)`}
              aria-pressed={device === x.key}
              onClick={() => setDevice(x.key)}
              className={cn("inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium [&_svg]:size-4", device === x.key ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
            >
              <x.icon />
              <span className="hidden xl:inline">{x.label}</span>
            </button>
          ))}
        </div>
        {portrait && (
          <Button type="button" size="icon-sm" variant="ghost" title="Turn sideways" onClick={() => setTurned((t) => !t)}>
            <RotateCcw />
          </Button>
        )}
        <span className="text-xs text-muted-foreground tabular-nums">
          {width} px{scale < 1 ? ` · ${Math.round(scale * 100)}%` : ""}
        </span>
        <span className="ml-auto" />
        <Button type="button" size="icon-sm" variant="ghost" title="Reload" onClick={() => void refreshLink()}>
          <RefreshCw />
        </Button>
        <Button type="button" size="sm" variant="outline" disabled={!link} nativeButton={false} render={<a href={link?.url} target="_blank" rel="noreferrer" />}>
          <ExternalLink /> Open
        </Button>
      </div>
      <div ref={frameBox} className="relative min-h-0 overflow-hidden rounded-lg border bg-muted/30">
        {error ? (
          <p className="p-4 text-sm text-muted-foreground">{error}</p>
        ) : src ? (
          <iframe
            key={`${src}|${width}`}
            title="Preview"
            src={src}
            onLoad={(e) => {
              setLoading(false);
              onFrameLoad?.(e.currentTarget);
            }}
            // a real screen width, scaled down to the pane and centred in it
            style={{ width, height, transform: `scale(${scale})`, transformOrigin: "0 0", left: Math.max(0, (box.w - width * scale) / 2) }}
            className="absolute top-0 block border-0 bg-white"
          />
        ) : null}
        {loading && !error && <div className="pointer-events-none absolute inset-x-0 top-0 h-0.5 animate-pulse bg-primary/60" />}
      </div>
    </div>
  );
}
