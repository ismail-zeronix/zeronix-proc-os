"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { saveBingAction } from "../project-actions";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dubai" });

/** The Bing Webmaster Tools key (write-only) and what was read with it. */
export function BingForm({ connected, projects }: { connected: boolean; projects: { domain: string; at: string | null; error: string }[] }) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [pending, start] = useTransition();
  const save = (value: string) =>
    start(async () => {
      const res = await saveBingAction(value);
      if (res.error !== undefined) return void toast.error(res.error);
      setKey("");
      toast.success(!value ? "Disconnected" : res.value.sites.length ? `Connected: ${res.value.sites.join(", ")}` : "Connected, but no website is verified in this Bing account yet");
      router.refresh();
    });
  return (
    <div className="grid gap-4 text-sm">
      <ol className="grid list-decimal gap-1 pl-5 text-muted-foreground">
        <li>Sign in at bing.com/webmasters and add each website. “Import from Google Search Console” does it without a new check.</li>
        <li>Settings › API access › API key › Generate. Copy the key and paste it here.</li>
      </ol>
      <form
        className="grid gap-1.5"
        onSubmit={(e) => {
          e.preventDefault();
          save(key);
        }}
      >
        <Label htmlFor="bing-key">API key</Label>
        <div className="flex flex-wrap gap-2">
          <Input id="bing-key" type="password" className="max-w-md" value={key} onChange={(e) => setKey(e.target.value)} placeholder={connected ? "Saved. Paste a new key only to replace it." : ""} autoComplete="off" />
          <Button type="submit" pending={pending} disabled={!key.trim()}>
            Save
          </Button>
          {connected && (
            <Button type="button" variant="outline" disabled={pending} onClick={() => save("")}>
              Disconnect
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">Free. The key is stored encrypted and never shown again. Links are read once a week, or with “From Bing” in Backlinks.</p>
      </form>
      {connected && (
        <div className="grid gap-1.5">
          <Label>Projects</Label>
          <ul className="divide-y rounded-md border">
            {projects.map((p) => (
              <li key={p.domain} className="flex flex-wrap items-center justify-between gap-x-3 px-3 py-1.5">
                <Link href={`/seo/${p.domain}/backlinks`} className="font-medium hover:underline">
                  {p.domain}
                </Link>
                <span className={p.error ? "text-xs text-amber-700 dark:text-amber-400" : "text-xs text-muted-foreground"}>{p.error || (p.at ? `Links read ${day(p.at)}` : "Links not read yet")}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
