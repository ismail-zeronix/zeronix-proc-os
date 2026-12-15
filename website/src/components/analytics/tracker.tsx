"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { activity } from "@/lib/activity";
import { gaEvent, gaPromo, productOnPage } from "@/lib/ga";
import { keepUtm, rememberLanding, rememberTouch, send, session, touchOf, track, utmFromUrl } from "@/lib/track";

/**
 * Page views, time on page and scroll depth, button clicks marked `data-track`, links to other sites, and the chat
 * widget's own events. Mounted once in the root layout; a client-side navigation counts as a new page view.
 * Offer sections and collection lists (marked data-promo) report once each when they come into view, and a click in
 * one remembers it for the order (Website › Campaigns › Results).
 */
export function Tracker() {
  const pathname = usePathname();
  const page = useRef({ path: "", active: 0, visibleSince: 0, scroll: 0, reported: 0 });

  // time on page counts only while the tab is visible; each report carries only the seconds not reported yet, so a
  // tab that is hidden and shown again never counts twice (the dashboards add them up)
  const engaged = () => {
    const p = page.current;
    if (!p.path) return;
    const active = p.active + (p.visibleSince ? Date.now() - p.visibleSince : 0);
    const seconds = Math.round((active - p.reported) / 1000);
    if (seconds < 1) return;
    p.reported += seconds * 1000;
    send([{ type: "engaged", path: p.path, sid: session().sid, value: Math.min(86_400, seconds), scroll: p.scroll }]);
  };

  useEffect(() => {
    if (!pathname) return;
    engaged();
    const { sid, fresh } = session();
    const utm = fresh ? utmFromUrl() : {};
    // a campaign link opened later in the visit (an email, an ad) still tags this session for the GA4 lead events
    const later = fresh ? {} : utmFromUrl();
    if (Object.keys(later).length) keepUtm(later);
    const ref = fresh && !document.referrer.startsWith(location.origin) ? document.referrer : "";
    if (fresh) rememberLanding(pathname, ref, utm);
    page.current = { path: pathname, active: 0, visibleSince: document.visibilityState === "visible" ? Date.now() : 0, scroll: 0, reported: 0 };
    send([{ type: "pageview", path: pathname, sid, ...(ref ? { ref: ref.slice(0, 500) } : {}), ...(Object.keys(utm).length ? { utm } : {}) }]);
    // opening an offer or a collection page is itself a touch
    const landing = /^\/(offers|collections)\/([a-z0-9-]+)$/.exec(pathname);
    if (landing) rememberTouch(touchOf(`${landing[1] === "offers" ? "cp" : "col"}:${landing[2]}`));

    // each marked section once per page view, when at least a third of it has been on screen
    if (typeof IntersectionObserver === "undefined") return;
    const seen = new Set<string>();
    const watched = new WeakSet<Element>();
    const io = new IntersectionObserver(
      (entries) => {
        const views: Record<string, unknown>[] = [];
        for (const e of entries) {
          const promo = (e.target as HTMLElement).dataset.promo;
          if (!e.isIntersecting || !promo || seen.has(promo)) continue;
          seen.add(promo);
          io.unobserve(e.target);
          views.push({ type: "promo_view", path: pathname, sid, target: promo.slice(0, 200) });
          gaPromo("view", promo);
        }
        send(views);
      },
      { threshold: 0.3 },
    );
    // the new page may still be painting after a client-side navigation: look again a little later
    const watch = () => document.querySelectorAll<HTMLElement>("[data-promo]").forEach((el) => {
      if (watched.has(el)) return;
      watched.add(el);
      io.observe(el);
    });
    watch();
    const timers = [setTimeout(watch, 600), setTimeout(watch, 2500)];
    return () => {
      timers.forEach(clearTimeout);
      io.disconnect();
    };
  }, [pathname]);

  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const pct = max > 0 ? Math.min(100, Math.round((window.scrollY / max) * 100)) : 100;
      if (pct > page.current.scroll) page.current.scroll = pct;
    };
    const onVisibility = () => {
      const p = page.current;
      if (document.visibilityState === "hidden") {
        if (p.visibleSince) p.active += Date.now() - p.visibleSince;
        p.visibleSince = 0;
        engaged();
      } else p.visibleSince = Date.now();
    };
    const onClick = (e: MouseEvent) => {
      const el = e.target instanceof Element ? e.target : null;
      const tagged = el?.closest<HTMLElement>("[data-track]");
      const promo = el?.closest<HTMLElement>("[data-promo]")?.dataset.promo;
      if (promo && el?.closest("a[href],button")) {
        // a banner's own mark ("cp:{offer}:{section}:{n}") is more precise than its section's
        const cp = tagged?.dataset.track?.startsWith("cp:") ? tagged.dataset.track : "";
        const target = cp || promo;
        track("promo_click", target);
        rememberTouch(touchOf(target));
        gaPromo("select", target);
        if (cp) return;
      }
      if (tagged?.dataset.track) return track("cta_click", tagged.dataset.track);
      const a = el?.closest<HTMLAnchorElement>("a[href]");
      if (!a) return;
      // GA4 key events: every WhatsApp and phone link on the site, wherever it sits
      if (a.protocol === "tel:") gaEvent("phone_click", { product: a.dataset.product || productOnPage() });
      else if (/(^|\.)wa\.me$|(^|\.)whatsapp\.com$/.test(a.hostname) || a.protocol === "whatsapp:") gaEvent("whatsapp_click", { product: a.dataset.product || productOnPage() });
      if (!/^https?:/.test(a.protocol)) return;
      // every way into the quote form is a call to action, named by where it sits
      if (a.host === location.host && a.pathname === "/quote") return track("cta_click", `quote-${a.closest("header") ? "header" : a.closest("footer") ? "footer" : "page"}`);
      if (a.host && a.host !== location.host) track("outbound", a.host + a.pathname);
    };
    const onChatOpen = () => track("chat_open");
    const onChatLead = () => {
      track("chat_lead");
      gaEvent("generate_lead", { form_name: "chat", product: productOnPage() });
    };
    const onQuote = () => {
      track("quote_submit");
      activity("quote", "Sent a quote request");
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", engaged);
    document.addEventListener("click", onClick, { capture: true });
    window.addEventListener("zeronix-chat:open", onChatOpen);
    window.addEventListener("zeronix-chat:lead", onChatLead);
    window.addEventListener("zx:quote-sent", onQuote);
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", engaged);
      document.removeEventListener("click", onClick, { capture: true });
      window.removeEventListener("zeronix-chat:open", onChatOpen);
      window.removeEventListener("zeronix-chat:lead", onChatLead);
      window.removeEventListener("zx:quote-sent", onQuote);
    };
  }, []);

  return null;
}
