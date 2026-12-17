import { Flag, Flame, Globe, Snowflake, Sun } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { TEMPERATURE_LABEL, type Checks, type Temperature, temperature } from "@/lib/sales";

const STYLE: Record<Temperature, { icon: typeof Flame; cls: string }> = {
  hot: { icon: Flame, cls: "bg-danger-subtle text-danger-fg" },
  warm: { icon: Sun, cls: "bg-warning-subtle text-warning-fg" },
  cold: { icon: Snowflake, cls: "bg-neutral-subtle text-neutral-fg" },
};

/** Hot / Warm / Cold, always with an icon and a word so it never depends on colour alone. */
export function TempBadge({ checks }: { checks: Checks }) {
  const t = temperature(checks);
  const { icon: Icon, cls } = STYLE[t];
  return (
    <span className="inline-flex items-center gap-1">
      <Badge variant="secondary" className={cls} title="From the genuine-lead checklist on the deal">
        <Icon /> {TEMPERATURE_LABEL[t]}
      </Badge>
      {checks.redFlag && (
        <Badge variant="destructive" title="Someone marked this lead as suspicious">
          <Flag /> Check
        </Badge>
      )}
    </span>
  );
}

/** "Website" on leads that came from the company's own website. */
export function SourceBadge({ source }: { source: string }) {
  if (source !== "Website") return null;
  return (
    <Badge variant="secondary" className="bg-info-subtle text-info-fg" title="Came in through your website">
      <Globe /> Website
    </Badge>
  );
}

/** Two-letter initials for an owner chip. */
export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
