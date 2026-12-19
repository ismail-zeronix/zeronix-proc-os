import { Archive } from "lucide-react";
import type { Metadata } from "next";
import { openProject } from "../access";
import { RestoreButton } from "../_ui/project-forms";

/** The website is in the browser tab's name too, so two open projects are told apart. */
export async function generateMetadata({ params }: { params: Promise<{ site: string }> }): Promise<Metadata> {
  const { site } = await params;
  return { title: { template: `%s · ${site}`, default: site } };
}

/** One project. An archived one still opens, with a line that says nothing runs for it. */
export default async function SeoProjectLayout({ children, params }: LayoutProps<"/seo/[site]">) {
  const { project, admin } = await openProject(params);
  if (!project.archivedAt) return children;
  return (
    <>
      <p className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/50 px-3 py-2 text-sm">
        <Archive className="size-4 shrink-0 text-muted-foreground" aria-hidden /> {project.domain} is archived: its data stays, and no check or import runs.
        {admin && <RestoreButton site={project.domain} />}
      </p>
      {children}
    </>
  );
}
