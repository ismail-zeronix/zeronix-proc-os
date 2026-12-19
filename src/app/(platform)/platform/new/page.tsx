import { Page, PageHead } from "@/components/app/page";
import { DEFAULT_PACKAGE } from "@/modules/packages";
import { offeredCountries } from "@/platform/countries";
import { listPackages } from "@/platform/packages";
import { requirePlatform } from "@/platform/session";
import { getTrialRequest } from "@/platform/trials";
import { NewTenantForm } from "./new-tenant-form";

export const metadata = { title: "New company" };

/** A new company; `?request=<id>` fills the form from a trial request, which is marked approved once it is made. */
export default async function NewTenantPage({ searchParams }: PageProps<"/platform/new">) {
  await requirePlatform();
  const id = Number((await searchParams).request);
  const [req, packs, countries] = await Promise.all([Number.isInteger(id) && id > 0 ? getTrialRequest(id) : null, listPackages(), offeredCountries()]);
  const from =
    req && req.status === "new"
      ? { requestId: req.id, name: req.company, adminName: req.contactName, adminEmail: req.email, note: [req.teamSize && `team of ${req.teamSize}`, req.phone, req.message].filter(Boolean).join(" · ") }
      : null;
  const offered = packs.filter((p) => p.isActive).map((p) => ({ key: p.key, name: p.name, price: p.price, userLimit: p.userLimit }));
  return (
    <Page narrow>
      <PageHead title="New company" back={{ href: "/platform", label: "Companies" }} hint="Its own data, a 30-day free trial, and a link for its owner." />
      <NewTenantForm from={from} countries={countries} packs={offered} first={offered.some((p) => p.key === DEFAULT_PACKAGE) ? DEFAULT_PACKAGE : (offered[0]?.key ?? "")} />
    </Page>
  );
}
