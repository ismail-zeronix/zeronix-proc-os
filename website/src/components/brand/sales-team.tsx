import { Mail, Megaphone, MessageCircle, Phone } from "lucide-react";
import { ChatNowButton } from "@/components/quote/chat-now";
import { SALES_TEAM, WHATSAPP_CHANNEL, digits, type SalesPerson } from "@/lib/sales-team";
import { cn } from "@/lib/utils";

/**
 * The sales team as cards (initials avatar in the brand purple with the logo's lime corner, title, what they handle,
 * phone, email and a WhatsApp button that greets them by name). Used on /wholesale, /about and /contact.
 */
export function SalesTeam({
  title = "Talk to our sales team",
  lead = "Each buyer gets one person who knows their market. Message the right specialist directly, or start a live chat and we route you.",
  message = "I'd like a price.",
  className,
}: {
  title?: string;
  lead?: string;
  /** The rest of the WhatsApp greeting after "Hi <name>, ". */
  message?: string;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-4", className)}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="grid max-w-2xl gap-1.5">
          <h2 className="text-h2">{title}</h2>
          <p className="text-sm text-muted-ink">{lead}</p>
        </div>
        <ChatNowButton message={`Hi, ${message}`} context={{ team: "sales" }} className="w-fit shrink-0" />
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {SALES_TEAM.map((p) => (
          <SalesCard key={p.name} person={p} message={message} />
        ))}
      </ul>
    </div>
  );
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

function SalesCard({ person: p, message }: { person: SalesPerson; message: string }) {
  const num = digits(p.phone);
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4">
      <div className="flex items-center gap-3">
        <span aria-hidden className="relative grid size-12 shrink-0 place-items-center rounded-full bg-band font-heading text-base font-bold text-white ring-2 ring-surface">
          {initials(p.name)}
          <span className="absolute -right-0.5 -bottom-0.5 size-3.5 rounded-[4px] bg-highlight ring-2 ring-panel" />
        </span>
        <span className="grid min-w-0">
          <span className="truncate font-semibold text-ink">{p.name}</span>
          <span className="text-xs leading-snug text-muted-ink">{p.role}</span>
        </span>
      </div>
      <ul aria-label={`${p.name} handles`} className="flex flex-wrap gap-1">
        {p.handles.map((h) => (
          <li key={h} className="rounded-md bg-surface px-2 py-0.5 text-[0.6875rem] font-medium text-brand-900">
            {h}
          </li>
        ))}
      </ul>
      <div className="mt-auto grid gap-1.5 border-t border-line pt-3 text-sm">
        {p.phone && (
          <a href={`tel:+${num}`} className="flex items-center gap-2 text-ink hover:text-brand-900">
            <Phone className="size-3.5 shrink-0 text-brand-700" /> {p.phone}
          </a>
        )}
        {p.email && (
          <a href={`mailto:${p.email}`} className="flex min-w-0 items-center gap-2 text-ink hover:text-brand-900">
            <Mail className="size-3.5 shrink-0 text-brand-700" /> <span className="truncate">{p.email}</span>
          </a>
        )}
        {num && (
          <a
            href={`https://wa.me/${num}?text=${encodeURIComponent(`Hi ${p.short}, ${message}`)}`}
            target="_blank"
            rel="noreferrer"
            className="mt-1 inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-brand-900 text-[0.8125rem] font-semibold text-on-brand transition-colors hover:bg-brand-800"
          >
            <MessageCircle className="size-3.5" /> WhatsApp {p.short}
          </a>
        )}
      </div>
    </li>
  );
}

/** "Join our WhatsApp Channel for daily stock updates": a purple band with the Follow button. */
export function ChannelBand({ href = WHATSAPP_CHANNEL, className }: { href?: string; className?: string }) {
  if (!href) return null;
  return (
    <div className={cn("mark-corner flex flex-col gap-3 rounded-xl bg-band px-4 py-4 text-white sm:flex-row sm:items-center sm:justify-between sm:px-7 sm:py-5", className)}>
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/10 text-highlight">
          <Megaphone className="size-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-base font-semibold sm:text-xl">Join our WhatsApp Channel for daily stock updates</h2>
          <p className="mt-0.5 text-sm text-white/80">New arrivals, wholesale offers and price drops, straight to your phone. Free, and you can leave any time.</p>
        </div>
      </div>
      <a
        href={href}
        target="_blank"
        rel="noreferrer"
        data-track="whatsapp-channel"
        className="inline-flex h-10 shrink-0 items-center justify-center gap-2 self-start rounded-lg bg-band-btn px-4 text-sm font-semibold text-band-btn-ink transition-colors hover:bg-band-btn-hover sm:h-11 sm:self-auto sm:px-5"
      >
        <MessageCircle className="size-4" /> Join the channel
      </a>
    </div>
  );
}
