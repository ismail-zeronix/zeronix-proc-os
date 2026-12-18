import { requirePage } from "@/lib/access/guard";
import { punchState } from "@/lib/attendance-data";
import { mustPunchIn } from "@/lib/auth/session";

/** The team chat on its own page: from edge to edge, as high as the screen. */
export default async function ChatLayout({ children }: LayoutProps<"/chat">) {
  const access = await requirePage("chat.see");
  const ready = !(await mustPunchIn(access)) || (await punchState(access.user.id)).punchedIn;
  return (
    <div className="-m-3 -mb-[calc(var(--mobile-nav-h)+1rem)] flex h-[calc(100svh-var(--frame-top,0px)-var(--header-h)-var(--mobile-nav-h))] min-h-0 flex-col p-2 md:-m-4 md:-mb-20 md:p-3">
      {ready ? children : <p className="p-8 text-center text-sm text-muted-foreground">Punch in to use the chat: the clock is at the top of the page.</p>}
    </div>
  );
}
