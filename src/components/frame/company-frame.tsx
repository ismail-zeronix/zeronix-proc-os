"use client";

import { Bell, House } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useMemo } from "react";
import { AppFrame, PhoneTab } from "@/components/app/app-frame";
import type { PunchProps } from "@/components/attendance/punch-toggle";
import { useChannels } from "@/components/chat/chat-data";
import { NotificationBell } from "@/components/notifications/bell";
import { BACK_KEY } from "@/components/settings/back-key";
import { useBell } from "@/components/notifications/data";
import { CompanySidebar, PhoneMenu, type SidebarData } from "@/components/sidebar/company-sidebar";
import { QuickAddTask } from "@/components/task-ui";
import type { PlanCard } from "@/lib/plan-card";
import type { BellData } from "@/lib/notifications/types";
import type { FeatureKey, Right } from "@/modules";
import { createsFor, createsIn, mainPageFor, menuFor, settingsEntry, type Badges, type Holds } from "@/modules/menu";
import { ClockButton } from "./clock-button";
import { FrameSearch } from "./search";
import { UserMenu } from "./user-menu";

interface Props {
  product: string;
  company: string;
  user: { name: string; email: string; role: string };
  /** What this person may do and what the company has (plain lists, because they come from the server). */
  rights: Right[];
  features: FeatureKey[];
  badges: Badges;
  bell: BellData;
  /** Only where the company keeps attendance. */
  clock?: PunchProps;
  folded: boolean;
  /** The trial or renewal card, for the owner and admins. */
  plan: PlanCard | null;
  /** Where Help writes to. */
  help: string;
  children: React.ReactNode;
}

/**
 * Every signed-in page of a company stands in this frame. The menu, "+ New", the search and the phone bar are all drawn
 * from the module descriptions (src/modules) with the rights of this person. Settings brings its own list instead of
 * the menu, so there the frame steps back.
 */
export function CompanyFrame({ product, company, user, rights, features, badges, bell, clock, folded, plan, help, children }: Props) {
  const path = usePathname();
  const h: Holds = useMemo(() => ({ rights: new Set(rights), features: new Set(features) }), [rights, features]);
  if (path === "/settings" || path.startsWith("/settings/")) return <>{children}</>;
  return <Framed {...{ product, company, user, badges, bell, clock, folded, plan, help, children, path, h }} />;
}

function Framed({ product, company, user, badges: asked, bell: first, clock, folded, plan, help, children, path, h }: Omit<Props, "rights" | "features"> & { path: string; h: Holds }) {
  const bell = useBell(first);
  const chat = h.features.has("chat");
  const unread = useUnread(chat, asked.chatUnread ?? 0);
  const badges = { ...asked, chatUnread: unread };
  const settings = settingsEntry(h);
  const entries = menuFor(h, badges);
  const d: SidebarData = {
    product,
    company,
    entries,
    settings,
    current: path,
    creates: (app) => createsIn(h, app).map((c) => ({ label: c.label, href: c.href, icon: c.icon })),
    alerts: bell.data?.unread ?? 0,
    plan,
    help,
  };
  // Settings' Back button returns here
  useEffect(() => {
    try {
      sessionStorage.setItem(BACK_KEY, `${path}${location.search}`);
    } catch {
      // private windows may refuse storage; Back then goes home
    }
  }, [path]);
  return (
    <AppFrame
      product={product}
      company={company}
      entries={entries}
      sidebar={{ render: (f, fold) => <CompanySidebar d={d} folded={f} fold={fold} />, open: "w-[17.5rem]", folded: "w-24" }}
      phoneMenu={(close) => <PhoneMenu d={d} onGo={close} />}
      bottom={settings}
      current={path}
      newActions={createsFor(h).map((c) => ({ label: c.label, href: c.href, icon: c.icon }))}
      search={<FrameSearch holds={h} settings={settings.length > 0} />}
      defaultFolded={folded}
      tabs={[{ label: "Home", href: "/", icon: House }, mainPageFor(h)]}
      alerts={<PhoneTab href="/notifications" icon={Bell} label="Alerts" on={path.startsWith("/notifications")} count={bell.data?.unread ?? 0} />}
      menuDot={unread > 0}
      right={
        <>
          {clock && <ClockButton {...clock} />}
          {h.rights.has("tasks.make") && (
            <span className="contents max-md:hidden">
              <QuickAddTask />
            </span>
          )}
          <span className="contents max-md:hidden">
            <NotificationBell initial={first} />
          </span>
          <UserMenu user={user} product={product} />
        </>
      }
    >
      {children}
    </AppFrame>
  );
}

/** Unread chat messages, kept current by the chat's own live list. */
function useUnread(on: boolean, first: number): number {
  const channels = useChannels(on);
  if (!on) return 0;
  return channels.data ? channels.data.reduce((n, c) => n + (c.muted ? 0 : c.unread), 0) : first;
}
