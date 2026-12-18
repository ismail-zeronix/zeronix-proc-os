import { cookies } from "next/headers";
import { Suspense } from "react";
import { Page, PageHead } from "@/components/app/page";
import { ViewSwitch, type HomeView } from "@/components/home/view-switch";
import { requireAccess, type Access } from "@/lib/auth/session";
import { dubaiDateLabel, dubaiGreeting } from "@/lib/home";
import { companyCurrency } from "@/lib/org";
import { CompanyHome } from "./homes/company";
import { MoneyHome } from "./homes/money";
import { SalesHome } from "./homes/sales";
import { StoreHome } from "./homes/store";
import { homeKind, sells } from "./homes/kind";
import { StripBlock, Wait } from "./homes/shared";

export const metadata = { title: "Home" };

/** The first page after signing in: a home made for this person's job, under a row of their apps. */
export default async function HomePage({ searchParams }: PageProps<"/">) {
  const [access, currency, jar, sp] = await Promise.all([requireAccess(), companyCurrency(), cookies(), searchParams]);
  const asked = typeof sp.view === "string" ? sp.view : jar.get("home_view")?.value;
  const view: HomeView = asked === "mine" ? "mine" : "company";
  const kind = homeKind(access, view);
  const choose = access.admin && sells(access);
  // the sales home always looks at the person's own records, also for someone who may see everyone's
  const mine: Access = kind === "sales" ? { ...access, seesAll: false } : access;
  const props = { access: mine, currency };
  return (
    <Page>
      <PageHead title={`${dubaiGreeting()}, ${access.user.name.split(" ")[0]}`} hint={dubaiDateLabel()}>
        {choose && <ViewSwitch value={kind === "sales" ? "mine" : "company"} />}
      </PageHead>
      <Suspense fallback={<Wait h="h-[4.75rem]" />}>
        <StripBlock access={access} />
      </Suspense>
      {kind === "company" && <CompanyHome {...props} />}
      {kind === "sales" && <SalesHome {...props} />}
      {kind === "money" && <MoneyHome {...props} />}
      {kind === "store" && <StoreHome {...props} />}
    </Page>
  );
}
