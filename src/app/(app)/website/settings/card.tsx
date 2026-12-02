import { sectionByKey } from "@/lib/settings/registry";

/**
 * One Website settings page: its title and hint from the settings registry (the same words as the menu beside it), an
 * optional status on the right, and the form. `wide` for pages with a table.
 */
export function SettingsCard({ section, status, wide, children }: { section: string; status?: React.ReactNode; wide?: boolean; children: React.ReactNode }) {
  const s = sectionByKey(section);
  return (
    <section className={`grid gap-3 rounded-xl border bg-card p-4 ${wide ? "max-w-5xl" : "max-w-3xl"}`}>
      <div className="flex flex-wrap items-start justify-between gap-2 border-b pb-3">
        <div className="grid gap-0.5">
          <h1 className="text-sm font-semibold">{s.label}</h1>
          <p className="text-xs text-muted-foreground">{s.hint}</p>
        </div>
        {status}
      </div>
      {children}
    </section>
  );
}

/** A small coloured state next to the title ("Connected", "Test mode"). */
export function StatusPill({ tone, children }: { tone: "ok" | "warn" | "off"; children: React.ReactNode }) {
  const cls = tone === "ok" ? "bg-emerald-50 text-emerald-700 ring-emerald-600/20" : tone === "warn" ? "bg-amber-50 text-amber-800 ring-amber-600/20" : "bg-muted text-muted-foreground ring-border";
  return <span className={`inline-flex h-6 items-center rounded-full px-2 text-xs font-medium ring-1 ring-inset ${cls}`}>{children}</span>;
}
