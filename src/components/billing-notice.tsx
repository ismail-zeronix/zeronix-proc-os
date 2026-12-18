import "server-only";
import { db, schema } from "@/db";
import { billingState, supportEmail, type BillingState } from "@/lib/billing";
import { dubaiToday } from "@/lib/dates";
import { PRODUCT } from "@/lib/product";
import { FrameStrip } from "@/components/frame/strip";

/** The signed-in organisation's plan (its own row, row-level security) and where it stands today. */
async function orgBilling(): Promise<{ state: BillingState; priceMonthly: number | null } | null> {
  const [org] = await db
    .select({ plan: schema.organizations.plan, trialEndsOn: schema.organizations.trialEndsOn, paidUntil: schema.organizations.paidUntil, priceMonthly: schema.organizations.priceMonthly })
    .from(schema.organizations)
    .limit(1);
  return org ? { state: billingState(org, dubaiToday()), priceMonthly: org.priceMonthly } : null;
}

/**
 * A slim line across the top for the owner and admins in the last week of the trial or paid period, and once it is
 * past. Nothing otherwise.
 */
export async function BillingBanner({ show }: { show: boolean }) {
  if (!show) return null;
  const b = await orgBilling().catch(() => null);
  if (!b || b.state.tone === "ok") return null;
  return (
    <FrameStrip tone={b.state.tone === "bad" ? "danger" : "warning"}>
      <span className="truncate">{b.state.label}</span>
      <a href={`mailto:${supportEmail()}`} className="shrink-0 underline">
        Renew {PRODUCT.name}
      </a>
    </FrameStrip>
  );
}

