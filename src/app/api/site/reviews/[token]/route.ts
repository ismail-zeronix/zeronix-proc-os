import { allow } from "@/lib/webchat/public";
import { reviewForm, ReviewProblem, submitReview, submitService } from "@/lib/website/reviews";
import { reviewInputSchema, serviceInputSchema } from "@/lib/website/reviews-core";
import { guardSite, siteJson } from "@/lib/website/site-key";

/** The review form (/review/{token} on the site): the buyer's delivered order and what they already wrote. */
export async function GET(req: Request, ctx: RouteContext<"/api/site/reviews/[token]">) {
  const denied = guardSite(req);
  if (denied) return denied;
  const token = (await ctx.params).token;
  return answer(() => reviewForm(token));
}

/** Saves one product review ({ kind: "review", ... }) or the private service rating ({ kind: "service", ... }). */
export async function POST(req: Request, ctx: RouteContext<"/api/site/reviews/[token]">) {
  const denied = guardSite(req);
  if (denied) return denied;
  const token = (await ctx.params).token;
  if (!allow(`site-review:${req.headers.get("x-visitor-ip") ?? "unknown"}`, 30, 60 * 60_000)) return siteJson({ error: "Too many tries. Please wait a little." }, 429);
  const body = (await req.json().catch(() => null)) as { kind?: string } | null;
  if (body?.kind === "service") {
    const p = serviceInputSchema.safeParse(body);
    if (!p.success) return siteJson({ error: p.error.issues[0]?.message ?? "Please check the form" }, 400);
    return answer(async () => (await submitService(token, p.data), { ok: true }));
  }
  const p = reviewInputSchema.safeParse(body);
  if (!p.success) return siteJson({ error: p.error.issues[0]?.message ?? "Please check the form" }, 400);
  return answer(async () => (await submitReview(token, p.data), { ok: true }));
}

async function answer(run: () => Promise<unknown>) {
  try {
    return siteJson(await run());
  } catch (e) {
    if (e instanceof ReviewProblem) return siteJson({ error: e.message }, e.status);
    throw e;
  }
}
