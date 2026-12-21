import { CircleCheckBig, ListChecks } from "lucide-react";
import Link from "next/link";
import { can, type Access } from "@/lib/auth/session";
import { homeNeeds } from "@/lib/home";
import { sellsFirst } from "@/lib/inventory/sell-first";
import { looseEnds } from "@/lib/loose-ends";
import { menuBadges } from "@/lib/menu-badges";
import { navFor } from "@/modules/nav";
import { AppTileWarn, type TileWarning } from "./app-tile-warn";

/**
 * The company's apps under the home band, as the menu has them: only those the company's package and this person's
 * rights open. The white count is the app's open work; the amber mark says something in it needs clearing (hover it for
 * the list). Desktop one row that wraps, phone four a row.
 */
export async function AppTiles({ access }: { access: Access }) {
  const [badges, first, needs] = await Promise.all([menuBadges(access), sellsFirst(), homeNeeds(access)]);
  const apps = navFor({ rights: access.rights, features: access.features }, badges).flatMap((g) => g.apps).filter((a) => a.key !== "home");
  if (!apps.length) return null;
  // what needs clearing, by app, only what this person may act on
  const warn: Record<string, TileWarning[]> = {};
  const put = (app: string, w: TileWarning | null) => w && (warn[app] = [...(warn[app] ?? []), w]);
  if (first && badges.toBill) put("purchases", { text: `${badges.toBill} sold line${badges.toBill === 1 ? " has" : "s have"} no supplier bill`, href: "/sold-to-bill" });
  if (can(access, "items.edit")) {
    const check = (await looseEnds(access.user.id, { checker: true })).find((l) => l.key === "items");
    put("items", check ? { text: check.text, href: check.href } : null);
  }
  const vat = needs.find((n) => n.key === "vat");
  put("accounting", vat ? { text: `VAT return waiting: ${vat.hint}`, href: "/vat" } : null);
  return (
    <nav aria-label="Apps" className="grid grid-cols-4 gap-x-2 gap-y-3 sm:flex sm:flex-wrap sm:gap-x-3">
      {apps.map((a) => (
        <div key={a.key} className="relative grid justify-items-center sm:w-20">
          <Link href={a.href} title={a.hint ?? a.label} className="group grid justify-items-center gap-1.5 rounded-xl p-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
            <span className="app-tile-square relative grid size-12 place-items-center rounded-xl transition-transform group-hover:-translate-y-0.5">
              <a.icon className="size-6" aria-hidden />
              {!!a.badge && <span className="absolute -end-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-card px-1 text-[0.6875rem] font-semibold text-heading tabular-nums shadow-(--shadow-card) ring-1 ring-border">{a.badge > 99 ? "99+" : a.badge}</span>}
            </span>
            <span className="max-w-20 truncate text-center text-xs text-foreground">{a.label}</span>
          </Link>
          {warn[a.key] && (
            <span className="absolute start-1/2 top-1 -ms-6">
              <AppTileWarn app={a.label} lines={warn[a.key]} />
            </span>
          )}
        </div>
      ))}
    </nav>
  );
}

/**
 * "Clear before you leave": this person's own loose ends, worked out live (papers not finished, what they sold with no
 * supplier bill, items they added not yet checked). At the end of the working day the bell says the same once.
 */
export async function ClearCard({ access }: { access: Access }) {
  const ends = await looseEnds(access.user.id, { checker: can(access, "items.edit"), sellFirst: await sellsFirst() });
  return (
    <section className="rounded-xl border bg-card">
      <h2 className="flex items-center gap-2 border-b px-3 py-2 text-sm font-semibold text-heading">
        <ListChecks className="size-4 text-muted-foreground" aria-hidden /> Clear before you leave
      </h2>
      {ends.length ? (
        <ul className="divide-y">
          {ends.map((e) => (
            <li key={e.key}>
              <Link href={e.href} className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-muted">
                <span className="size-1.5 shrink-0 rounded-full bg-warning" aria-hidden />
                {e.text}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="flex items-center gap-2 px-3 py-3 text-sm text-muted-foreground">
          <CircleCheckBig className="size-4 text-success-fg" aria-hidden /> All clear today.
        </p>
      )}
    </section>
  );
}
