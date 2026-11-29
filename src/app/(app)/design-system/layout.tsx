import { notFound } from "next/navigation";
import { requireAccess } from "@/lib/auth/session";
import { ForceSaasTheme } from "./force-theme";

export const metadata = { title: "Design system" };

/**
 * The SaaS design system and its screen previews, for admins. Always drawn in the SaaS look (data-theme="saas"), on
 * either install, so the theme can be reviewed before it is switched on. Sample data only: nothing here reads or
 * changes the company's records.
 */
export default async function DesignSystemLayout({ children }: LayoutProps<"/design-system">) {
  const { user } = await requireAccess();
  if (user.role !== "admin") notFound();
  return (
    <div data-theme="saas" className="min-h-svh bg-background text-foreground">
      <ForceSaasTheme />
      {children}
    </div>
  );
}
