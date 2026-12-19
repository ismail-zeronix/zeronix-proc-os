import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PageToolbar } from "@/components/page-toolbar";
import { monthOf, type MarketCode } from "@/lib/website/dataforseo-core";
import { getGoogle, listProperties } from "@/lib/website/gsc";
import type { SeoProject } from "@/lib/website/seo-projects";
import { isMarket } from "@/lib/website/seo-projects-core";
import { dubaiDay } from "@/lib/website/traffic";
import { openProject } from "../../access";
import { ProjectTitle } from "../../_ui/parts";
import { ArchiveButton, ProjectDetailsForm, PropertyForm } from "../../_ui/project-forms";

export const metadata = { title: "Project settings" };

function Card({ title, hint, children }: { title: string; hint: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="grid min-w-0 gap-3 rounded-xl border bg-card p-4">
      <div className="grid gap-0.5 border-b pb-3">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      {children}
    </section>
  );
}

/** What belongs to this one website. The Google and DataForSEO logins are shared: SEO › Settings. */
export default async function ProjectSettingsPage({ params }: PageProps<"/seo/[site]/settings">) {
  const { project: p, admin } = await openProject(params);
  if (!admin) notFound();
  const spent = p.spendMonth === monthOf(dubaiDay()) ? p.spendUsd : 0;
  const at = p.gscImportedAt?.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });
  return (
    <div className="grid min-w-0 max-w-3xl grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar title={<ProjectTitle site={p.domain} page="Project settings" />} meta={`$${spent.toFixed(2)} of DataForSEO this month`} />
      <Card title="Google Search Console" hint={!p.gscProperty ? "Searches, clicks and what Google has indexed. Free." : at ? `Last import ${at}. New numbers come in every morning.` : "The first import, up to 16 months, is on its way."}>
        {p.gscError && <p className="rounded-md bg-red-50 px-2 py-1 text-xs text-red-800 dark:bg-red-950/40 dark:text-red-300">{p.gscError}</p>}
        <Suspense fallback={<p className="text-sm text-muted-foreground">Asking Google for its properties…</p>}>
          <Property project={p} />
        </Suspense>
      </Card>
      <Card title="Website" hint="What counts as us, who we compare with, and what runs by itself">
        <ProjectDetailsForm
          site={p.domain}
          store={p.store}
          initial={{
            name: p.name,
            brandWords: p.brandWords.join(", "),
            market: (isMarket(p.market) ? p.market : "AE") as MarketCode,
            terms: p.terms.join("\n"),
            competitors: p.competitors.join("\n"),
            autoChecks: p.autoChecks,
          }}
        />
      </Card>
      {!p.store && !p.archivedAt && (
        <Card title="Archive" hint="Stops this website's imports and checks, and keeps its data">
          <div>
            <ArchiveButton site={p.domain} />
          </div>
        </Card>
      )}
    </div>
  );
}

async function Property({ project: p }: { project: SeoProject }) {
  const google = await getGoogle();
  if (!google)
    return (
      <p className="text-sm">
        Connect the Google login first, in{" "}
        <Link href="/seo/settings/google" className="font-medium underline underline-offset-2">
          SEO › Settings › Google
        </Link>
        .
      </p>
    );
  const found = await listProperties().catch((e: Error) => e.message);
  return (
    <div className="grid gap-3">
      {typeof found === "string" && <p className="rounded-md bg-amber-50 px-2 py-1 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">{found}</p>}
      {/* a changed choice starts the form afresh */}
      <PropertyForm key={p.gscProperty} site={p.domain} current={p.gscProperty} properties={typeof found === "string" ? null : found} />
      <p className="text-xs text-muted-foreground">
        Missing here? In that property&apos;s Search Console › Settings › Users and permissions, add <code className="rounded bg-muted px-1 break-all">{google.clientEmail}</code> (Restricted is enough), then reload this page.
      </p>
    </div>
  );
}
