"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertApp } from "@/lib/auth/session";
import { attempt, Problem, type Result } from "@/lib/prospecting/result";
import { collectionRuleSchema, previewToken } from "@/lib/website/collections-core";
import { productIdsByMpn } from "@/lib/website/catalog";
import { duplicateCollection, getCollection, previewCollection, saveCollection, setCollectionStatus, type CollectionInput } from "@/lib/website/collections";
import type { SiteProductSummary } from "@/lib/website/contract";
import { SITE_PUBLIC_URL } from "@/lib/website/openai-feed";
import { revalidateSite } from "@/lib/website/revalidate";
import type { SiteCheck } from "@/lib/website/types";

/**
 * Website › Collections. Anyone with the Website app saves drafts and previews them; publishing, unpublishing and
 * archiving are for admins (owner, 2026-12-15), because they change what the public site shows.
 */

const text = (max: number) => z.string().trim().max(max);
const image = z.object({ fileId: z.number().int().positive(), alt: text(300), source: text(200).optional() });

const schema = z.object({
  slug: text(90).regex(/^[a-z0-9-]*$/, "A web address may only use lowercase letters, digits and dashes"),
  name: text(80).min(3, "Enter the collection name"),
  heading: text(120),
  summary: text(600),
  criteria: text(400),
  intro: text(20000),
  rule: collectionRuleSchema,
  faq: z.array(z.object({ q: text(300).min(1), a: text(2000).min(1) })).max(20),
  seo: z.object({ title: text(70).optional(), description: text(170).optional() }),
  image: image.nullable(),
  sort: z.number().int().min(0).max(999),
});

const TAGS = ["collections", "catalog"];

async function done() {
  revalidatePath("/website/collections", "layout");
  await revalidateSite(TAGS);
}

function uniqueSlug(e: unknown): never {
  if ((e as { code?: string }).code === "23505") throw new Problem("Another collection already uses this web address. Change it.");
  throw e;
}

async function admin() {
  const user = await assertApp("website");
  if (user.role !== "admin") throw new Problem("Only an admin can publish, unpublish or archive a collection. Save it as a draft and ask an admin.");
  return user;
}

/** What the editor sends: the hand-picked products as part numbers, one per line (like Related products). */
export type CollectionFormInput = CollectionInput & { pickMpns: string[] };

const partNumbers = z.array(z.string().trim().max(80)).max(48);

async function withPicks(input: CollectionFormInput): Promise<{ input: CollectionInput; missing: string[] }> {
  const { ids, missing } = await productIdsByMpn(partNumbers.parse(input.pickMpns ?? []));
  const { pickMpns: _p, ...rest } = input;
  return { input: { ...rest, rule: { ...rest.rule, pick: ids } }, missing };
}

export async function saveCollectionAction(form: CollectionFormInput, id?: number): Promise<Result<number>> {
  return attempt(async () => {
    const user = await assertApp("website");
    const { input, missing } = await withPicks(form);
    if (missing.length) throw new Problem(`No product has the part number ${missing.join(", ")}. Check it in Website › Products.`);
    const saved = await saveCollection(schema.parse(input), id, user.id).catch(uniqueSlug);
    // a published collection changes on the site at once (it is not a draft any more), so refresh the site
    await done();
    return saved;
  });
}

/** Products and checks for the editor as it stands, before saving. */
export async function previewCollectionAction(form: CollectionFormInput): Promise<Result<{ products: SiteProductSummary[]; checks: SiteCheck[]; missing: string[] }>> {
  return attempt(async () => {
    await assertApp("website");
    const { input, missing } = await withPicks(form);
    const rule = collectionRuleSchema.parse(input.rule);
    return { ...(await previewCollection({ ...input, rule })), missing };
  });
}

/** A signed link to the collection page on the site, showing it as saved (draft or not), valid 30 minutes. */
export async function collectionPreviewLinkAction(id: number): Promise<Result<string>> {
  return attempt(async () => {
    await assertApp("website");
    const row = await getCollection(id);
    if (!row) throw new Problem("This collection no longer exists.");
    const secret = process.env.SITE_API_KEY ?? "";
    if (secret.length < 24) throw new Problem("The website is not connected (SITE_API_KEY is not set), so there is nothing to preview.");
    return `${SITE_PUBLIC_URL}/collections/${row.slug}?preview=${previewToken(secret, `collection:${row.id}`)}`;
  });
}

export async function setCollectionStatusAction(ids: number[], status: "draft" | "published" | "archived"): Promise<Result<number>> {
  return attempt(async () => {
    const user = await admin();
    const rows = await setCollectionStatus(z.array(z.number().int().positive()).max(200).parse(ids), z.enum(["draft", "published", "archived"]).parse(status), user.id);
    await done();
    return rows.length;
  });
}

export async function duplicateCollectionAction(id: number): Promise<Result<number>> {
  return attempt(async () => {
    const user = await assertApp("website");
    const copy = await duplicateCollection(id, user.id);
    revalidatePath("/website/collections", "layout");
    return copy;
  });
}
