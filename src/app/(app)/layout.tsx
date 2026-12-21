import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { PunchGate } from "@/components/attendance/punch-gate";
import { BillingBanner } from "@/components/billing-notice";
import { ChatWidget } from "@/components/chat/chat-widget";
import { ExportWatcher } from "@/components/export-button";
import { CompanyFrame } from "@/components/frame/company-frame";
import { SetupWait } from "@/components/setup-wait";
import { SupportBanner } from "@/components/support-banner";
import { punchState, workHours } from "@/lib/attendance-data";
import { can, mustPunchIn, requireAccess } from "@/lib/auth/session";
import { menuBadges } from "@/lib/menu-badges";
import { bellFor } from "@/lib/notifications";
import { supportEmail } from "@/lib/billing";
import { companyBook, orgProfile } from "@/lib/org";
import { planCard } from "@/lib/plan-card";
import { getSettings } from "@/lib/settings";
import { DEFAULT_REF_LABEL } from "@/lib/items";
import { sellsFirst } from "@/lib/inventory/sell-first";
import { parseList } from "@/modules/settings";
import { PRODUCT } from "@/lib/product";
import { CompanyProvider, type CompanyInfo } from "@/components/app/company-context";

/**
 * Every signed-in page: the one menu, the bar on top, and on phones the bar at the bottom. Where the company asks for it,
 * nothing can be changed until the person has punched in. The team chat opens from the top bar where the company has it.
 */
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const access = await requireAccess();
  const { user, support, orgId } = access;
  // a new company: the owner sets it up first, the team waits. A support visit may look at it as it is.
  const { setupState, name } = await orgProfile(orgId);
  if (setupState === "open" && !support) {
    if (access.admin) redirect("/welcome");
    return <SetupWait company={name} />;
  }
  const clock = access.features.has("attendance") && !support;
  const [jar, badges, bell, org, punch, hours, must, settings, book, sellFirst, plan] = await Promise.all([
    cookies(),
    menuBadges(access),
    bellFor(user.id),
    orgProfile(orgId),
    clock ? punchState(user.id) : null,
    clock ? workHours() : null,
    mustPunchIn(access),
    getSettings(),
    companyBook(),
    sellsFirst(),
    // the subscription card: the owner and admins only, never on a support visit
    access.admin && !support ? planCard(orgId).catch(() => null) : null,
  ]);
  const list = (k: Parameters<typeof parseList>[0]) => parseList(k);
  const days = (t: string) => Math.max(0, Math.floor(Number(t)) || 0);
  const company: CompanyInfo = {
    book,
    features: [...access.features],
    rights: [...access.rights],
    lists: {
      terms: [...new Set(list(settings["list.terms"]).map(days))].sort((a, b) => a - b),
      units: list(settings["list.units"]),
      serviceUnits: list(settings["list.service_units"]),
      leadSources: list(settings["list.lead_sources"]),
      lostReasons: list(settings["list.lost_reasons"]),
      customerIndustries: list(settings["list.customer_industries"]),
      lateReasons: list(settings["list.late_reasons"]),
      earlyReasons: list(settings["list.early_reasons"]),
    },
    customerTerms: days(settings.default_terms_days),
    supplierTerms: days(settings.supplier_terms_days),
    refLabel: settings.item_ref_label || DEFAULT_REF_LABEL,
    sellFirst,
  };
  const locked = must && !punch?.punchedIn;
  return (
    <CompanyProvider value={company}>
      {support && <SupportBanner adminName={support.adminName} orgName={org.name} readOnly={support.readOnly} />}
      {/* the last week of the trial or of the paid time, or past it: a line for the owner and the admins */}
      {!support && <BillingBanner show={access.admin} />}
      {must && <PunchGate locked={locked} />}
      <ExportWatcher />
      <CompanyFrame
        product={PRODUCT.name}
        company={org.name}
        user={{ name: user.name, email: user.email, role: access.role.label }}
        rights={[...access.rights]}
        features={[...access.features]}
        badges={badges}
        bell={bell}
        clock={punch && hours ? { punchedIn: punch.punchedIn, since: punch.since, closedMinutes: punch.closedMinutes, hours } : undefined}
        folded={jar.get("menu_folded")?.value === "1"}
        plan={plan}
        help={`mailto:${supportEmail()}`}
        sub={book.code}
      >
        {children}
      </CompanyFrame>
      {can(access, "chat.see") && !locked && <ChatWidget me={{ id: user.id, name: user.name, isAdmin: access.admin }} />}
    </CompanyProvider>
  );
}
