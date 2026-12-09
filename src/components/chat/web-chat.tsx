"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Ban, Building2, ChevronDown, ClipboardList, ClipboardX, Globe, Handshake, Info, Mail, Phone, Search, SendHorizontal, SlidersHorizontal, SquareArrowOutUpRight, Star, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  acceptWebChat,
  blockWebVisitor,
  closeWebChat,
  markWebChatRead,
  saveWebLead,
  sendWebMessage,
  setWebFormOff,
  setWebFormStyle,
  setWebRing,
  unblockWebVisitor,
} from "@/app/(app)/chat/web-actions";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { UserAvatar } from "@/components/user-avatar";
import { dubaiToday, TZ } from "@/lib/dates";
import { looksLikeEmail } from "@/lib/webchat/qualify";
import { pageTopic, QUICK_EMOJIS, quickReplies, type QuickReply } from "@/lib/webchat/replies";
import { MAX_WEB_BODY, pathOf, visitorLabel, type WebChatSummary, type WebHeat, type WebListFilter } from "@/lib/webchat/types";
import { useChatStore } from "./chat-store";
import { timeOf, type Me } from "./message-row";
import { PanelHeader } from "./panel-bits";
import { WebCartCard } from "./web-cart-card";
import { addWebMessage, setReadingWeb, useWebChats, useWebFilters, useWebPage, useWebThread, useWebTyping, webKeys } from "./web-data";
import { errorText } from "@/lib/user-error";

/** Waiting chats, then live ones, then ended: how the Website tab groups them. */
const GROUPS = [
  { key: "waiting", label: "Waiting" },
  { key: "active", label: "Live" },
  { key: "closed", label: "Ended (last 7 days)" },
] as const;

/** Badge on the Website tab: visitors waiting, plus unread lines on my chats. */
export function webBadge(chats: WebChatSummary[]): number {
  return chats.reduce((n, c) => n + (c.status === "waiting" && (c.online || c.lead || c.partial?.email || c.partial?.phone) ? 1 : 0) + c.unread, 0);
}

function StatusDot({ c }: { c: WebChatSummary }) {
  if (c.status === "closed") return null;
  return (
    <span
      className={`absolute right-0 bottom-0 size-2.5 rounded-full ring-2 ring-popover ${c.online ? "bg-emerald-500" : "bg-muted-foreground/40"}`}
      title={c.online ? "On the website now" : "Left the website"}
    />
  );
}

/**
 * The Website tab of the chat: one row per visitor. In the chat popup it is the live list (the last week); on the Chat
 * app's page (`searchable`) it is the full list, searched and filtered on the server, a page at a time.
 */
export function WebChatList({ me, onOpen, selectedId, searchable = false }: { me: Me; onOpen?: (id: number) => void; selectedId?: number | null; searchable?: boolean }) {
  const web = useWebChats();
  const show = useChatStore((s) => s.show);
  const open = onOpen ?? ((id: number) => show({ kind: "web", id }));
  if (searchable) return <WebChatPageList me={me} onOpen={open} selectedId={selectedId} />;

  if (web.isPending) return <p className="py-8 text-center text-xs text-muted-foreground">Loading…</p>;
  if (web.error) return <p className="py-8 text-center text-xs text-destructive">{errorText(web.error)}</p>;
  const chats = web.data?.chats ?? [];
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      {!chats.length && <EmptyList filtered={false} />}
      <ChatGroups chats={chats} me={me} onOpen={open} selectedId={selectedId} />
    </div>
  );
}

function EmptyList({ filtered }: { filtered: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
      <Globe className="size-8 text-muted-foreground" />
      <p className="text-sm text-muted-foreground">
        {filtered ? "No website chats match." : "No visitors right now. When someone opens www.zeronix.ae, they show up here and the portal rings."}
      </p>
    </div>
  );
}

const DETAILS_LABEL: Record<NonNullable<WebListFilter["details"]>, string> = {
  form: "Sent the form",
  partial: "Left email or phone only",
  free: "Chatting without the form",
  none: "No details (incl. only browsing)",
};

const selectClass = "h-8 w-full rounded-md border border-input bg-transparent px-1.5 text-xs text-foreground";

/** The Chat app's full Website list: search, status tabs, filters, and 50 rows at a time. */
function WebChatPageList({ me, onOpen, selectedId }: { me: Me; onOpen: (id: number) => void; selectedId?: number | null }) {
  const web = useWebChats();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [search, setSearch] = useState("");
  const [f, setF] = useState<WebListFilter>({});
  const [filtersOpen, setFiltersOpen] = useState(false);
  // the search goes to the server a moment after typing stops
  useEffect(() => {
    const t = setTimeout(() => setSearch(q.trim()), 300);
    return () => clearTimeout(t);
  }, [q]);
  const filter = { ...f, q: search || undefined };
  const page = useWebPage(filter);
  const filters = useWebFilters();
  const facets = filters.data?.facets;
  const blocks = filters.data?.blocks ?? [];
  const seen = new Set<number>();
  // a row can move between pages while new chats arrive: show it once
  const chats = (page.data?.pages ?? []).flatMap((p) => p.chats).filter((c) => !seen.has(c.id) && !!seen.add(c.id));
  const set = (patch: Partial<WebListFilter>) => setF((old) => ({ ...old, ...patch }));
  const active = (["site", "place", "details", "agent", "rated", "returning", "blocked"] as const).filter((k) => f[k] !== undefined && f[k] !== false).length;

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="sticky top-0 z-2 grid gap-1.5 border-b bg-card p-2">
        <div className="flex gap-1.5">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, company, place, page, IP"
              aria-label="Search website chats"
              className="h-8 w-full rounded-lg border border-input bg-transparent pr-2 pl-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
            />
          </div>
          <Popover open={filtersOpen} onOpenChange={setFiltersOpen}>
            <PopoverTrigger render={<Button variant={active ? "secondary" : "outline"} size="sm" aria-label="Filters" title="Filters" />}>
              <SlidersHorizontal />
              {active > 0 && <span className="text-xs font-semibold tabular-nums">{active}</span>}
            </PopoverTrigger>
            <PopoverContent align="end" className="w-72 text-xs">
              <label className="grid gap-1">
                Website
                <select value={f.site ?? ""} onChange={(e) => set({ site: e.target.value || undefined })} className={selectClass}>
                  <option value="">All websites</option>
                  {facets?.sites.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.value} ({s.n})
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1">
                Location
                <select value={f.place ?? ""} onChange={(e) => set({ place: e.target.value || undefined })} className={selectClass}>
                  <option value="">Anywhere</option>
                  {facets?.places.map((p) => (
                    <optgroup key={p.value} label={p.label}>
                      <option value={p.value}>
                        All of {p.label.replace(/^\S+\s/, "")} ({p.n})
                      </option>
                      {p.cities.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label} ({c.n})
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              <label className="grid gap-1">
                Details
                <select value={f.details ?? ""} onChange={(e) => set({ details: (e.target.value || undefined) as WebListFilter["details"] })} className={selectClass}>
                  <option value="">Any</option>
                  {Object.entries(DETAILS_LABEL).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                <label className="grid gap-1">
                  Agent
                  <select value={f.agent ?? ""} onChange={(e) => set({ agent: Number(e.target.value) || undefined })} className={selectClass}>
                    <option value="">Anyone</option>
                    {facets?.agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name.split(" ")[0]} ({a.n})
                      </option>
                    ))}
                  </select>
                </label>
                <label className="grid gap-1">
                  Rating
                  <select value={f.rated ?? ""} onChange={(e) => set({ rated: (e.target.value || undefined) as WebListFilter["rated"] })} className={selectClass}>
                    <option value="">Any</option>
                    <option value="any">Rated</option>
                    <option value="good">4-5 stars</option>
                    <option value="bad">1-3 stars</option>
                  </select>
                </label>
              </div>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={!!f.returning} onChange={(e) => set({ returning: e.target.checked || undefined })} />
                Returning visitors only
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={!!f.blocked} onChange={(e) => set({ blocked: e.target.checked || undefined })} />
                Blocked visitors only
              </label>
              {active > 0 && (
                <Button size="sm" variant="ghost" onClick={() => setF({})}>
                  Clear filters
                </Button>
              )}
            </PopoverContent>
          </Popover>
        </div>
        <div className="flex gap-1" role="tablist" aria-label="Show">
          {(
            [
              [undefined, "All"],
              ["waiting", "Waiting"],
              ["active", "Live"],
              ["closed", "Ended"],
            ] as const
          ).map(([k, label]) => (
            <button
              key={label}
              type="button"
              role="tab"
              aria-selected={f.status === k}
              onClick={() => set({ status: k })}
              className={`h-7 rounded-md px-2 text-xs ${f.status === k ? "bg-muted font-semibold" : "text-muted-foreground hover:bg-muted/60"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {page.isPending ? (
        <p className="py-8 text-center text-xs text-muted-foreground">Loading…</p>
      ) : page.error ? (
        <p className="py-8 text-center text-xs text-destructive">{errorText(page.error)}</p>
      ) : (
        <>
          {!chats.length && <EmptyList filtered={!!search || active > 0 || !!f.status} />}
          <ChatGroups chats={chats} me={me} onOpen={onOpen} selectedId={selectedId} />
          {page.hasNextPage && (
            <div className="p-2">
              <Button size="sm" variant="outline" className="w-full" disabled={page.isFetchingNextPage} onClick={() => void page.fetchNextPage()}>
                {page.isFetchingNextPage ? "Loading…" : "Show more"}
              </Button>
            </div>
          )}
        </>
      )}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-3 py-2 text-xs text-muted-foreground">
        {me.isAdmin && web.data && (
          <label className="flex items-center gap-2">
            Ring for
            <select
              value={web.data.ring}
              onChange={async (e) => {
                try {
                  await setWebRing(e.target.value as "visitors" | "leads");
                  await qc.invalidateQueries({ queryKey: webKeys.list, exact: true });
                } catch (err) {
                  toast.error(errorText(err));
                }
              }}
              className="h-7 rounded-md border border-input bg-transparent px-1.5 text-xs text-foreground"
            >
              <option value="visitors">every visitor on the site</option>
              <option value="leads">visitors who send the form</option>
            </select>
          </label>
        )}
        {me.isAdmin && web.data && (
          <label className="flex items-center gap-2" title="How the website chat asks for name, email, phone and company before connecting">
            Ask details
            <select
              value={web.data.formStyle ?? "steps"}
              onChange={async (e) => {
                try {
                  await setWebFormStyle(e.target.value as "steps" | "form");
                  await qc.invalidateQueries({ queryKey: webKeys.list, exact: true });
                  toast.success("Saved. New visitors see it on their next page.");
                } catch (err) {
                  toast.error(errorText(err));
                }
              }}
              className="h-7 rounded-md border border-input bg-transparent px-1.5 text-xs text-foreground"
            >
              <option value="steps">one question at a time</option>
              <option value="form">as one form</option>
            </select>
          </label>
        )}
        {blocks.length > 0 && <BlockList blocks={blocks} />}
      </div>
    </div>
  );
}

/** "Blocked (3)": the IPs and browsers the chat no longer opens for, each with Unblock. */
function BlockList({ blocks }: { blocks: NonNullable<ReturnType<typeof useWebFilters>["data"]>["blocks"] }) {
  const qc = useQueryClient();
  // a refused visitor still on the site re-checks every 3 minutes for 45 minutes: Unblock then opens their chat
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const recent = (b: (typeof blocks)[number]) => !!b.lastHitAt && now - new Date(b.lastHitAt).getTime() < 45 * 60_000;
  const today = blocks.filter((b) => b.lastHitAt && now -new Date(b.lastHitAt).getTime() < 24 * 3600_000).length;
  return (
    <Popover>
      <PopoverTrigger render={<button type="button" className="flex items-center gap-1 hover:text-foreground hover:underline" />}>
        <Ban className="size-3.5" /> Blocked ({blocks.length})
        {today > 0 && <span className="rounded-full bg-amber-500/15 px-1.5 text-amber-700 dark:text-amber-400">{today} tried today</span>}
      </PopoverTrigger>
      <PopoverContent align="start" side="top" className="max-h-80 w-80 overflow-y-auto text-xs">
        <p className="text-sm font-semibold">Blocked visitors</p>
        <ul className="grid gap-1.5">
          {blocks.map((b) => (
            <li key={b.id} className="flex items-start gap-2 rounded-md bg-muted/50 px-2 py-1.5">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{b.ip ? <span className="font-mono">{b.ip}</span> : "One browser"}{b.chatId ? ` · chat #${b.chatId}` : ""}</p>
                <p className="text-muted-foreground">
                  {[b.reason, b.by && `by ${b.by.split(" ")[0]}`, shortTime(b.at)].filter(Boolean).join(" · ")}
                </p>
                {b.hits > 0 && b.lastHitAt && (
                  <p className={recent(b) ? "font-medium text-amber-700 dark:text-amber-400" : "text-muted-foreground"} title="Visits where the chat stayed hidden because of this block">
                    Tried {b.hits}× · last {shortTime(b.lastHitAt)}
                    {b.lastDevice && ` · ${b.lastDevice}`}
                    {b.lastPage && ` · ${b.lastPage}`}
                  </p>
                )}
              </div>
              <Button
                size="xs"
                variant="outline"
                onClick={async () => {
                  try {
                    await unblockWebVisitor(b.id);
                    await Promise.all([qc.invalidateQueries({ queryKey: webKeys.filters }), qc.invalidateQueries({ queryKey: webKeys.page }), qc.invalidateQueries({ queryKey: webKeys.list, exact: true })]);
                    toast.success(recent(b) ? "Unblocked. If they are still on the site, their chat comes back within 3 minutes, and opens if they tapped Chat." : "Unblocked.");
                  } catch (e) {
                    toast.error(errorText(e));
                  }
                }}
                title={recent(b) ? "They tried in the last 45 minutes: their page re-checks every 3 minutes and the chat opens for them" : undefined}
              >
                {recent(b) ? "Unblock & let in" : "Unblock"}
              </Button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

/** The rows, grouped Waiting / Live / Ended. */
function ChatGroups({ chats, me, onOpen, selectedId }: { chats: WebChatSummary[]; me: Me; onOpen: (id: number) => void; selectedId?: number | null }) {
  return (
    <>
      {GROUPS.map((g) => {
        const rows = chats.filter((c) => c.status === g.key);
        if (!rows.length) return null;
        return (
          <section key={g.key}>
            <h3 className="z-1 bg-popover/95 px-3 pt-2 pb-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase backdrop-blur">
              {g.label} · {rows.length}
            </h3>
            <ul>
              {rows.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(c.id)}
                    aria-current={selectedId === c.id || undefined}
                    className={`flex w-full items-center gap-2.5 px-3 py-2 text-left hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:outline-none ${selectedId === c.id ? "bg-muted" : ""}`}
                  >
                    <span className="relative shrink-0">
                      {c.lead || c.partial?.name ? (
                        <UserAvatar name={c.lead?.name ?? c.partial?.name ?? ""} size={34} />
                      ) : (
                        <span className="flex size-8.5 items-center justify-center rounded-full bg-muted text-muted-foreground">
                          <Globe className="size-4" />
                        </span>
                      )}
                      <StatusDot c={c} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2">
                        <span className={`flex-1 truncate text-sm ${c.unread ? "font-semibold" : "font-medium"}`}>{visitorLabel(c)}</span>
                        <span className="shrink-0 text-[11px] text-muted-foreground">{shortTime(c.lastMessageAt ?? c.createdAt)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={`flex-1 truncate text-xs ${c.unread ? "text-foreground" : "text-muted-foreground"}`}>
                          {c.status === "active" && c.agent ? <span className="text-muted-foreground">{c.agent.id === me.id ? "You" : c.agent.name.split(" ")[0]} · </span> : null}
                          {c.lastPreview || (c.lead ? "Sent the form" : c.partial ? "Left contact details, did not send the form" : `Browsing ${pathOf(c.pageUrl)}`)}
                        </span>
                        {c.unread > 0 && (
                          <span className="flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">{c.unread}</span>
                        )}
                        {c.dealId && <Handshake className="size-3.5 shrink-0 text-muted-foreground" aria-label="Saved to leads" />}
                        {c.rating != null && <Stars value={c.rating} small />}
                      </div>
                      {/* place and tags on their own line, so the tags never squeeze out the line above */}
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-muted-foreground empty:hidden">
                        {c.place && <span>{c.place}</span>}
                        {c.visits > 1 && <span className="font-medium text-teal-700 dark:text-teal-400">Returning · visit {c.visits}</span>}
                        {c.status === "waiting" && c.online && <span className="rounded-full bg-emerald-500/15 px-1.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">Waiting</span>}
                        {c.partial && (c.partial.email || c.partial.phone) && (
                          <span className="rounded-full bg-amber-500/15 px-1.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300" title="Typed contact details but did not send the form">
                            Partial
                          </span>
                        )}
                        {c.formOff && !c.lead && (
                          <span className="rounded-full bg-teal-500/15 px-1.5 text-[10px] font-semibold text-teal-800 dark:text-teal-300" title="Chatting without the form">
                            No form
                          </span>
                        )}
                        {c.blocked && <span className="rounded-full bg-red-500/10 px-1.5 text-[10px] font-semibold text-red-700 dark:text-red-400">Blocked</span>}
                        <HeatPill heat={c.heat} hideCold />
                        {c.site && c.site !== "zeronix.ae" && <span className="rounded-full bg-lime-500/15 px-1.5 text-[10px] font-semibold text-lime-800 dark:text-lime-300">{c.site}</span>}
                      </div>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

/** One website chat: who the visitor is, the lines, and Accept / reply / End. */
export function WebConversation({
  id,
  me,
  detailsBeside = false,
  onBack,
  onDetails,
}: {
  id: number;
  me: Me;
  detailsBeside?: boolean;
  onBack?: () => void;
  /** Opens the visitor details (a drawer where they are not beside the chat). */
  onDetails?: () => void;
}) {
  const web = useWebChats();
  const thread = useWebThread(id);
  const show = useChatStore((s) => s.show);
  const qc = useQueryClient();
  // the live list holds the last week; an older chat opened from the full list comes with its own row
  const chat = web.data?.chats.find((c) => c.id === id) ?? thread.data?.summary ?? undefined;
  const [text, setText] = useState("");
  // the next send also offers the visitor the details card ("Ask their details")
  const [askDetails, setAskDetails] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  const [ending, setEnding] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const typingUntil = useWebTyping((s) => s.until[id] ?? 0);
  // their message box, live as they type (before Enter), else what they left in it
  const liveText = useWebTyping((s) => s.text[id]);
  const draft = (liveText ?? thread.data?.info.draft ?? "").trim();
  const [now, setNow] = useState(() => Date.now());
  const back = onBack ?? (() => show({ kind: "list" }));
  const mine = chat?.status === "active" && chat.agent?.id === me.id;
  const messages = thread.data?.messages ?? [];
  const lastId = messages.at(-1)?.id ?? 0;

  useEffect(() => {
    setReadingWeb(id);
    return () => setReadingWeb(null);
  }, [id]);

  // seen: my unread count clears
  useEffect(() => {
    if (!mine || !lastId || !chat?.unread) return;
    void markWebChatRead(id, lastId).then(() => qc.invalidateQueries({ queryKey: webKeys.list, exact: true }));
  }, [mine, lastId, id, chat?.unread, qc]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  // keep the live text in view while they type, unless the agent has scrolled up to read
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && draft && el.scrollHeight - el.scrollTop - el.clientHeight < 120) el.scrollTop = el.scrollHeight;
  }, [draft]);

  useEffect(() => {
    if (typingUntil <= Date.now()) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [typingUntil]);

  if (!chat) {
    return (
      <>
        <PanelHeader title="Website chat" onBack={back} />
        <p className="py-8 text-center text-xs text-muted-foreground">{web.isFetching ? "Loading…" : "This visitor left without sending the form."}</p>
      </>
    );
  }

  // the sent form, or what they typed into it before leaving
  const contact = chat.lead ?? chat.partial;
  const who = (chat.lead?.name || chat.partial?.name || "Visitor").split(" ")[0];
  const typingNow = typingUntil > now;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      await qc.invalidateQueries({ queryKey: webKeys.list, exact: true });
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    const body = text.trim();
    if (!body) return;
    if (body.length > MAX_WEB_BODY) return void toast.error(`Keep a message under ${MAX_WEB_BODY} characters.`);
    const ask = askDetails && canAsk;
    setText("");
    setAskDetails(false);
    try {
      addWebMessage(qc, await sendWebMessage(id, body, ask));
    } catch (e) {
      setText(body);
      setAskDetails(ask);
      toast.error(errorText(e));
    }
  };

  // the form switch: before the details are in, by the agent on the chat or anyone while it waits
  const canToggleForm = !chat.lead && (chat.status === "waiting" || mine);
  // chatting without the form and no details yet: the agent can offer the details card
  const canAsk = chat.formOff && !chat.lead;

  /** A chip: its text goes into the reply box (after what is there), ready to edit or send. */
  const pickReply = (r: QuickReply) => {
    setText((t) => (t.trim() ? `${t.trimEnd()}\n${r.text}` : r.text));
    if (r.askDetails) setAskDetails(true);
    requestAnimationFrame(() => {
      const el = box.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  };

  /** An emoji goes in where the cursor is. */
  const addEmoji = (emoji: string) => {
    const el = box.current;
    const at = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? at;
    setText(text.slice(0, at) + emoji + text.slice(end));
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      el.setSelectionRange(at + emoji.length, at + emoji.length);
    });
  };

  return (
    <>
      <PanelHeader onBack={back}>
        <span className="relative shrink-0">
          {chat.lead ? <UserAvatar name={chat.lead.name} size={28} /> : <Globe className="m-1 size-5 text-muted-foreground" />}
          <StatusDot c={chat} />
        </span>
        <div className="min-w-0 flex-1 leading-tight">
          <p className="truncate text-sm font-medium">{visitorLabel(chat)}</p>
          <p className="truncate text-[11px] text-muted-foreground">
            {chat.status === "closed"
              ? "Ended"
              : chat.status === "waiting"
                ? chat.online
                  ? "Waiting for someone to accept"
                  : `Left the site · waiting for a reply${contact?.email ? " by email" : contact?.phone ? " by phone" : ""}`
                : `${mine ? "You are" : `${chat.agent?.name ?? "Someone"} is`} on this chat${chat.online ? "" : " · visitor left the site"}`}
          </p>
        </div>
        {onDetails && (
          <Button variant="ghost" size="icon-sm" className="xl:hidden" onClick={onDetails} aria-label="Visitor details" title="Visitor details">
            <Info />
          </Button>
        )}
        {canToggleForm && (
          <Button
            size="xs"
            variant={chat.formOff ? "secondary" : "outline"}
            aria-pressed={chat.formOff}
            disabled={busy}
            onClick={() => run(() => setWebFormOff(id, !chat.formOff))}
            title={
              chat.formOff
                ? "The visitor chats without the form. Use “Ask their details” when they are ready, or click to ask for the form again."
                : "The visitor must fill in the form before chatting. Click to let them chat freely."
            }
          >
            {chat.formOff ? <ClipboardX /> : <ClipboardList />}
            {chat.formOff ? "No form" : "Form"}
          </Button>
        )}
        <BlockVisitorButton chat={chat} />
        {chat.status === "waiting" && (
          <Button size="sm" onClick={() => run(() => acceptWebChat(id))} disabled={busy}>
            Accept
          </Button>
        )}
        {chat.status === "active" && !mine && (
          <Button size="sm" variant="outline" onClick={() => run(() => acceptWebChat(id, true))} disabled={busy}>
            Take over
          </Button>
        )}
        {mine &&
          (ending ? (
            <span className="flex items-center gap-1">
              <Button size="sm" variant="destructive" onClick={() => void run(() => closeWebChat(id)).then(() => setEnding(false))} disabled={busy}>
                End chat
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setEnding(false)}>
                Keep
              </Button>
            </span>
          ) : (
            <Button size="sm" variant="ghost" onClick={() => setEnding(true)} disabled={busy}>
              End
            </Button>
          ))}
      </PanelHeader>

      {/* on the Chat page the visitor panel sits beside the chat on wide screens; the strip covers narrower ones */}
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-muted/30 px-3 py-1.5 text-xs ${detailsBeside ? "xl:hidden" : ""}`}>
        {!chat.lead && chat.partial && (
          <span className="rounded-full bg-amber-500/15 px-1.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300" title="Typed into the form but did not send it">
            Partial lead
          </span>
        )}
        {contact?.email && (
          <a href={`mailto:${contact.email}`} className="flex min-w-0 items-center gap-1 hover:underline">
            <Mail className="size-3.5 shrink-0 text-muted-foreground" />
            <span className="truncate">{contact.email}</span>
          </a>
        )}
        {contact?.phone && (
          <a href={`tel:${contact.phone}`} className="flex items-center gap-1 hover:underline">
            <Phone className="size-3.5 text-muted-foreground" />
            {contact.phone}
          </a>
        )}
        {contact?.company && (
          <span className="flex items-center gap-1">
            <Building2 className="size-3.5 text-muted-foreground" />
            {contact.company}
          </span>
        )}
        <HeatPill heat={chat.heat} />
        <a href={chat.pageUrl} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-1 text-muted-foreground hover:underline" title={chat.pageUrl}>
          <SquareArrowOutUpRight className="size-3.5 shrink-0" />
          <span className="truncate">{chat.pageTitle || pathOf(chat.pageUrl)}</span>
        </a>
        {!contact && <span className="text-muted-foreground">{chat.formOff ? "Chatting without the form" : "Has not sent the form yet"}</span>}
        {canSaveLead(chat) && <SaveLeadButton chat={chat} compact />}
      </div>

      {thread.data?.info.cart && <WebCartCard cart={thread.data.info.cart} />}

      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
        {thread.isPending && <p className="py-6 text-center text-xs text-muted-foreground">Loading…</p>}
        {thread.data && !messages.length && (
          <p className="py-6 text-center text-xs text-muted-foreground">
            {chat.lead ? "No messages yet." : "The visitor is browsing the site. Accept to greet them; the chat opens on their screen."}
          </p>
        )}
        {messages.map((m, i) => {
          if (m.sender === "system")
            return (
              <p key={m.id} className="my-2 text-center text-[11px] text-muted-foreground">
                {m.body} · {timeOf(m.createdAt)}
              </p>
            );
          const fromVisitor = m.sender === "visitor";
          const first = messages[i - 1]?.sender !== m.sender || messages[i - 1]?.name !== m.name;
          return (
            <div key={m.id} className={`flex ${fromVisitor ? "justify-start" : "justify-end"} ${first ? "mt-2" : "mt-0.5"}`}>
              <div className={`max-w-[80%] ${fromVisitor ? "" : "text-right"}`}>
                {first && <p className="mb-0.5 text-[11px] text-muted-foreground">{fromVisitor ? (chat.lead?.name ?? "Visitor") : (m.name ?? "Sales")} · {timeOf(m.createdAt)}</p>}
                <div
                  className={`rounded-2xl px-3 py-1.5 text-left text-sm wrap-break-word whitespace-pre-wrap ${fromVisitor ? "rounded-bl-md bg-muted" : "rounded-br-md bg-primary text-primary-foreground"}`}
                >
                  {m.body}
                </div>
              </div>
            </div>
          );
        })}
        {draft && (
          <div className="mt-2 flex justify-start">
            <div className="max-w-[80%]">
              <p className="mb-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                {typingNow ? (
                  <>
                    <span className="size-1.5 animate-pulse rounded-full bg-emerald-500" />
                    {who} is typing (not sent yet)
                  </>
                ) : (
                  `Typed but not sent${thread.data?.info.draftAt && liveText === undefined ? ` · ${timeOf(thread.data.info.draftAt)}` : ""}`
                )}
              </p>
              <div className="rounded-2xl rounded-bl-md border border-dashed border-muted-foreground/40 bg-muted/40 px-3 py-1.5 text-sm wrap-break-word whitespace-pre-wrap text-muted-foreground italic">
                {draft}
              </div>
            </div>
          </div>
        )}
      </div>
      <p className="h-4 shrink-0 truncate px-3 text-[11px] text-muted-foreground" aria-live="polite">
        {typingNow && !draft ? `${who} is typing…` : ""}
      </p>

      {mine ? (
        <form
          className="border-t"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          {web.data?.card && (
            <ReplyChips
              groups={quickReplies(
                {
                  visitor: (chat.lead?.name || chat.partial?.name || thread.data?.info.known?.name || "").split(" ")[0] || null,
                  returning: chat.visits > 1,
                  page: pageTopic(chat.pageTitle),
                  agent: web.data.card,
                  hour: dubaiHour(),
                },
                canAsk,
              )}
              onPick={pickReply}
              onEmoji={addEmoji}
            />
          )}
          {askDetails && canAsk && (
            <p className="mx-2 mb-1 flex items-center gap-1.5 rounded-md bg-teal-500/10 px-2 py-1 text-[11px] text-teal-800 dark:text-teal-300">
              <ClipboardList className="size-3.5 shrink-0" />
              <span className="flex-1">Sends with an optional details card. The visitor can fill it in or keep chatting.</span>
              <button type="button" onClick={() => setAskDetails(false)} aria-label="Do not attach the details card" className="rounded p-0.5 hover:bg-teal-500/20">
                <X className="size-3.5" />
              </button>
            </p>
          )}
          <div className="flex items-end gap-1.5 p-2 pt-1">
          <textarea
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void send();
              }
            }}
            rows={1}
            maxLength={MAX_WEB_BODY}
            autoFocus
            placeholder={chat.online ? "Reply to the visitor" : "The visitor left; they see it if they come back"}
            aria-label="Reply to the visitor"
            className="field-sizing-content max-h-32 min-h-9 w-full resize-none rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-base outline-none md:text-sm placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          />
          <Button type="submit" size="icon" disabled={!text.trim()} aria-label="Send" title="Send (Enter)">
            <SendHorizontal />
          </Button>
          </div>
        </form>
      ) : (
        <p className="border-t p-3 text-center text-xs text-muted-foreground">
          {chat.status === "waiting"
            ? "Accept the chat to reply."
            : chat.status === "active"
              ? `${chat.agent?.name ?? "A colleague"} is answering. Take over to reply.`
              : chat.lead?.email
                ? `This chat has ended. Follow up by email: ${chat.lead.email}`
                : "This chat has ended."}
        </p>
      )}
    </>
  );
}

/** The hour in Dubai now (0-23), for "Good morning". */
function dubaiHour(): number {
  return Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: TZ }).format(new Date()));
}

const chipClass = "h-6 shrink-0 rounded-full border px-2 text-[11px] whitespace-nowrap hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none";

/**
 * Ready-made lines above the reply box: the everyday ones as chips, every other in the Quick menu, and emojis. A chip
 * only fills the box (lib/webchat/replies.ts holds the wording).
 */
function ReplyChips({ groups, onPick, onEmoji }: { groups: ReturnType<typeof quickReplies>; onPick: (r: QuickReply) => void; onEmoji: (e: string) => void }) {
  const all = groups.flatMap((g) => g.replies);
  const byLabel = (label: string) => all.find((r) => r.label === label);
  const direct = [groups[0]?.replies[0], byLabel("Ask their details"), byLabel("Share my contact"), byLabel("Thanks"), byLabel("Feedback")].filter((r): r is QuickReply => !!r);
  return (
    <div className="flex items-center gap-1 overflow-x-auto px-2 pt-1.5 pb-0.5 [scrollbar-width:none]" aria-label="Quick replies">
      {direct.map((r) => (
        <button key={r.label} type="button" title={r.text} onClick={() => onPick(r)} className={`${chipClass} ${r.askDetails ? "border-teal-500/50 text-teal-800 dark:text-teal-300" : ""}`}>
          {r.label}
        </button>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger render={<button type="button" className={`${chipClass} flex items-center gap-0.5`} />}>
          Quick <ChevronDown className="size-3" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" side="top" className="max-h-80 w-72">
          {groups.map((g) => (
            <div key={g.label}>
              <p className="px-2 pt-1.5 pb-0.5 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">{g.label}</p>
              {g.replies.map((r) => (
                <DropdownMenuItem key={r.label} onClick={() => onPick(r)} className="flex-col items-start gap-0">
                  <span className="text-xs font-medium">{r.label}</span>
                  <span className="line-clamp-2 text-[11px] text-muted-foreground">{r.text}</span>
                </DropdownMenuItem>
              ))}
            </div>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <span className="mx-0.5 h-4 w-px shrink-0 bg-border" />
      {QUICK_EMOJIS.map((e) => (
        <button key={e} type="button" onClick={() => onEmoji(e)} aria-label={`Add ${e}`} className="size-6 shrink-0 rounded-md text-sm hover:bg-muted">
          {e}
        </button>
      ))}
    </div>
  );
}

/**
 * Block a visitor who is not genuine (keeps landing, never writes): the widget stops opening for their IP address, or
 * for their browser only. Shows how they have behaved so far.
 */
function BlockVisitorButton({ chat }: { chat: WebChatSummary }) {
  const thread = useWebThread(chat.id);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [by, setBy] = useState<"ip" | "browser">("ip");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const info = thread.data?.info;
  if (chat.blocked || info?.record.blocked)
    return (
      <span className="flex shrink-0 items-center gap-1 rounded-full bg-red-500/10 px-1.5 text-[10px] font-semibold text-red-700 dark:text-red-400" title="This visitor's IP or browser is blocked">
        <Ban className="size-3" /> Blocked
      </span>
    );
  const record = info?.record;
  const network = info?.network;
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          // a fresh start every time it opens
          setBy(info?.ip ? "ip" : "browser");
          setReason("");
        }
      }}
    >
      <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label="Block this visitor" title="Block this visitor" />}>
        <Ban />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 text-xs">
        <p className="text-sm font-semibold">Block this visitor?</p>
        <p className="text-muted-foreground">
          The chat stops opening for them and the portal stops ringing. The website itself still works for them. You can unblock later from the Website list.
        </p>
        {record && (
          <p className={`rounded-md px-2 py-1 ${record.chats >= 3 && record.engaged === 0 ? "bg-amber-500/15 text-amber-900 dark:text-amber-200" : "bg-muted"}`}>
            {record.chats} visit{record.chats === 1 ? "" : "s"} with the chat from this IP or browser, {record.engaged === 0 ? "never wrote or left details" : `wrote or left details in ${record.engaged}`}.
          </p>
        )}
        <div className="grid gap-1" role="radiogroup" aria-label="Block by">
          <label className="flex items-start gap-2">
            <input type="radio" name="block-by" checked={by === "ip"} disabled={!info?.ip} onChange={() => setBy("ip")} className="mt-0.5" />
            <span>
              IP address <span className="font-mono">{info?.ip || "unknown"}</span>
              {network !== "hosting" && (
                <span className="block text-muted-foreground">Blocks everyone on that network: an office, or many people on the same mobile network.</span>
              )}
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input type="radio" name="block-by" checked={by === "browser"} onChange={() => setBy("browser")} className="mt-0.5" />
            <span>
              This browser only <span className="block text-muted-foreground">Safer for shared networks; they can get round it with another browser.</span>
            </span>
          </label>
        </div>
        <input
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={300}
          placeholder="Reason (optional), e.g. competitor, spam"
          aria-label="Reason"
          className="h-8 rounded-md border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring"
        />
        <div className="flex justify-end gap-1.5">
          <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await blockWebVisitor(chat.id, by, reason.trim());
                await Promise.all([
                  qc.invalidateQueries({ queryKey: webKeys.list, exact: true }),
                  qc.invalidateQueries({ queryKey: webKeys.thread(chat.id), exact: true }),
                  qc.invalidateQueries({ queryKey: webKeys.page }),
                  qc.invalidateQueries({ queryKey: webKeys.filters }),
                ]);
                setOpen(false);
                toast.success(by === "ip" ? "Blocked this IP address." : "Blocked this browser.");
              } catch (e) {
                toast.error(errorText(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Blocking…" : "Block"}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** "14:05" today, "12 Oct" before that (UAE time). */
function shortTime(iso: string): string {
  const d = new Date(iso);
  if (dubaiToday(d) === dubaiToday()) return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: TZ });
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: TZ });
}

/** 1-5 stars as the visitor rated the chat. */
export function Stars({ value, small = false }: { value: number; small?: boolean }) {
  return (
    <span className="flex shrink-0 items-center" aria-label={`${value} of 5 stars`} title={`Rated ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`${small ? "size-3" : "size-4"} ${n <= value ? "fill-amber-400 text-amber-400" : "text-muted-foreground/40"}`} />
      ))}
    </span>
  );
}

const HEAT_STYLE: Record<WebHeat["level"], string> = {
  hot: "bg-red-500/15 text-red-700 dark:text-red-400",
  warm: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  cold: "bg-sky-500/10 text-sky-700 dark:text-sky-400",
};

/** "Hot 72": how warm the visitor is; hover for why. `hideCold` keeps busy lists quiet. */
export function HeatPill({ heat, hideCold = false }: { heat: WebHeat; hideCold?: boolean }) {
  if (hideCold && heat.level === "cold") return null;
  return (
    <span
      className={`shrink-0 rounded-full px-1.5 text-[10px] font-semibold capitalize tabular-nums ${HEAT_STYLE[heat.level]}`}
      title={heat.reasons.length ? heat.reasons.join("\n") : "Nothing yet"}
    >
      {heat.level} {heat.score}
    </span>
  );
}

/** The form was sent, or they typed an email or phone before leaving: enough to follow up as a CRM lead. */
export const canSaveLead = (c: WebChatSummary) => !!c.lead || !!c.partial?.phone || looksLikeEmail(c.partial?.email ?? "");

/** "Save to leads" (a CRM lead at New, source Website), or a link to the lead once saved. */
export function SaveLeadButton({ chat, compact = false }: { chat: WebChatSummary; compact?: boolean }) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  if (chat.dealId)
    return (
      <Button size={compact ? "xs" : "sm"} variant="outline" nativeButton={false} render={<Link href={`/crm/deals/${chat.dealId}`} />} className={compact ? "ml-auto" : "w-full"}>
        <Handshake /> Open lead
      </Button>
    );
  return (
    <Button
      size={compact ? "xs" : "sm"}
      className={compact ? "ml-auto" : "w-full"}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          const r = await saveWebLead(chat.id);
          await qc.invalidateQueries({ queryKey: webKeys.list, exact: true });
          await qc.invalidateQueries({ queryKey: webKeys.thread(chat.id) });
          toast.success(r.reusedCompany ? `Saved to leads, under the existing company ${r.reusedCompany}.` : "Saved to leads.");
        } catch (e) {
          toast.error(errorText(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <Handshake /> {busy ? "Saving…" : "Save to leads"}
    </Button>
  );
}
