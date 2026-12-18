import Link from "next/link";
import { Page, PageHead } from "@/components/app/page";
import { requireAccess } from "@/lib/auth/session";
import { settingsFor } from "@/modules/settings";

export const metadata = { title: "Settings" };

/** All subjects at a glance. On phones the list itself takes this place (components/settings/settings-frame.tsx). */
export default async function SettingsHome() {
  const access = await requireAccess();
  const pages = settingsFor(access);
  return (
    <Page narrow>
      <PageHead title="Settings" hint="Everything your company decides, in one place." />
      {[...new Set(pages.map((p) => p.group))].map((g) => (
        <section key={g} className="grid gap-1.5">
          <h2 className="text-xs font-medium text-muted-foreground">{g}</h2>
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {pages
              .filter((p) => p.group === g)
              .map((p) => (
                <li key={p.key}>
                  <Link href={`/settings/${p.key}`} className="flex h-full items-start gap-3 rounded-lg border bg-card px-3 py-2.5 outline-none hover:border-primary/40 hover:bg-selected/40 focus-visible:ring-3 focus-visible:ring-ring/50">
                    <p.icon className="mt-0.5 size-4 shrink-0 text-primary" />
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-heading">{p.label}</span>
                      <span className="block text-xs text-muted-foreground">{p.hint}</span>
                    </span>
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ))}
    </Page>
  );
}
