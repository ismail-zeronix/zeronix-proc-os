import { ChangelogEntry } from "@/components/changelog/changelog-entry";
import { MarkChangelogSeen } from "@/components/changelog/seen";
import { PageToolbar } from "@/components/page-toolbar";
import { RELEASES, releaseDates, releaseId } from "@/lib/changelog";

export const metadata = { title: "What's new" };

/**
 * What's new: every release, newest first, from lib/changelog.ts. Reading it is allowed before punching in
 * (data-punch-allow), since it changes nothing. Opening it clears the dot on "What's new" in the header.
 */
export default function ChangelogPage() {
  const items = RELEASES.reduce((n, r) => n + r.items.length, 0);
  return (
    <div data-punch-allow className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <MarkChangelogSeen />
      <PageToolbar title="What's new" meta={`${RELEASES.length} releases · ${items} changes`} />
      <div className="grid gap-4 md:grid-cols-[11rem_minmax(0,1fr)] md:gap-6">
        <nav aria-label="Releases" className="max-md:hidden">
          <ul className="sticky top-[calc(var(--header-h)+1rem)] grid gap-0.5 border-l">
            {RELEASES.map((r) => (
              <li key={r.version}>
                <a
                  href={`#${releaseId(r.version)}`}
                  className="-ml-px grid gap-0.5 border-l border-transparent py-1 pl-3 text-xs hover:border-foreground hover:bg-muted/50"
                >
                  <span className="font-mono font-medium">v{r.version}</span>
                  <span className="text-muted-foreground">{releaseDates(r)}</span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="grid gap-4">
          {RELEASES.map((r, i) => (
            <ChangelogEntry key={r.version} release={r} latest={i === 0} />
          ))}
          <p className="pb-2 text-center text-xs text-muted-foreground">That is everything since the portal opened on 19 October 2026.</p>
        </div>
      </div>
    </div>
  );
}
