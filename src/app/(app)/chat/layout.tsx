import { AppShell } from "@/components/app-shell";
import { punchState } from "@/lib/attendance-data";
import { requireAccess } from "@/lib/auth/session";
import { unreadTotal } from "@/lib/chat/channels";

/** The Chat app: team chats, full width and full height. */
export default async function ChatLayout({ children }: LayoutProps<"/chat">) {
  const { user } = await requireAccess();
  const [{ punchedIn }, chatUnread] = await Promise.all([punchState(user.id), unreadTotal(user.id)]);
  return (
    <AppShell app="chat" fill badges={{ chatUnread }}>
      {punchedIn ? children : <p className="p-8 text-center text-sm text-muted-foreground">Punch in to use the chat: click the clock at the top of the page.</p>}
    </AppShell>
  );
}
