import { DatabaseZap } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { requireApp } from "@/lib/auth/session";
import { listProjects, seoDbReachable } from "@/lib/website/seo-projects";
import { ProjectSwitcher, ProjectSwitcherBar } from "./_ui/project-switcher";

/** The SEO app: one project per website. Its data lives in the website's database; when that is down, say so here. */
export default async function SeoLayout({ children }: LayoutProps<"/seo">) {
  const { user } = await requireApp("seo");
  const admin = user.role === "admin";
  const projects = await listProjects().then(
    (list) => list.map((p) => ({ domain: p.domain, name: p.name })),
    () => null,
  );
  if (!projects) {
    const db = await seoDbReachable();
    return (
      <AppShell app="seo">
        <section className="mx-auto mt-8 grid max-w-xl gap-2 rounded-lg border bg-card p-4 text-sm">
          <h1 className="flex items-center gap-2 font-semibold">
            <DatabaseZap className="size-4 text-amber-600" aria-hidden /> The website database is not reachable
          </h1>
          <p className="text-muted-foreground">The SEO app keeps its data there. Other apps are not affected.</p>
          <p className="rounded-md bg-muted px-2 py-1 font-mono text-xs">{db.ok ? "Connected, but a query failed. Check the app log and run the migrations." : db.detail}</p>
        </section>
      </AppShell>
    );
  }
  return (
    <AppShell app="seo" perms={{ admin, seoSite: projects.length === 1 ? projects[0].domain : undefined }} sidebarTop={<ProjectSwitcher projects={projects} admin={admin} />}>
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
        <ProjectSwitcherBar projects={projects} admin={admin} />
        {children}
      </div>
    </AppShell>
  );
}
