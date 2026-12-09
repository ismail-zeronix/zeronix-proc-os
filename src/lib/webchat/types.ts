/** Shapes shared by the website chat's server code, the portal's Website tab and the public widget (no server imports). */

export type WebChatStatus = "waiting" | "active" | "closed";
export type WebSender = "visitor" | "agent" | "system";

export interface WebMessage {
  id: number;
  chatId: number;
  sender: WebSender;
  /** The agent's name on an agent line. */
  name: string | null;
  body: string;
  createdAt: string;
}

/** One row in the portal's Website tab. */
export interface WebChatSummary {
  id: number;
  status: WebChatStatus;
  /** Filled in once the visitor has sent the lead form. */
  lead: { name: string; email: string; phone: string; company: string } | null;
  pageUrl: string;
  pageTitle: string;
  referrer: string;
  /** The visitor's page is open right now. */
  online: boolean;
  agent: { id: number; name: string } | null;
  lastPreview: string;
  lastMessageAt: string | null;
  /** Visitor lines the agent has not read (only counted for the agent on it). */
  unread: number;
  createdAt: string;
  closedAt: string | null;
  /** The visitor's stars after the chat (1-5). */
  rating: number | null;
  /** The CRM lead saved from this chat. */
  dealId: number | null;
  /** "🇦🇪 Dubai" from their IP, when known. */
  place: string | null;
  /** Which website the chat came from (zeronix.ae, zeronixtech.com). */
  site: string;
  /** Visits from their browser so far (1 = first time on the site). */
  visits: number;
  /** Before the lead form: what they typed into it (or wrote in the chat box) without sending it. */
  partial: WebPartialLead | null;
  /** How warm they are, from what they did on the site. */
  heat: WebHeat;
  /** An agent let them chat without the lead form. */
  formOff: boolean;
  /** Their IP address or browser is on the block list. */
  blocked: boolean;
}

/** The full Website list's filters (Chat app). Empty = everything kept. */
export interface WebListFilter {
  q?: string;
  status?: WebChatStatus;
  /** zeronix.ae, zeronixtech.com… */
  site?: string;
  /** "AE" (a country) or "AE|Dubai" (a city in it), from their IP. */
  place?: string;
  /** form = sent the form; partial = left an email or phone only; none = nothing (also visitors who only browsed); free = chatting without the form */
  details?: "form" | "partial" | "none" | "free";
  agent?: number;
  /** any = rated; good = 4-5 stars; bad = 1-3. */
  rated?: "any" | "good" | "bad";
  returning?: boolean;
  blocked?: boolean;
}

export const WEB_DETAILS = ["form", "partial", "none", "free"] as const;

/** What the full list's filter menus offer, with how many chats each holds. */
export interface WebFacets {
  sites: { value: string; n: number }[];
  places: { value: string; label: string; n: number; cities: { value: string; label: string; n: number }[] }[];
  agents: { id: number; name: string; n: number }[];
}

/** An IP address or a browser the widget no longer opens for. */
export interface WebBlock {
  id: number;
  /** "" when a browser is blocked. */
  ip: string;
  browser: boolean;
  reason: string;
  chatId: number | null;
  by: string;
  at: string;
  /** Visits refused because of this block, and the last one: when, on what device, which page. */
  hits: number;
  lastHitAt: string | null;
  lastDevice: string;
  lastPage: string;
}

/** Contact details a visitor typed but did not send (any of them may be empty). */
export interface WebPartialLead {
  name: string;
  email: string;
  phone: string;
  company: string;
}

/** hot ≥ 60 points, warm ≥ 30, cold below; the reasons say where the points came from. */
export interface WebHeat {
  score: number;
  level: "hot" | "warm" | "cold";
  reasons: string[];
}

/** business = the organisation's own network (likely their employer); isp = home or mobile internet; hosting = data centre. */
export type WebNetworkKind = "business" | "isp" | "hosting";

/** Something the visitor did on the site outside the chat: clicked a phone, WhatsApp or email link, downloaded, copied. */
/** Steps in zeronixtech.com's own shop, sent by the site through the widget (ZeronixChat.track, 2026-12-03). */
export const WEB_SHOP_KINDS = ["cart_add", "cart_remove", "checkout", "order", "pay", "login", "register", "logout", "email_typed", "otp_sent", "otp_ok", "otp_fail", "quote", "cart_recovered"] as const;
export type WebShopKind = (typeof WEB_SHOP_KINDS)[number];

export interface WebSiteEvent {
  kind: "call" | "whatsapp" | "email" | "download" | "copy" | WebShopKind;
  /** The link's text or the copied text. */
  label: string;
  /** The link, or the page they were on. */
  url: string;
  at: string;
}

export const WEB_EVENT_KINDS: readonly WebSiteEvent["kind"][] = ["call", "whatsapp", "email", "download", "copy", ...WEB_SHOP_KINDS];

/** One page the visitor opened: when, how long they stayed and how far down they scrolled (sent when they leave it). */
export interface WebPageVisit {
  url: string;
  title: string;
  at: string;
  seconds?: number;
  scroll?: number;
}

/** What the visitor's browser tells the widget (all optional: browsers differ, and private windows hide some). */
export interface WebClientInfo {
  /** "en-GB", and every language they have set. */
  language?: string;
  languages?: string[];
  /** "Asia/Dubai" and minutes from UTC. */
  timeZone?: string;
  utcOffset?: number;
  screen?: { w: number; h: number };
  viewport?: { w: number; h: number };
  pixelRatio?: number;
  touchPoints?: number;
  cores?: number;
  /** GB of memory, rounded by the browser. */
  memoryGb?: number;
  darkMode?: boolean;
  connection?: { type?: string; downlinkMbps?: number; rttMs?: number; saveData?: boolean };
  cookies?: boolean;
  doNotTrack?: boolean;
  /** Chrome / Edge / Android: brand list, device model, OS version, CPU. */
  hints?: { brands?: string[]; mobile?: boolean; platform?: string; platformVersion?: string; model?: string; architecture?: string; bitness?: string };
  /** utm_source, utm_medium, utm_campaign, utm_term, utm_content, and ad click ids (gclid, fbclid, msclkid). */
  campaign?: Record<string, string>;
  /** The first page of this visit and the site that sent them there. */
  landing?: string;
  firstReferrer?: string;
  /** Visits from this browser (counting this one) and when the first was. */
  visits?: number;
  firstSeen?: string;
}

/** Where the visitor is: "ip" from their IP address (city level, no permission needed), "precise" only if they allowed location. */
export interface WebGeo {
  ip?: {
    city?: string;
    region?: string;
    country?: string;
    countryCode?: string;
    flag?: string;
    postal?: string;
    lat?: number;
    lon?: number;
    timeZone?: string;
    /** Internet provider and the network's owner (sometimes the visitor's company). */
    isp?: string;
    org?: string;
    domain?: string;
    asn?: number;
  };
  precise?: { lat: number; lon: number; accuracyM: number; address: string; area?: string; city?: string; at: string };
}

/** Everything the portal's visitor panel shows beside a website chat. */
export interface WebCart {
  items: { name: string; href: string; price: string; qty: number }[];
  /** AED with VAT, as the site showed it. */
  total: string;
  stage: "cart" | "checkout";
  orderNumber: string;
  /** Signed in with an email code. */
  registered: boolean;
  updatedAt: string;
}

export interface WebVisitorInfo {
  userAgent: string;
  ip: string;
  referrer: string;
  pages: WebPageVisit[];
  client: WebClientInfo | null;
  geo: WebGeo | null;
  /** Their earlier chats (same browser), newest first. */
  previous: { id: number; createdAt: string; status: WebChatStatus; rating: number | null }[];
  createdAt: string;
  acceptedAt: string | null;
  closedAt: string | null;
  closedBy: string | null;
  rating: number | null;
  feedbackTags: string[];
  feedback: string;
  dealId: number | null;
  site: string;
  /** What they were looking at when they asked (industry, product, page) from a site's "Get B2B pricing". */
  context: Record<string, string> | null;
  /** The chat box as they left it: text typed but never sent, and when. */
  draft: string;
  draftAt: string | null;
  /** Calls, WhatsApp, email clicks, downloads and copies on the site, oldest first. */
  events: WebSiteEvent[];
  /** What kind of network their IP is on. */
  network: WebNetworkKind | null;
  /** The same browser sent its details in an earlier chat (when this one has none yet). */
  known: { chatId: number; name: string; email: string; phone: string; company: string; at: string } | null;
  /** Chats from the same IP or browser, how many of those they wrote in or left details in, and whether they are blocked. */
  record: { chats: number; engaged: number; blocked: boolean };
  /** Their cart on zeronixtech.com, or the one they ordered (orderNumber); null = none. */
  cart: WebCart | null;
  /** A company already in the CRM that matches their email, email domain or network. */
  crm: { companyId: number; companyName: string; contactName: string | null; how: "email" | "email domain" | "network"; deals: number; orders: number } | null;
}

/** What the visitor's widget knows about their chat. */
export interface VisitorState {
  status: WebChatStatus;
  leadDone: boolean;
  /** The sales person who accepted it. */
  agent: { name: string; title: string } | null;
  messages: WebMessage[];
  /** Sales people online right now (first name and job title only). */
  team: { name: string; title: string }[];
  /** The visitor has already rated this chat (the widget skips the rating). */
  rated: boolean;
  /** An agent turned the lead form off: the visitor chats freely. */
  formOff: boolean;
  /** When the agent last asked for their details (the widget shows an optional card), or null. */
  askDetails: string | null;
  /** The lead form one question at a time, or all fields at once (admin setting webchat_form_style). */
  formStyle: WebFormStyle;
}

export const WEB_FORM_STYLES = ["steps", "form"] as const;
export type WebFormStyle = (typeof WEB_FORM_STYLES)[number];

/** Feedback chips the widget offers after a chat: the first set for 4-5 stars, the second for 1-3. */
export const FEEDBACK_GOOD = ["Quick reply", "Friendly and helpful", "Got the information I needed", "Good prices"] as const;
export const FEEDBACK_BAD = ["Slow to reply", "My question was not answered", "Prices too high", "I would prefer a call"] as const;
export const FEEDBACK_TAGS: readonly string[] = [...FEEDBACK_GOOD, ...FEEDBACK_BAD];

/** Events the live stream sends to a visitor's widget. */
export type VisitorEvent =
  | { t: "message"; message: WebMessage }
  | { t: "state"; status: WebChatStatus; agent: VisitorState["agent"] }
  | { t: "typing" }
  | { t: "team"; team: VisitorState["team"] }
  | { t: "form"; formOff: boolean; askDetails: string | null };

/** Short lines as the portal lists them. */
export function webPreview(m: Pick<WebMessage, "sender" | "body">): string {
  const text = m.body.replace(/\s+/g, " ").trim();
  return m.sender === "agent" ? `Sales: ${text}` : text;
}

/** "Ahmed (Acme Trading)", or "Visitor #12" before the lead form. */
export function visitorLabel(c: Pick<WebChatSummary, "id" | "lead"> & { partial?: WebPartialLead | null }): string {
  if (!c.lead) {
    const p = c.partial;
    const who = p && (p.name || p.email || p.phone);
    return who ? `${who}${p.company ? ` (${p.company})` : ""}` : `Visitor #${c.id}`;
  }
  return c.lead.company ? `${c.lead.name} (${c.lead.company})` : c.lead.name;
}

/** The path of a page URL ("/laptops/thinkpad"), for compact lists. */
export function pathOf(url: string): string {
  try {
    const u = new URL(url);
    return u.pathname + u.search || "/";
  } catch {
    return url;
  }
}

/** The longest website chat line either side may send. */
export const MAX_WEB_BODY = 2000;
