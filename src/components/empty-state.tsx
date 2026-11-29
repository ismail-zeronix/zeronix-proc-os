import type { ReactNode } from "react";
import { BlockGrid } from "@/components/brand/graphics";

/**
 * A list or panel with nothing in it yet: a small brand graphic, one line saying what will appear here, and the one
 * action that fills it. Compact on purpose (lists stay dense); `compact` drops the graphic for small cards.
 */
export function EmptyState({
  title,
  hint,
  action,
  graphic,
  compact,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  graphic?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`flex flex-col items-center justify-center text-center ${compact ? "gap-1 py-6" : "gap-2 py-10"}`}>
      {!compact && <div className="mb-1 w-24 text-primary/70">{graphic ?? <BlockGrid cols={4} rows={3} className="w-full" />}</div>}
      <p className="text-sm font-medium text-heading">{title}</p>
      {hint && <p className="max-w-sm text-xs text-muted-foreground">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
