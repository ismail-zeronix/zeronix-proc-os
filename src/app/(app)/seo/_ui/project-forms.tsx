"use client";

import { Archive, ArchiveRestore, Download } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { MARKETS, type MarketCode } from "@/lib/website/dataforseo-core";
import { propertyFits, suggestProperty } from "@/lib/website/seo-projects-core";
import { archiveProjectAction, createProjectAction, importGoogleAction, saveProjectAction, setPropertyAction, type ProjectForm } from "../project-actions";

const EMPTY: ProjectForm = { name: "", brandWords: "", market: "AE", terms: "", competitors: "" };

/** The fields a project has, in both forms. The domain is asked once, when it is added. */
function Fields({ value, onChange, store = false }: { value: ProjectForm; onChange: (v: ProjectForm) => void; /** The shop: its own word list is built in. */ store?: boolean }) {
  const set = (patch: Partial<ProjectForm>) => onChange({ ...value, ...patch });
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="p-name">Name</Label>
          <Input id="p-name" value={value.name} onChange={(e) => set({ name: e.target.value })} placeholder="Zeronix" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="p-market">Main country</Label>
          <NativeSelect id="p-market" className="w-full" value={value.market} onChange={(e) => set({ market: e.target.value as MarketCode })}>
            {MARKETS.map((m) => (
              <NativeSelectOption key={m.code} value={m.code}>
                {m.name}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="p-brand">Brand words</Label>
        <Input id="p-brand" value={value.brandWords} onChange={(e) => set({ brandWords: e.target.value })} placeholder="Zeronix, Zeronix Technologies" />
        <p className="text-xs text-muted-foreground">An AI answer with one of these words counts as naming this business. Separate them with commas.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid content-start gap-1.5">
          <Label htmlFor="p-competitors">Competitors</Label>
          <Textarea id="p-competitors" rows={5} value={value.competitors} onChange={(e) => set({ competitors: e.target.value })} placeholder={"competitor.ae\nother-shop.com"} className="font-mono text-xs" />
          <p className="text-xs text-muted-foreground">One website per line.</p>
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="p-terms">What it sells</Label>
          <Textarea id="p-terms" rows={5} value={value.terms} onChange={(e) => set({ terms: e.target.value })} placeholder={store ? "" : "cctv\naccess control\nstructured cabling"} className="text-xs" />
          <p className="text-xs text-muted-foreground">Competitors&apos; searches without one of these words are left out. {store ? "Empty: the built-in IT list (laptops, printers, networking and so on)." : "Empty: nothing is left out."}</p>
        </div>
      </div>
    </>
  );
}

export function NewProjectForm() {
  const router = useRouter();
  const [domain, setDomain] = useState("");
  const [value, setValue] = useState(EMPTY);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-4 rounded-xl border bg-card p-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await createProjectAction({ ...value, domain });
          if (res.error !== undefined) return void toast.error(res.error);
          toast.success(`${res.value.domain} added. Now choose its Search Console property.`);
          router.replace(`/seo/${res.value.domain}/settings`);
        });
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="p-domain">Website</Label>
        <Input id="p-domain" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="www.example.ae" autoComplete="off" autoFocus />
        <p className="text-xs text-muted-foreground">This cannot be changed later. A subdomain is its own project.</p>
      </div>
      <Fields value={value} onChange={setValue} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="sm" pending={pending} disabled={!domain.trim() || !value.name.trim()}>
          Add project
        </Button>
        <span className="text-xs text-muted-foreground">Nothing is paid for until you press a check or switch on the automatic ones.</span>
      </div>
    </form>
  );
}

export function ProjectDetailsForm({ site, store, initial }: { site: string; store: boolean; initial: ProjectForm & { autoChecks: boolean } }) {
  const router = useRouter();
  const [value, setValue] = useState<ProjectForm>(initial);
  const [auto, setAuto] = useState(initial.autoChecks);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-4 text-sm"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const res = await saveProjectAction(site, { name: value.name, brandWords: value.brandWords, market: value.market, terms: value.terms, competitors: value.competitors, autoChecks: auto });
          if (res.error !== undefined) return void toast.error(res.error);
          toast.success("Saved");
          router.refresh();
        });
      }}
    >
      <Fields value={value} onChange={setValue} store={store} />
      <div className="flex items-start gap-3 rounded-md border p-3">
        <Switch id="p-auto" checked={auto} onCheckedChange={setAuto} />
        <div className="grid gap-0.5">
          <Label htmlFor="p-auto">Automatic checks</Label>
          <p className="text-xs text-muted-foreground">
            Rankings and links every week; site check and AI questions every month. Paid from the shared DataForSEO budget: about USD 0.15 a week for the links and USD 0.30 for each 100 keywords. Google&apos;s own numbers are free and always come in daily.
          </p>
        </div>
      </div>
      <div>
        <Button type="submit" size="sm" pending={pending}>
          Save
        </Button>
      </div>
    </form>
  );
}

/** Which Search Console property this website reads, from the ones the shared login opens. */
export function PropertyForm({ site, current, properties: found }: { site: string; current: string; /** null: Google could not be asked. */ properties: string[] | null }) {
  const router = useRouter();
  const properties = found ?? [];
  const suggested = suggestProperty(properties, site);
  const [choice, setChoice] = useState(current || suggested);
  const [saving, startSave] = useTransition();
  const [importing, startImport] = useTransition();
  const fits = properties.filter((p) => propertyFits(p, site));
  const others = properties.length - fits.length;
  const options = current && !fits.includes(current) ? [current, ...fits] : fits;
  return (
    <div className="grid gap-3 text-sm">
      <div className="grid gap-1.5">
        <Label htmlFor="p-property">Property</Label>
        <NativeSelect id="p-property" className="w-full max-w-md" value={choice} onChange={(e) => setChoice(e.target.value)}>
          <NativeSelectOption value="">Not connected</NativeSelectOption>
          {options.map((p) => (
            <NativeSelectOption key={p} value={p}>
              {p}
              {p === suggested && p !== current ? " (suggested)" : ""}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <p className="text-xs text-muted-foreground" hidden={!found}>
          {fits.length ? `Only properties of ${site} are listed.` : `The Google login opens no property of ${site} yet.`}
          {others > 0 ? ` ${others} of other websites left out.` : ""}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          pending={saving}
          disabled={choice === current}
          onClick={() => {
            if (current && choice && !confirm(`Change to ${choice}? The Google numbers saved for ${site} are cleared and up to 16 months are read again.`)) return;
            startSave(async () => {
              const res = await setPropertyAction(site, choice);
              if (res.error !== undefined) return void toast.error(res.error);
              toast.success(choice ? "Saved. The first import, up to 16 months, starts within a few minutes." : "Disconnected. The saved numbers stay.");
              router.refresh();
            });
          }}
        >
          Save
        </Button>
        {current && (
          <Button
            size="sm"
            variant="outline"
            pending={importing}
            title="Reads the last 7 days again. It also runs every morning."
            onClick={() =>
              startImport(async () => {
                const res = await importGoogleAction(site);
                if (res.error !== undefined) toast.error(res.error);
                else toast.success(`${res.value.rows.toLocaleString("en-US")} rows read from Google`);
                router.refresh();
              })
            }
          >
            <Download /> Import now
          </Button>
        )}
      </div>
    </div>
  );
}

function useArchive(site: string) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (archived: boolean) =>
    start(async () => {
      const res = await archiveProjectAction(site, archived);
      if (res.error !== undefined) return void toast.error(res.error);
      toast.success(archived ? `${site} archived` : `${site} restored`);
      if (archived) router.replace("/seo?all=1");
      else router.refresh();
    });
  return { pending, run };
}

export function ArchiveButton({ site }: { site: string }) {
  const { pending, run } = useArchive(site);
  return (
    <Button size="sm" variant="outline" pending={pending} onClick={() => confirm(`Archive ${site}? Its imports and checks stop. Its data stays, and you can restore it.`) && run(true)}>
      <Archive /> Archive project
    </Button>
  );
}

export function RestoreButton({ site }: { site: string }) {
  const { pending, run } = useArchive(site);
  return (
    <Button size="sm" variant="outline" className="ml-auto" pending={pending} onClick={() => run(false)}>
      <ArchiveRestore /> Restore
    </Button>
  );
}
