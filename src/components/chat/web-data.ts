"use client";

import { keepPreviousData, useInfiniteQuery, useQuery, type QueryClient } from "@tanstack/react-query";
import { create } from "zustand";
import type { ChatEvent, ChatPrefsView } from "@/lib/chat/types";
import type { WebAgentCard } from "@/lib/webchat/replies";
import type { WebBlock, WebChatSummary, WebFacets, WebListFilter, WebMessage, WebVisitorInfo } from "@/lib/webchat/types";
import { chime, prefsKey } from "./alerts";
import { firstFromBoot } from "./boot";

export interface WebList {
  chats: WebChatSummary[];
  /** visitors = ring for everyone who lands on the site; leads = only once they send the form; off = not on the sales team. */
  ring: "visitors" | "leads" | "off";
  /** The lead form one question at a time ("steps") or as one form (admin setting). */
  formStyle?: "steps" | "form";
  /** I answer website chats (I have the CRM app). */
  agent: boolean;
  /** My name and contact details, for "Share my contact". */
  card: WebAgentCard | null;
}

export interface WebThread {
  messages: WebMessage[];
  info: WebVisitorInfo;
  /** Its list row (for chats the live list no longer holds). */
  summary: WebChatSummary | null;
}

// under ["chat"], so a reconnect's re-read covers these too
export const webKeys = {
  list: ["chat", "web"] as const,
  thread: (id: number) => ["chat", "web", id] as const,
  page: ["chat", "web", "page"] as const,
  filters: ["chat", "web", "filters"] as const,
};

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Could not load the website chats.");
  return res.json();
}

export function useWebChats() {
  return useQuery({
    queryKey: webKeys.list,
    queryFn: () => firstFromBoot("web", () => getJson<WebList>("/api/chat/web")),
    staleTime: Infinity, // the live stream keeps it current
    // a visitor counts as gone a minute after their page closed: re-check now and then so ringing stops for them
    refetchInterval: 60_000,
  });
}

export function useWebThread(id: number) {
  return useQuery({ queryKey: webKeys.thread(id), queryFn: () => getJson<WebThread>(`/api/chat/web/${id}`), staleTime: Infinity });
}

/** The Chat app's full Website list: filtered on the server, 50 rows a page ("Show more"). */
export function useWebPage(f: WebListFilter) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) if (v !== undefined && v !== "" && v !== false) params.set(k, v === true ? "1" : String(v));
  return useInfiniteQuery({
    queryKey: [...webKeys.page, params.toString()],
    queryFn: ({ pageParam }) => {
      const p = new URLSearchParams(params);
      p.set("offset", String(pageParam));
      return getJson<{ chats: WebChatSummary[]; more: boolean }>(`/api/chat/web/page?${p}`);
    },
    initialPageParam: 0,
    getNextPageParam: (last, all) => (last.more ? all.reduce((n, pg) => n + pg.chats.length, 0) : undefined),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  });
}

/** The filter menus' choices and the block list. */
export function useWebFilters(enabled = true) {
  // refetched every 2 minutes: a blocked visitor trying to chat shows up under Blocked ("tried today")
  return useQuery({ queryKey: webKeys.filters, queryFn: () => getJson<{ facets: WebFacets; blocks: WebBlock[] }>("/api/chat/web/filters"), staleTime: 60_000, refetchInterval: 2 * 60_000, enabled });
}

/** Which website chat is on screen now (its lines do not chime). */
let reading: number | null = null;
export function setReadingWeb(id: number | null) {
  reading = id;
}

/**
 * "Visitor is typing…", per chat, and what is in their message box right now (`text`, live as they type, before they
 * press Enter; undefined until the stream has sent any, when the chat's saved draft shows instead).
 */
export const useWebTyping = create<{ until: Record<number, number>; text: Record<number, string>; ping: (id: number, text?: string) => void }>()((set) => ({
  until: {},
  text: {},
  ping: (id, text) =>
    set((s) => ({
      until: { ...s.until, [id]: text === "" ? 0 : Date.now() + 5000 },
      text: text === undefined ? s.text : { ...s.text, [id]: text },
    })),
}));

export function addWebMessage(qc: QueryClient, m: WebMessage) {
  qc.setQueryData<WebThread>(webKeys.thread(m.chatId), (t) => (t && !t.messages.some((x) => x.id === m.id) ? { ...t, messages: [...t.messages, m] } : t));
}

/** The live stream's website chat events (called from useChatStream). */
export function handleWebEvent(qc: QueryClient, evt: Extract<ChatEvent, { t: `web.${string}` }>, me: number) {
  switch (evt.t) {
    case "web.update":
      void qc.invalidateQueries({ queryKey: webKeys.list, exact: true });
      void qc.invalidateQueries({ queryKey: webKeys.page });
      // the visitor panel (location found, a click on the site, a partial lead): re-read if it is open
      void qc.invalidateQueries({ queryKey: webKeys.thread(evt.chatId), exact: true });
      break;
    case "web.message": {
      const m = evt.message;
      addWebMessage(qc, m);
      void qc.invalidateQueries({ queryKey: webKeys.list, exact: true });
      void qc.invalidateQueries({ queryKey: webKeys.page });
      if (m.sender !== "visitor") break;
      useWebTyping.setState((s) => ({ until: { ...s.until, [m.chatId]: 0 }, text: { ...s.text, [m.chatId]: "" } }));
      // a line on my chat that I am not looking at
      const mine = qc.getQueryData<WebList>(webKeys.list)?.chats.find((c) => c.id === m.chatId)?.agent?.id === me;
      const prefs = qc.getQueryData<ChatPrefsView>(prefsKey);
      const looking = reading === m.chatId && document.visibilityState === "visible";
      if (mine && !looking && prefs?.status !== "dnd" && prefs?.sound !== false) chime();
      break;
    }
    case "web.typing":
      useWebTyping.getState().ping(evt.chatId, evt.text);
      break;
  }
}
