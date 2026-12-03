"use client";

import { BellRing, Home, LayoutGrid, MessagesSquare, Search, ShoppingCart, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useCart } from "@/lib/cart";
import { cn } from "@/lib/utils";

const TABS = [
  { href: "/", label: "Home", icon: Home, match: (p: string) => p === "/" },
  { href: "/products", label: "Shop", icon: LayoutGrid, match: (p: string) => p.startsWith("/products") || p.startsWith("/brands") },
  { href: "/search", label: "Search", icon: Search, match: (p: string) => p.startsWith("/search") },
  { href: "/cart", label: "Cart", icon: ShoppingCart, match: (p: string) => p.startsWith("/cart") },
  { href: "/account", label: "Account", icon: UserRound, match: (p: string) => p.startsWith("/account") },
] as const;

/**
 * The chat in the tab bar (owner 2026-11-29): once the portal's chat widget has loaded (it runs with
 * data-mobile-dock, so it shows no round button or pop-up below 1024px), the Cart tab becomes Chat with the unread
 * count. When the chat would have popped up, the tab rings a bell for a few seconds instead, without opening anything.
 * The cart stays in the header.
 */
/** A soft two-note chime (Web Audio, no file to load); browsers allow it once the visitor has tapped the page. */
function chime() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    [880, 1318.5].forEach((hz, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = hz;
      const t = ctx.currentTime + i * 0.16;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.18, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + 0.5);
    });
    setTimeout(() => void ctx.close(), 1200);
  } catch {
    /* no sound: fine */
  }
}

const WAITING_KEY = "zx-chat-waiting";

function useDockedChat() {
  const [ready, setReady] = useState(false);
  const [unread, setUnread] = useState(0);
  const [ringing, setRinging] = useState(false);
  useEffect(() => {
    let stop = 0;
    let again = 0;
    let rings = 0;
    const ring = (sound: boolean) => {
      setRinging(true);
      if (sound) chime();
      clearTimeout(stop);
      stop = window.setTimeout(() => setRinging(false), 3500);
    };
    // until the chat is opened, the bell swings again every 15 seconds, four times at most (quietly after the first)
    const keepRinging = () => {
      clearInterval(again);
      rings = 0;
      again = window.setInterval(() => {
        if (++rings > 4) return clearInterval(again);
        ring(false);
      }, 15000);
    };
    const onUnread = (e: Event) => {
      const n = Number((e as CustomEvent).detail) || 0;
      setUnread((was) => Math.max(n, n === 0 ? 0 : was));
      if (n > 0) {
        ring(false); // the widget plays its own sound for a reply
        keepRinging();
      } else {
        clearInterval(again);
        sessionStorage.removeItem(WAITING_KEY);
      }
    };
    // the chat would have popped up: a "1" (our welcome message is waiting), a chime and the bell
    const onNudge = () => {
      sessionStorage.setItem(WAITING_KEY, "1");
      setUnread((n) => Math.max(n, 1));
      ring(true);
      keepRinging();
    };
    // the portal declined to chat with this browser (bot, or blocked by sales): the tab goes back to Cart
    const onUnavailable = () => {
      setReady(false);
      setUnread(0);
      setRinging(false);
      clearInterval(again);
      sessionStorage.removeItem(WAITING_KEY);
    };
    window.addEventListener("zeronix-chat:unavailable", onUnavailable);
    // an admin let them back in (Chat › Website › Blocked): the Chat tab returns
    const onAvailable = () => setReady(true);
    window.addEventListener("zeronix-chat:available", onAvailable);
    const poll = window.setInterval(() => {
      if (!window.ZeronixChat) return;
      if (window.ZeronixChat.available?.() === false) return clearInterval(poll);
      setReady(true);
      const waiting = sessionStorage.getItem(WAITING_KEY) ? 1 : 0;
      setUnread(Math.max(window.ZeronixChat.unread?.() ?? 0, waiting));
      clearInterval(poll);
    }, 1000);
    window.addEventListener("zeronix-chat:unread", onUnread);
    window.addEventListener("zeronix-chat:nudge", onNudge);
    return () => {
      clearInterval(poll);
      clearInterval(again);
      clearTimeout(stop);
      window.removeEventListener("zeronix-chat:unread", onUnread);
      window.removeEventListener("zeronix-chat:nudge", onNudge);
      window.removeEventListener("zeronix-chat:unavailable", onUnavailable);
      window.removeEventListener("zeronix-chat:available", onAvailable);
    };
  }, []);
  return {
    ready,
    unread,
    ringing,
    open: () => {
      setRinging(false);
      setUnread(0);
      sessionStorage.removeItem(WAITING_KEY);
      window.ZeronixChat?.open({ context: { page: location.pathname, from: "tab-bar" } });
    },
  };
}

/** Pages with their own bottom action or a form to finish: a product page (buy bar), checkout and the quote form. */
const NO_TABS = (p: string) => /^\/products\/[^/]+\/[^/]+/.test(p) || p.startsWith("/checkout") || p.startsWith("/quote");

/**
 * Phone and tablet tab bar (the site installs as a PWA): a floating rounded bar above the home-indicator safe area.
 * The active tab gets a soft green pill behind its icon; the cart tab carries the item count. It slides away while
 * the visitor scrolls down (more room to read) and comes back on the first scroll up. Hidden where a page has its own
 * bottom action (see NO_TABS).
 */
export function BottomBar() {
  const pathname = usePathname() || "/";
  const n = useCart().reduce((s, i) => s + i.qty, 0);
  const chat = useDockedChat();
  const [tucked, setTucked] = useState(false);
  // the bar slides back into view while the chat bell rings
  if (chat.ringing && tucked) setTucked(false);

  // a new page always starts with the bar showing (set during render, React's pattern for state that follows a prop)
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    setTucked(false);
  }

  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const y = window.scrollY;
        const d = y - last;
        if (Math.abs(d) < 8) return; // ignore jitter
        setTucked(d > 0 && y > 120);
        last = y;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  if (NO_TABS(pathname)) return null;
  return (
    <nav
      aria-label="App"
      className={cn(
        "fixed inset-x-3 bottom-[calc(0.5rem+env(safe-area-inset-bottom))] z-40 mx-auto max-w-md rounded-2xl bg-white/90 shadow-[0_8px_28px_-8px_rgb(27_7_92/0.28)] ring-1 ring-line backdrop-blur-xl transition-transform duration-300 ease-out lg:hidden",
        tucked && "translate-y-[calc(100%+1rem+env(safe-area-inset-bottom))]",
      )}
    >
      <ul className="grid h-16 grid-cols-5 px-1">
        {TABS.map((t) => {
          if (t.href === "/cart" && chat.ready) {
            const Icon = chat.ringing ? BellRing : MessagesSquare;
            return (
              <li key="chat">
                <button type="button" onClick={chat.open} data-track="tab-chat" aria-label={chat.unread ? `Chat, ${chat.unread} new` : "Chat with sales"} className="flex h-full w-full flex-col items-center justify-center gap-0.5 text-[0.625rem] font-medium text-muted-ink active:text-ink">
                  <span className={cn("relative grid h-7 w-12 place-items-center rounded-full transition-colors duration-200", chat.ringing && "bg-surface text-brand-900")}>
                    <Icon className={cn("size-5", chat.ringing && "motion-safe:animate-[bell-ring_1.1s_ease-in-out_3]")} strokeWidth={1.75} />
                    {chat.unread > 0 ? (
                      <span className="absolute -top-1 right-1.5 grid min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[0.5625rem] leading-4 font-semibold text-white ring-2 ring-panel">{chat.unread}</span>
                    ) : (
                      chat.ringing && <span className="absolute top-0 right-2.5 size-2 rounded-full bg-highlight ring-2 ring-brand-900 motion-safe:animate-ping" />
                    )}
                  </span>
                  <span className={cn(chat.ringing && "font-semibold text-brand-900")}>Chat</span>
                </button>
              </li>
            );
          }
          const on = t.match(pathname);
          const Icon = t.icon;
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={cn("flex h-full flex-col items-center justify-center gap-0.5 text-[0.625rem] font-medium transition-colors", on ? "text-brand-900" : "text-muted-ink active:text-ink")}
              >
                <span className={cn("relative grid h-7 w-12 place-items-center rounded-full transition-colors duration-200", on && "bg-surface")}>
                  <Icon className="size-5" strokeWidth={on ? 2.25 : 1.75} />
                  {t.href === "/cart" && n > 0 && (
                    <span className="absolute -top-1 right-1.5 grid min-w-4 place-items-center rounded-full bg-brand-900 px-1 text-[0.5625rem] leading-4 font-semibold text-on-brand ring-2 ring-panel">{n}</span>
                  )}
                </span>
                <span className={cn(on && "font-semibold")}>{t.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
