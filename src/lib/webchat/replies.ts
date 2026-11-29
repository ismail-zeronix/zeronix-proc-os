/**
 * Ready-made lines for agents on website chats (the chips above the reply box). Each one is filled in for the chat it
 * is used on: the visitor's name when we know it, the agent's own name and contact details, the page they are on and the
 * time of day in Dubai. Clicking a chip only puts the text in the reply box, so the agent can change it before sending.
 * Edit the wording here; no server imports (the portal's browser code uses this file).
 */

/** The agent's details for "Share my contact" (lib/webchat/chats.ts agentCard). */
export interface WebAgentCard {
  name: string;
  title: string;
  email: string;
  phone: string;
  company: string;
  companyPhone: string;
  website: string;
}

export interface ReplyContext {
  /** The visitor's first name, when they gave it (the form, or typed into it). */
  visitor: string | null;
  /** They have been on the site before. */
  returning: boolean;
  /** The title of the page they are on ("HP ProBook 450 G10"), without the site's name. */
  page: string;
  agent: WebAgentCard;
  /** The hour in Dubai (0-23). */
  hour: number;
}

export interface QuickReply {
  /** The chip's text. */
  label: string;
  text: string;
  /** Also shows the visitor an optional card to share their details (only while chatting without the form). */
  askDetails?: boolean;
}

export interface ReplyGroup {
  label: string;
  replies: QuickReply[];
}

/** Emojis one click away. */
export const QUICK_EMOJIS = ["👋", "😊", "👍", "🙏", "✅", "🎉", "⏳", "📞"] as const;

const first = (name: string) => name.trim().split(/\s+/)[0] ?? "";

/** "HP ProBook 450 G10 | Zeronix" → "HP ProBook 450 G10"; home pages and very long titles give "". */
export function pageTopic(title: string): string {
  const t = title.split(/\s[|–—-]\s/)[0]?.trim() ?? "";
  if (!t || t.length > 70 || /^(home|zeronix)/i.test(t)) return "";
  return t;
}

function timeGreeting(hour: number): string {
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
}

function contactLines(a: WebAgentCard): string {
  return [
    `${a.name}${a.title ? `, ${a.title}` : ""} · ${a.company}`,
    a.email && `📧 ${a.email}`,
    a.phone && `📱 ${a.phone} (call or WhatsApp)`,
    a.companyPhone && a.companyPhone !== a.phone && `☎️ Office: ${a.companyPhone}`,
    a.website && `🌐 ${a.website.replace(/^https?:\/\//, "")}`,
  ]
    .filter(Boolean)
    .join("\n");
}

/** The chips, grouped, filled in for one chat. `canAsk` = chatting without the form, details not shared yet. */
export function quickReplies(ctx: ReplyContext, canAsk: boolean): ReplyGroup[] {
  const me = first(ctx.agent.name) || "the Zeronix team";
  const you = ctx.visitor ? ` ${ctx.visitor}` : "";
  const hello = timeGreeting(ctx.hour);
  const greet: QuickReply[] = [
    ctx.returning
      ? { label: "Welcome back", text: `Welcome back${you}! 😊 Good to see you again. This is ${me} from ${ctx.agent.company}. How can I help you today?` }
      : { label: "Greeting", text: `${hello}${you}! 👋 This is ${me} from ${ctx.agent.company}. How can I help you today?` },
    { label: "Hi, take your time", text: `Hi${you}! I'm ${me}. Take your time, tell me what you are looking for and I'll check price and stock for you.` },
  ];
  if (ctx.page) greet.push({ label: "About this page", text: `I see you are looking at ${ctx.page}. Would you like the price and availability?` });

  const groups: ReplyGroup[] = [
    { label: "Greet", replies: greet },
    {
      label: "Quick",
      replies: [
        { label: "One moment", text: "One moment please, let me check that for you. ⏳" },
        { label: "Model and qty", text: "Could you share the model or part number, and how many units you need?" },
        { label: "In stock", text: "Good news, it is available. ✅ Would you like a quotation?" },
        { label: "Checking supplier", text: "I'm checking with our supplier and will update you in a few minutes." },
        { label: "Delivery", text: "Do you need delivery? Which emirate should we deliver to?" },
        { label: "For a company?", text: "Is this for your company? I can prepare a formal quotation with VAT." },
        { label: "Quote coming", text: "I'm preparing the quotation now and will send it to you shortly." },
        { label: "Still there?", text: `Are you still there${you}? Take your time, I'm here when you are ready. 😊` },
      ],
    },
    {
      label: "Contact",
      replies: [
        ...(canAsk
          ? [
              {
                label: "Ask their details",
                text: "So I can send you the quotation and follow up, could you share your name and email or WhatsApp number? We only use it to reply to you.",
                askDetails: true,
              },
            ]
          : []),
        { label: "Share my contact", text: `You can reach me directly any time:\n${contactLines(ctx.agent)}` },
        { label: "Call you?", text: "Would you prefer a quick call? Share a number and a good time, and I'll call you." },
      ],
    },
    {
      label: "Close",
      replies: [
        { label: "Thanks", text: `Thank you${you}! It was a pleasure helping you. Message us any time. 🙏` },
        { label: "Feedback", text: "Before you go, how was your chat with me today? Your feedback helps us improve. ⭐" },
        { label: "Anything else?", text: "Is there anything else I can help you with today?" },
      ],
    },
  ];
  return groups;
}
