import { cookies } from "next/headers";
import { AppSidebar } from "@/components/app-sidebar";
import { PortalHeader } from "@/components/portal-header";
import { getBrand } from "@/lib/brand";
import { zeronixFeatures } from "@/lib/edition";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import type { NavPerms } from "@/lib/app-nav";
import type { AppKey } from "@/lib/apps";
import { mySettingsApps } from "@/lib/settings/access";

/**
 * The frame of an app that has a sidebar: header, collapsed-by-default sidebar (the choice is remembered in the
 * sidebar's cookie) and tight page padding. Every app with a sidebar uses this so they all behave the same.
 */
export async function AppShell({
  app,
  badges,
  perms,
  fill = false,
  activeHref,
  children,
}: {
  app: AppKey;
  /** The sidebar item to show as current when the address is not the app's own (the /design-system previews). */
  activeHref?: string;
  badges?: Record<string, number>;
  /** Extra permissions that show hidden sidebar groups (Accounts › Accountant). */
  perms?: NavPerms;
  /** The page fills the screen below the header and scrolls inside itself (Chat), instead of the page scrolling. */
  fill?: boolean;
  children: React.ReactNode;
}) {
  const [open, brand, settingsApps] = await Promise.all([(async () => (await cookies()).get("sidebar_state")?.value === "true")(), getBrand(), mySettingsApps()]);
  return (
    <SidebarProvider defaultOpen={open}>
      <AppSidebar app={app} badges={badges} perms={{ ...perms, zeronix: zeronixFeatures(), settingsApps }} orgName={brand.company} activeHref={activeHref} />
      {/* min-w-0: a wide table scrolls inside its own box instead of pushing the page past the screen (sidebar open) */}
      <SidebarInset className={fill ? "h-svh min-w-0 overflow-hidden pb-(--mobile-nav-h)" : "min-w-0"}>
        <PortalHeader withSidebar />
        {fill ? (
          <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col p-2 md:p-3">{children}</div>
        ) : (
          // bottom padding keeps the last row of every page clear of the round chat button (desktop) or the bottom bar (phones)
          <div className="mx-auto w-full min-w-0 max-w-[1800px] flex-1 p-3 pb-[calc(var(--mobile-nav-h)+1rem)] md:p-4 md:pb-20">{children}</div>
        )}
      </SidebarInset>
    </SidebarProvider>
  );
}
