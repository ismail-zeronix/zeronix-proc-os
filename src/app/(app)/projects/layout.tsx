import { requirePage } from "@/lib/access/guard";

export default async function ProjectsLayout({ children }: LayoutProps<"/projects">) {
  await requirePage("projects.see");
  return children;
}
