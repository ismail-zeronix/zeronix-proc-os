import { AppShell } from "@/components/app-shell";
import { accountsBadges } from "@/lib/accounts-data";
import { requireApp } from "@/lib/auth/session";
import { pendingChangeCount } from "@/lib/doc-edit";

export default async function AccountsLayout({ children }: LayoutProps<"/accounts">) {
  const access = await requireApp("accounts");
  const admin = access.user.role === "admin";
  const [badges, changeRequests] = await Promise.all([accountsBadges(), admin ? pendingChangeCount() : 0]);
  return (
    <AppShell app="accounts" badges={{ ...badges, changeRequests }} perms={{ accountant: access.accountant, admin }}>
      {children}
    </AppShell>
  );
}
