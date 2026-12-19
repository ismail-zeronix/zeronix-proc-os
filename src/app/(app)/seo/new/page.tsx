import { notFound } from "next/navigation";
import { PageToolbar } from "@/components/page-toolbar";
import { requireApp } from "@/lib/auth/session";
import { NewProjectForm } from "../_ui/project-forms";

export const metadata = { title: "Add project · SEO" };

export default async function NewProjectPage() {
  const { user } = await requireApp("seo");
  if (user.role !== "admin") notFound();
  return (
    <div className="grid min-w-0 max-w-3xl grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar title="Add project" meta="One project per website" />
      <NewProjectForm />
    </div>
  );
}
