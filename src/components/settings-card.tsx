import { RotateCcw, Save, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

/** The top of an Accounts settings page: its name on the left, its buttons on the right. */
export function SettingsHead({ title, hint, children }: { title: string; hint?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-2">
      <div className="mr-auto grid">
        <h1 className="text-sm font-semibold">{title}</h1>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

/** Reset to default (when the page has standard choices) and Save changes. The page is a form; nothing is saved before Save. */
export function SettingsButtons({ pending, changed, onReset }: { pending: boolean; changed: boolean; onReset?: () => void }) {
  return (
    <>
      {onReset && (
        <Button type="button" size="sm" variant="outline" disabled={pending} title="Puts the standard choices back on this page; press Save changes to keep them" onClick={onReset}>
          <RotateCcw /> Reset to default
        </Button>
      )}
      <Button type="submit" size="sm" pending={pending} disabled={!changed}>
        <Save /> Save changes
      </Button>
    </>
  );
}

export function SettingsCard({ icon: Icon, title, hint, columns = false, children }: { icon: LucideIcon; title: string; hint?: string; /** Two columns on wide screens. */ columns?: boolean; children: React.ReactNode }) {
  return (
    <section className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start rounded-xl border bg-card">
      <div className="grid gap-0.5 border-b px-4 py-2.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <Icon className="size-4 text-muted-foreground" aria-hidden /> {title}
        </h2>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className={`grid min-w-0 gap-x-8 gap-y-4 p-4 ${columns ? "md:grid-cols-2" : "grid-cols-[minmax(0,1fr)]"}`}>{children}</div>
    </section>
  );
}
