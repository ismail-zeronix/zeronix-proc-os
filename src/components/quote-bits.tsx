import { CheckCircle2, Clock, FileEdit, Send, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { quoteStatusLabel } from "@/lib/quotation";

const STYLE: Record<string, { icon: typeof Send; cls: string }> = {
  draft: { icon: FileEdit, cls: "bg-neutral-subtle text-neutral-fg" },
  sent: { icon: Send, cls: "bg-info-subtle text-info-fg" },
  accepted: { icon: CheckCircle2, cls: "bg-success-subtle text-success-fg" },
  rejected: { icon: XCircle, cls: "bg-danger-subtle text-danger-fg" },
  expired: { icon: Clock, cls: "bg-warning-subtle text-warning-fg" },
};

/** Draft / Sent / Accepted / Rejected / Expired, always an icon and a word. */
export function QuoteStatusBadge({ status }: { status: string }) {
  const { icon: Icon, cls } = STYLE[status] ?? STYLE.draft;
  return (
    <Badge variant="secondary" className={cls}>
      <Icon /> {quoteStatusLabel(status)}
    </Badge>
  );
}
