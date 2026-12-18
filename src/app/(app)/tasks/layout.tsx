import { requirePage } from "@/lib/access/guard";

export default async function TasksLayout({ children }: LayoutProps<"/tasks">) {
  await requirePage("tasks.see");
  return <div className="max-w-5xl">{children}</div>;
}
