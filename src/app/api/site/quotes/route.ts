import { allow } from "@/lib/webchat/public";
import { markProspectReplied, subscribe } from "@/lib/website/connect";
import { customerFromToken } from "@/lib/website/customer-sessions";
import { createOrderRequest, createQuoteRequest, quoteSchema, requestByKey, type OrderRequest } from "@/lib/website/quotes";
import { orderRequestNotices } from "@/lib/website/store";
import { guardSite, siteJson } from "@/lib/website/site-key";

/**
 * A "Get B2B pricing" form, passed on by the site's /api/quote (which has already checked the honeypot). The visitor's
 * IP comes in x-visitor-ip (the site sees it, the portal sees only the site), and limits requests per visitor.
 * With an `export` block it is an international order request from the cart (the site's /api/order-request): priced
 * again here, stored once per requestKey, and answered with its ZRX-REQ reference.
 */
export async function POST(req: Request) {
  const denied = guardSite(req);
  if (denied) return denied;
  const ip = req.headers.get("x-visitor-ip") ?? "unknown";
  const body = await req.json().catch(() => null);
  const parsed = quoteSchema.safeParse(body);
  // a retry of an order request already stored gets the same answer, without counting against the limit
  const again = parsed.success && parsed.data.export ? await requestByKey(parsed.data.requestKey) : null;
  if (again) return siteJson(requestReply(again));
  if (!allow(`site-quote:${ip}`, 6, 60 * 60_000)) return siteJson({ error: "Too many requests from your network. Please try again later or call us." }, 429);
  if (!parsed.success) return siteJson({ error: parsed.error.issues[0]?.message ?? "Please check the form" }, 400);
  const site = (req.headers.get("x-site-host") ?? "").replace(/^www\./, "").slice(0, 120);
  if (parsed.data.export) {
    const customerId = await customerFromToken(req.headers.get("x-customer-token"));
    const out = await createOrderRequest({ ...parsed.data, export: parsed.data.export }, site, customerId);
    if ("problem" in out) return siteJson({ error: out.problem }, 400);
    if (out.created) await orderRequestNotices(out.request);
    return siteJson(requestReply(out.request));
  }
  const id = await createQuoteRequest(parsed.data, site);
  // the weekly-news box and the cold-email link (lib/website/connect.ts); a failure here never loses the request
  const d = parsed.data;
  const extras = { name: d.name, company: d.company, email: d.email, phone: d.phone, notes: d.notes, sourcePage: d.sourcePage, newsletter: d.newsletter, ref: d.ref };
  if (d.newsletter) await subscribe(extras, site, ip).catch((e) => console.error("[site] newsletter opt-in failed", e));
  if (d.ref) await markProspectReplied(d.ref, extras).catch((e) => console.error("[site] connect link failed", e));
  return siteJson({ ok: true, id });
}

/** What the site's confirmation page shows: the reference and what was sent (only to the browser that sent it). */
function requestReply(r: OrderRequest) {
  return { ok: true, reference: r.reference, createdAt: r.createdAt, items: r.items.map((i) => ({ name: i.name, mpn: i.mpn ?? "", qty: i.qty, unitPrice: i.unitPrice ?? null })), details: r.details, name: r.name, company: r.company, email: r.email, phone: r.phone };
}
