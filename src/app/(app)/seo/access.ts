import "server-only";
import { notFound } from "next/navigation";
import { assertApp, requireApp } from "@/lib/auth/session";
import { Problem } from "@/lib/prospecting/result";
import { projectByDomain, type SeoProject } from "@/lib/website/seo-projects";

/**
 * Who may do what in the SEO app: anyone with the app reads and works the lists; only admins press the paid buttons and
 * change connections, budgets and projects. The project always comes from the address (pages) or the caller (actions).
 */

/** For a page: the project in the address, or a 404. */
export async function openProject(params: Promise<{ site: string }>): Promise<{ project: SeoProject; admin: boolean }> {
  const { user } = await requireApp("seo");
  const project = await projectByDomain(decodeURIComponent((await params).site));
  if (!project) notFound();
  return { project, admin: user.role === "admin" };
}

/** For an action anyone with the app may do. */
export async function memberProject(site: string): Promise<SeoProject> {
  await assertApp("seo");
  const project = await projectByDomain(String(site));
  if (!project) throw new Problem("This project no longer exists.");
  return project;
}

export async function assertSeoAdmin(what = "change this") {
  const me = await assertApp("seo");
  if (me.role !== "admin") throw new Problem(`Only an admin can ${what}.`);
  return me;
}

/** For a button that spends money: admins only, and never for an archived project. */
export async function payingProject(site: string): Promise<SeoProject> {
  await assertSeoAdmin("use DataForSEO (it is paid per call)");
  const project = await memberProject(site);
  if (project.archivedAt) throw new Problem("This project is archived. Restore it first.");
  return project;
}

/** Library errors carry a message for the person; production hides any other error's text. */
export const asProblem = (e: unknown): never => {
  throw new Problem((e as Error).message);
};
