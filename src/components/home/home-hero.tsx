import { Plus } from "lucide-react";
import Link from "next/link";
import { ZiPattern } from "@/components/brand/graphics";

/**
 * The band on top of every home: the brand's cobalt with the "zi" pattern fading in from the end, the greeting and the
 * day, and what this person makes most, one press away. Colours: `--hero-*` in app/theme-saas.css.
 */
export function HomeHero({ title, hint, makes = [], children }: { title: string; hint: string; makes?: { key: string; label: string; href: string }[]; children?: React.ReactNode }) {
  return (
    <header className="home-hero relative isolate overflow-hidden rounded-xl px-4 py-3.5">
      <ZiPattern scale={0.5} className="home-hero-pattern pointer-events-none absolute inset-0 -z-10" />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-0">
          <h1 className="truncate text-lg leading-tight font-semibold">{title}</h1>
          <p className="home-hero-sub text-xs">{hint}</p>
        </div>
        <div className="ms-auto flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full">
          {!!makes.length && (
            <nav aria-label="Make something new" className="flex min-w-0 gap-2 max-sm:w-full max-sm:overflow-x-auto">
              {makes.map((m, i) => (
                <Link key={m.key} href={m.href} data-first={i === 0 || undefined} className="home-hero-button flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[0.8rem] font-medium outline-none">
                  <Plus className="size-3.5" aria-hidden /> {m.label}
                </Link>
              ))}
            </nav>
          )}
          {children}
        </div>
      </div>
    </header>
  );
}
