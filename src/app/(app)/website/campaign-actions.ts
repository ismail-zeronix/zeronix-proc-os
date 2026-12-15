"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertApp } from "@/lib/auth/session";
import { attempt, Problem, type Result } from "@/lib/prospecting/result";
import { BLANK_CONTENT, campaignBlocking, contentSchema, fullTemplate, type CampaignContent } from "@/lib/website/campaign-core";
import { createCampaign, draftChecks, templateSlugs, duplicateCampaign, getCampaign, saveCampaignDraft, setCampaignHome, setCampaignStatus } from "@/lib/website/campaigns";
import { previewToken } from "@/lib/website/collections-core";
import { SITE_PUBLIC_URL } from "@/lib/website/openai-feed";
import { revalidateSite } from "@/lib/website/revalidate";
import type { SiteCheck } from "@/lib/website/types";

/**
 * Website › Campaigns. Anyone with the Website app builds drafts (auto-saved) and previews them; publishing,
 * unpublishing, archiving and the home page strip are for admins (owner, 2026-12-15).
 */

const TAGS = ["campaigns", "catalog"];

const name = z.string().trim().min(3, "Give the campaign a name").max(80);
// a dash typed last ("christmas-") is saved without it while the auto-save runs mid-word
const slug = z
  .string()
  .trim()
  .max(90)
  .regex(/^[a-z0-9-]*$/, "A web address may only use lowercase letters, digits and dashes")
  .transform((s) => s.replace(/-+/g, "-").replace(/^-|-$/g, ""));

async function admin(what: string) {
  const user = await assertApp("website");
  if (user.role !== "admin") throw new Problem(`Only an admin can ${what}. Your changes are saved as a draft: ask an admin.`);
  return user;
}

function uniqueSlug(e: unknown): never {
  if ((e as { code?: string }).code === "23505") throw new Problem("Another campaign already uses this web address. Change it.");
  throw e;
}

/** zod's first message, in words a person can act on. */
function parseContent(c: unknown): CampaignContent {
  const r = contentSchema.safeParse(c);
  if (r.success) return r.data;
  const i = r.error.issues[0];
  throw new Problem(`${i.message}${i.path.length ? ` (${i.path.join(" › ")})` : ""}`);
}

/** A new campaign: blank, or every section ready to edit. Returns its id. */
export async function createCampaignAction(input: { name: string; slug: string; start: "blank" | "full"; preset: CampaignContent["theme"]["preset"] }): Promise<Result<number>> {
  return attempt(async () => {
    const user = await assertApp("website");
    const p = z.object({ name, slug, start: z.enum(["blank", "full"]), preset: contentSchema.shape.theme.shape.preset }).parse(input);
    const base = p.start === "full" ? fullTemplate(await templateSlugs().catch(() => ({ categories: [], brands: [] }))) : BLANK_CONTENT;
    const id = await createCampaign({ name: p.name, slug: p.slug, content: { ...base, title: base.title || p.name, theme: { ...base.theme, preset: p.preset } } }, user.id).catch(uniqueSlug);
    revalidatePath("/website/campaigns");
    return id;
  });
}

/** The builder's auto-save (the draft only) and the checks for it. */
export async function saveCampaignDraftAction(id: number, input: { name: string; slug: string; content: CampaignContent }): Promise<Result<{ slug: string; savedAt: string; checks: SiteCheck[] }>> {
  return attempt(async () => {
    const user = await assertApp("website");
    const p = { name: name.parse(input.name), slug: slug.parse(input.slug), content: parseContent(input.content) };
    const saved = await saveCampaignDraft(z.number().int().positive().parse(id), p, user.id).catch(uniqueSlug);
    return { slug: saved.slug, savedAt: saved.updatedAt.toISOString(), checks: await draftChecks(p.name, saved.slug, p.content) };
  });
}

/** A signed link to the draft on the site, valid 30 minutes (the preview pane, or a phone). */
export async function campaignPreviewLinkAction(id: number): Promise<Result<string>> {
  return attempt(async () => {
    await assertApp("website");
    const row = await getCampaign(id);
    if (!row) throw new Problem("This campaign no longer exists.");
    const secret = process.env.SITE_API_KEY ?? "";
    if (secret.length < 24) throw new Problem("The website is not connected (SITE_API_KEY is not set), so there is nothing to preview.");
    return `${SITE_PUBLIC_URL}/offers/${row.slug}?preview=${previewToken(secret, `campaign:${row.id}`)}`;
  });
}

async function done() {
  revalidatePath("/website/campaigns", "layout");
  await revalidateSite(TAGS);
}

/** Publish the draft (checks first), unpublish or archive. */
export async function setCampaignStatusAction(ids: number[], status: "draft" | "published" | "archived"): Promise<Result<number>> {
  return attempt(async () => {
    const user = await admin(status === "published" ? "publish a campaign" : status === "archived" ? "archive a campaign" : "unpublish a campaign");
    const list = z.array(z.number().int().positive()).min(1).max(100).parse(ids);
    const to = z.enum(["draft", "published", "archived"]).parse(status);
    if (to === "published") {
      for (const id of list) {
        const row = await getCampaign(id);
        if (!row) continue;
        const stop = campaignBlocking(await draftChecks(row.name, row.slug, row.draft));
        if (stop.length) throw new Problem(`${row.name} cannot be published yet: ${stop.map((c) => `${c.label} (${c.detail})`).join("; ")}`);
      }
    }
    const rows = await setCampaignStatus(list, to, user.id);
    await done();
    return rows.length;
  });
}

export async function setCampaignHomeAction(id: number, on: boolean): Promise<Result<undefined>> {
  return attempt(async () => {
    const user = await admin("put a campaign on the home page");
    await setCampaignHome(z.number().int().positive().parse(id), z.boolean().parse(on), user.id);
    await done();
    return undefined;
  });
}

export async function duplicateCampaignAction(id: number): Promise<Result<number>> {
  return attempt(async () => {
    const user = await assertApp("website");
    const copy = await duplicateCampaign(z.number().int().positive().parse(id), user.id);
    revalidatePath("/website/campaigns");
    return copy;
  });
}
