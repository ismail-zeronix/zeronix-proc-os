import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { appByKey, type AppKey } from "@/lib/apps";
import { CHANGE_KINDS, releaseDates, releaseId, type ChangeArea, type Release } from "@/lib/changelog";

/** The small tag in front of a change: the app's name in its colour, or Portal / Account. */
function areaTag(area: ChangeArea): { label: string; color: string } {
  if (area === "portal") return { label: "Portal", color: "var(--muted-foreground)" };
  if (area === "account") return { label: "Account", color: "var(--muted-foreground)" };
  const app = appByKey(area as AppKey);
  return { label: app.label, color: app.color };
}

/** One release on /changelog: title, version and dates, a one-line summary, then its changes under New, Improved and Fixed. */
export function ChangelogEntry({ release, latest }: { release: Release; latest?: boolean }) {
  return (
    <article id={releaseId(release.version)} className="scroll-mt-(--header-h) rounded-lg border bg-card">
      <header className="grid gap-1.5 px-4 pt-4 pb-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="outline" className="font-mono">
            v{release.version}
          </Badge>
          <time dateTime={release.from} className="text-xs text-muted-foreground">
            {releaseDates(release)}
          </time>
          {latest && <Badge variant="secondary">Latest</Badge>}
        </div>
        <h2 className="text-base font-semibold tracking-tight">{release.title}</h2>
        <p className="text-sm text-muted-foreground">{release.summary}</p>
      </header>
      <Separator />
      <div className="grid gap-4 px-4 py-3">
        {CHANGE_KINDS.map((kind) => {
          const items = release.items.filter((i) => i.kind === kind.key);
          if (!items.length) return null;
          return (
            <section key={kind.key} aria-label={kind.label} className="grid gap-1.5">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                <span aria-hidden className="size-2 rounded-full" style={{ background: kind.color }} />
                {kind.label}
                <span className="font-normal">{items.length}</span>
              </h3>
              <ul className="grid gap-1.5">
                {items.map((item, i) => {
                  const tag = areaTag(item.area);
                  return (
                    <li key={i} className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-baseline gap-2 text-sm max-sm:grid-cols-1 max-sm:gap-0.5">
                      <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                        <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ background: tag.color }} />
                        {tag.label}
                      </span>
                      <span className="leading-relaxed">
                        {item.text}
                        {item.admins && (
                          <Badge variant="outline" className="ml-1.5 align-middle text-muted-foreground">
                            For admins
                          </Badge>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>
    </article>
  );
}
