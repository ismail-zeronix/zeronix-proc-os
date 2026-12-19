import { redirect } from "next/navigation";
import { requireApp } from "@/lib/auth/session";
import { listProjects } from "@/lib/website/seo-projects";
import { seoPath } from "@/lib/website/seo-projects-core";

/** /seo/guide: the guide links to a project's own pages, so it opens inside the first one. */
export default async function GuidePage() {
  await requireApp("seo");
  const [first] = await listProjects();
  redirect(first ? seoPath(first.domain, "guide") : "/seo?all=1");
}
