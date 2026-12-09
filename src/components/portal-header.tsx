import { AppHeader } from "@/components/app-header";
import { visibleApps } from "@/lib/apps";
import { punchState, workHours } from "@/lib/attendance-data";
import { requireAccess } from "@/lib/auth/session";
import { bellFor } from "@/lib/notifications";

/** Server wrapper: reads who is signed in and what they may open, then renders the header. */
export async function PortalHeader({ withSidebar = false }: { withSidebar?: boolean }) {
  const { user, apps, accountant, trader, founder } = await requireAccess();
  const visible = visibleApps({ role: user.role, apps, founder }).map((a) => a.key);
  const [{ punchedIn, since, closedMinutes }, hours, bell] = await Promise.all([punchState(user.id), workHours(), bellFor(user.id)]);
  return (
    <AppHeader
      user={user}
      apps={apps}
      perms={{ accountant, trader }}
      visible={visible}
      withSidebar={withSidebar}
      punch={{ punchedIn, since, closedMinutes, hours }}
      bell={bell}
    />
  );
}
