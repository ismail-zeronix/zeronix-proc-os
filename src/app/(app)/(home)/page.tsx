import { cookies } from "next/headers";
import { Page } from "@/components/app/page";
import { Suspense } from "react";
import { AppTiles, ClearCard } from "@/components/home/app-tiles";
import { HomeHero } from "@/components/home/home-hero";
import { ViewSwitch, type HomeView } from "@/components/home/view-switch";
import { requireAccess, type Access } from "@/lib/auth/session";
import { dubaiDateLabel, dubaiGreeting } from "@/lib/home";
import { companyCurrency } from "@/lib/org";
import { createsFor } from "@/modules/menu";
import { CompanyHome } from "./homes/company";
import { MoneyHome } from "./homes/money";
import { SalesHome } from "./homes/sales";
import { StoreHome } from "./homes/store";
import { homeKind, sells } from "./homes/kind";

export const metadata = { title: "Home" };

/** What the band offers each job to make, in this order; only what they may make shows. */
const MAKES = {
  company: ["invoice", "quote", "receipt"],
  sales: ["quote", "invoice", "lead", "receipt"],
  money: ["bill", "receipt", "expense", "invoice"],
  store: ["adjustment", "item"],
} as const;

/** The first page after signing in: a home made for this person's job. */
export default async function HomePage({ searchParams }: PageProps<"/">) {
  const [access, currency, jar, sp] = await Promise.all([requireAccess(), companyCurrency(), cookies(), searchParams]);
  const asked = typeof sp.view === "string" ? sp.view : jar.get("home_view")?.value;
  const view: HomeView = asked === "mine" ? "mine" : "company";
  const kind = homeKind(access, view);
  const choose = access.admin && sells(access);
  // the sales home always looks at the person's own records, also for someone who may see everyone's
  const mine: Access = kind === "sales" ? { ...access, seesAll: false } : access;
  const props = { access: mine, currency };
  const may = createsFor({ rights: access.rights, features: access.features });
  const makes = MAKES[kind].flatMap((key) => may.filter((c) => c.key === key)).map(({ key, label, href }) => ({ key, label, href }));
  return (
    <Page>
      <HomeHero title={`${dubaiGreeting()}, ${access.user.name.split(" ")[0]}`} hint={dubaiDateLabel()} makes={makes}>
        {choose && <ViewSwitch value={kind === "sales" ? "mine" : "company"} />}
      </HomeHero>
      <Suspense fallback={<div className="h-[4.75rem]" />}>
        <AppTiles access={access} />
      </Suspense>
      <Suspense fallback={<div className="h-24" />}>
        <ClearCard access={access} />
      </Suspense>
      {kind === "company" && <CompanyHome {...props} />}
      {kind === "sales" && <SalesHome {...props} />}
      {kind === "money" && <MoneyHome {...props} />}
      {kind === "store" && <StoreHome {...props} />}
    </Page>
  );
}
