import { notFound } from "next/navigation";
import { isAdmin } from "@/modules/role-keys";
import { requireAccess } from "@/lib/auth/session";

export const metadata = { title: "Design system" };

/** The parts every screen is made of, for the company's admins. Sample data only: nothing here reads or changes records. */
export default async function DesignSystemLayout({ children }: LayoutProps<"/design-system">) {
  const access = await requireAccess();
  if (!isAdmin(access.role.key)) notFound();
  return children;
}
