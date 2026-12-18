import { requirePage } from "@/lib/access/guard";

export default async function FilesLayout({ children }: LayoutProps<"/files">) {
  await requirePage("files.see");
  return children;
}
