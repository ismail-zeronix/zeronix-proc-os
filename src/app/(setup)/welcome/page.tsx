import { redirect } from "next/navigation";
import { requireAccess } from "@/lib/auth/session";
import { getBrand, getDocBrand } from "@/lib/brand";
import { loadSetup } from "@/lib/onboarding/setup";
import { orgProfile } from "@/lib/org";
import { platformMailReady } from "@/lib/platform-mail";
import { Wizard } from "./wizard";

export const metadata = { title: "Set up your company" };

/** A new company's set-up, for its owner and admins. Once it is finished the page is gone; everything is in Settings. */
export default async function WelcomePage() {
  const access = await requireAccess();
  const { setupState } = await orgProfile(access.orgId);
  if (setupState === "done" || !access.admin || access.support) redirect("/");
  const [{ draft, facts }, brand, doc] = await Promise.all([loadSetup(access), getBrand(), getDocBrand()]);
  return <Wizard initial={draft} facts={facts} logo={brand.hasLogo ? `/api/brand/logo?v=${brand.version}` : null} logoDark={doc.logoDarkSrc} me={access.user.name.split(" ")[0]} mail={platformMailReady()} />;
}
