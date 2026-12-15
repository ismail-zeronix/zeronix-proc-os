"use client";

import { LayoutTemplate, Square } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { CAMPAIGN_THEME_KEYS, CAMPAIGN_THEMES, type CampaignThemeKey } from "@/lib/website/contract";
import { cn } from "@/lib/utils";
import { Field, Panel } from "../../catalog-ui";
import { createCampaignAction } from "../../campaign-actions";

const slugOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 90);

/** Name, address and theme; then the builder opens. "Full page" starts with every section, ready to edit. */
export function NewCampaignForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [preset, setPreset] = useState<CampaignThemeKey>("christmas");
  const [start, setStart] = useState<"full" | "blank">("full");
  const [pending, go] = useTransition();
  const create = () =>
    go(async () => {
      const res = await createCampaignAction({ name, slug: slugOf(slug || name), start, preset });
      if (res.error !== undefined) return void toast.error(res.error);
      router.replace(`/website/campaigns/${res.value}`);
    });
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        create();
      }}
    >
      <Panel title="Campaign">
        <Field id="name" label="Name" hint="For you: e.g. Christmas & New Year">
          <Input id="name" value={name} autoFocus onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field id="slug" label="Web address" hint={`/offers/${slug || slugOf(name) || "made-from-the-name"}: no year in it, so the page is reused next season`}>
          <Input id="slug" value={slug} placeholder={slugOf(name)} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 90))} />
        </Field>
      </Panel>
      <Panel title="Theme" hint="Colours inside the page; the site header and footer keep the brand">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {CAMPAIGN_THEME_KEYS.map((k) => {
            const t = CAMPAIGN_THEMES[k];
            return (
              <button key={k} type="button" onClick={() => setPreset(k)} className={cn("grid gap-1.5 rounded-lg border p-2 text-left text-xs", preset === k ? "ring-2 ring-primary" : "hover:border-foreground/30")}>
                <span className="flex h-8 overflow-hidden rounded-md">
                  <span className="flex-1" style={{ background: `linear-gradient(135deg, ${t.colors.heroFrom}, ${t.colors.heroTo})` }} />
                  <span className="w-3" style={{ background: t.colors.primary }} />
                  <span className="w-3" style={{ background: t.colors.accent }} />
                  <span className="w-3" style={{ background: t.colors.highlight }} />
                </span>
                <span className="font-medium">{t.label}</span>
              </button>
            );
          })}
        </div>
      </Panel>
      <Panel title="Start with">
        <div className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ["full", LayoutTemplate, "Full page", "Every section, with words ready to edit"],
              ["blank", Square, "Blank page", "Add sections yourself"],
            ] as const
          ).map(([k, Icon, label, hint]) => (
            <button key={k} type="button" onClick={() => setStart(k)} className={cn("flex items-start gap-2 rounded-lg border p-3 text-left", start === k ? "ring-2 ring-primary" : "hover:border-foreground/30")}>
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
              <span className="grid">
                <span className="text-sm font-medium">{label}</span>
                <span className="text-xs text-muted-foreground">{hint}</span>
              </span>
            </button>
          ))}
        </div>
      </Panel>
      <Button type="submit" className="w-fit" pending={pending} disabled={name.trim().length < 3}>
        Create and open the builder
      </Button>
    </form>
  );
}
