import { AppShell } from "@/components/app-shell";
import { accountsBadges } from "@/lib/accounts-data";
import { requireApp } from "@/lib/auth/session";
import { pendingChangeCount } from "@/lib/doc-edit";
import { stockStartOf } from "@/lib/inventory/data";
import { currentOrgId } from "@/lib/org";
import { waitingInvoices } from "@/lib/waiting-lines";

export default async function AccountsLayout({ children }: LayoutProps<"/accounts">) {
  const access = await requireApp("accounts");
  const admin = access.user.role === "admin";
  const orgId = await currentOrgId();
  const [badges, changeRequests, noCost, stockStart] = await Promise.all([accountsBadges(), admin ? pendingChangeCount() : 0, waitingInvoices(orgId), stockStartOf(orgId)]);
  return (
    <AppShell app="accounts" badges={{ ...badges, changeRequests, noCost }} perms={{ accountant: access.accountant, admin, closingStock: !stockStart, trader: access.trader }}>
      {children}
    </AppShell>
  );
}
