export type Tone = "success" | "danger" | "warning" | "info" | "pending" | "neutral";

const TONES: Record<Tone, { box: string; dot: string }> = {
  success: { box: "bg-success-subtle text-success-fg", dot: "bg-success" },
  danger: { box: "bg-danger-subtle text-danger-fg", dot: "bg-danger" },
  warning: { box: "bg-warning-subtle text-warning-fg", dot: "bg-warning" },
  info: { box: "bg-info-subtle text-info-fg", dot: "bg-info" },
  pending: { box: "bg-pending-subtle text-pending-fg", dot: "bg-pending" },
  neutral: { box: "bg-neutral-subtle text-neutral-fg", dot: "bg-neutral-fg" },
};

/** The state of a document or a company: a word with a dot, so it never depends on colour alone. */
export function StatusPill({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  const t = TONES[tone];
  return (
    <span className={`inline-flex h-5 w-fit items-center gap-1.5 rounded-full px-2 text-xs font-medium whitespace-nowrap ${t.box}`}>
      <span className={`size-1.5 rounded-full ${t.dot}`} aria-hidden />
      {children}
    </span>
  );
}
