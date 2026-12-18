import { Page, PageHead } from "@/components/app/page";
import { listPackages } from "@/platform/packages";
import { requirePlatform } from "@/platform/session";
import { PackagesEditor } from "./packages-editor";

export const metadata = { title: "Packages" };

/** What can be sold: each package's features, limits and price in USD. `?new=1` opens a new one. */
export default async function PackagesPage({ searchParams }: PageProps<"/platform/packages">) {
  await requirePlatform();
  const [packs, { new: fresh }] = await Promise.all([listPackages(), searchParams]);
  return (
    <Page>
      <PageHead title="Packages" hint="Prices in USD a month. A company can have exceptions on its own page." />
      <PackagesEditor
        startNew={fresh === "1"}
        packs={packs.map((p) => ({ key: p.key, name: p.name, hint: p.hint, price: p.price, features: p.features, userLimit: p.userLimit, storageMb: p.storageMb, emailsPerDay: p.emailsPerDay, isActive: p.isActive, companies: p.companies }))}
      />
    </Page>
  );
}
