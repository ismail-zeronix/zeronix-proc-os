import { PageTabs } from "@/components/frame/page-tabs";
import { requirePage } from "@/lib/access/guard";

export default async function ProjectsLayout({ children }: LayoutProps<"/projects">) {
  await requirePage("projects.see");
  return (
    <>
      <PageTabs
        label="Projects"
        tabs={[
          { href: "/projects", label: "Overview", exact: true },
          { href: "/projects/list", label: "All projects" },
        ]}
      />
      {children}
    </>
  );
}
