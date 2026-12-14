import "dotenv/config";
import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// The connector's tools run the normal server code; here there is no Next request around them.
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }), headers: async () => new Headers() }));
vi.mock("next/navigation", () => ({
  redirect: () => {
    throw new Error("redirect");
  },
  notFound: () => {
    throw new Error("notFound");
  },
}));

/**
 * The Website tools of the Claude connector (lib/mcp/website-tools.ts) against the local portal and website databases:
 * access, the price guards, compare-and-set, the audit trail, rollback, the site refresh and the feeds, SEO, drafts, and
 * that no procurement data leaves. Skipped without DATABASE_URL, AUTH_SECRET and SITE_DATABASE_URL.
 */
const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET && !!process.env.SITE_DATABASE_URL;

const verifier = "a".repeat(20) + "-B_c.d~" + "e".repeat(30);
const challenge = createHash("sha256").update(verifier).digest("base64url");
const PROCUREMENT = /cost|supplier|portal_?product|margin|landed|purchase|bill/i;
const keysOf = (v: unknown, out: string[] = []): string[] => {
  if (Array.isArray(v)) v.forEach((x) => keysOf(x, out));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) {
    out.push(k);
    keysOf(x, out);
  }
  return out;
};

describe.skipIf(!live)("Claude connector: Website tools (needs the test databases)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let siteDb: typeof import("@/db/site").siteDb;
  let S: typeof import("@/db/site").siteSchema;
  let eq: typeof import("drizzle-orm").eq;
  let inArray: typeof import("drizzle-orm").inArray;
  let tools: typeof import("@/lib/mcp/tools").mcpTools;
  let handleRpc: typeof import("@/lib/mcp/rpc").handleRpc;
  const tag = `ZZWEB${Date.now()}`;
  const ru = "http://localhost:4567/callback";
  let admin: number, seller: number, clientId: string;
  let brandId: number, categoryId: number, subId: number, mediaId: number, productId: number, otherId: number;
  const created: number[] = [];
  type Ctx = Parameters<(typeof tools)[number]["call"]>[1];
  let ctx: Ctx, readOnlyCtx: Ctx, sellerCtx: Ctx;
  const fetchSpy = vi.fn();

  const tool = (n: string) => tools.find((x) => x.name === n)!;
  const call = async (n: string, args: Record<string, unknown>, c: Ctx = ctx) => (await tool(n).call(args, c)).structuredContent as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const refused = (n: string, args: Record<string, unknown>, code: string) => expect(tool(n).call(args, ctx)).rejects.toMatchObject({ code });

  beforeAll(async () => {
    ({ db, schema } = await import("@/db"));
    ({ siteDb, siteSchema: S } = await import("@/db/site"));
    ({ eq, inArray } = await import("drizzle-orm"));
    tools = (await import("@/lib/mcp/tools")).mcpTools;
    ({ handleRpc } = await import("@/lib/mcp/rpc"));
    const O = await import("@/lib/mcp/oauth");
    const mk = async (name: string, role: "admin" | "sales") =>
      (await db.insert(schema.users).values({ name: `${tag}-${name}`, email: `${tag}-${name}@example.test`, passwordHash: "x", role }).returning({ id: schema.users.id }))[0].id;
    admin = await mk("admin", "admin");
    seller = await mk("seller", "sales");
    clientId = await O.registerClient("Claude Code", [ru]);
    const authOf = async (userId: number, scope: string) => {
      const code = await O.issueCode({ userId, userSv: 1, clientId, scope, redirectUri: ru, codeChallenge: challenge });
      const t = await O.exchangeCode({ code, clientId, redirectUri: ru, codeVerifier: verifier });
      return (await O.verifyAccess(`Bearer ${t.access_token}`))!;
    };
    const a = await authOf(admin, "read write");
    ctx = { auth: a, viewer: { id: admin, seesAll: true }, base: "https://portal.test" };
    const r = await authOf(admin, "read");
    readOnlyCtx = { auth: r, viewer: { id: admin, seesAll: true }, base: "https://portal.test" };
    const sl = await authOf(seller, "read write");
    sellerCtx = { auth: sl, viewer: { id: seller, seesAll: false }, base: "https://portal.test" };

    // a brand, a category with a subcategory, a picture and two published products
    [{ id: brandId }] = await siteDb.insert(S.siteBrands).values({ slug: tag.toLowerCase(), name: `${tag} Brand`, website: "https://www.example-brand.test", status: "published" }).returning({ id: S.siteBrands.id });
    [{ id: categoryId }] = await siteDb.insert(S.siteCategories).values({ slug: `${tag.toLowerCase()}-laptops`, name: `${tag} Laptops`, status: "published" }).returning({ id: S.siteCategories.id });
    [{ id: subId }] = await siteDb.insert(S.siteCategories).values({ slug: `${tag.toLowerCase()}-gaming`, name: `${tag} Gaming`, parentId: categoryId, status: "published" }).returning({ id: S.siteCategories.id });
    [{ id: mediaId }] = await siteDb.insert(S.siteMedia).values({ name: "x.png", storedName: `${tag}.png`, mime: "image/png", size: 1 }).returning({ id: S.siteMedia.id });
    const product = (n: string, mpn: string, extra: Partial<typeof S.siteProducts.$inferInsert> = {}) => ({
      slug: `${tag.toLowerCase()}-${n}`,
      name: `${tag} Laptop ${n}`,
      mpn,
      categoryId,
      brandId,
      images: [{ fileId: mediaId, alt: "front" }],
      priceMode: "public" as const,
      listPrice: "1000.00",
      status: "published" as const,
      // a procurement link: it must never come out of any tool
      portalProductId: 999_999,
      ...extra,
    });
    [{ id: productId }] = await siteDb.insert(S.siteProducts).values(product("one", `${tag}-P1`)).returning({ id: S.siteProducts.id });
    [{ id: otherId }] = await siteDb.insert(S.siteProducts).values(product("two", `${tag}-P2`, { categoryId: subId })).returning({ id: S.siteProducts.id });
    created.push(productId, otherId);

    // the site refresh goes to SITE_INTERNAL_URL: catch it instead of calling a site
    vi.stubEnv("SITE_INTERNAL_URL", "http://site.test");
    vi.stubEnv("REVALIDATE_SECRET", "x".repeat(32));
    vi.stubGlobal("fetch", async (url: string, init: { body?: string }) => {
      fetchSpy(String(url), init?.body ? JSON.parse(init.body) : null);
      return new Response("{}", { status: 200 });
    });
  });

  afterAll(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    if (siteDb) {
      await siteDb.delete(S.siteProducts).where(inArray(S.siteProducts.id, created));
      await siteDb.delete(S.siteCategories).where(inArray(S.siteCategories.id, [subId, categoryId].filter(Boolean)));
      await siteDb.delete(S.siteBrands).where(eq(S.siteBrands.id, brandId));
      await siteDb.delete(S.siteMedia).where(eq(S.siteMedia.id, mediaId));
    }
    const { pool } = await import("@/db");
    await pool.end();
    const { sitePool } = (await import("@/db/site")) as unknown as { sitePool?: { end(): Promise<void> } };
    await sitePool?.end().catch(() => undefined);
  });

  it("offers the tools only with the Website app; others get NO_ACCESS, read-only connections cannot write", async () => {
    const offered = tools.filter((t) => t.allowed(sellerCtx.auth)).map((t) => t.name);
    expect(offered.filter((n) => n.startsWith("website_"))).toEqual([]);
    // what the route does for a known tool the person may not use
    const server = {
      tools: tools.filter((t) => t.allowed(sellerCtx.auth)),
      canWrite: true,
      run: async () => ({ content: [] }),
      denied: (name: string) => tools.find((t) => t.name === name && !t.allowed(sellerCtx.auth))?.deniedText,
    };
    const r = (await handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "website_update_price" } }, server)) as { result: { isError: boolean; content: { text: string }[] } };
    expect(r.result.isError).toBe(true);
    expect(r.result.content[0].text).toMatch(/^NO_ACCESS: website_update_price needs the Website app/);

    const all = tools.filter((t) => t.allowed(ctx.auth)).map((t) => t.name);
    expect(all).toEqual(expect.arrayContaining(["website_catalogue_summary", "website_products", "website_product_get", "website_price_history", "website_categories", "website_update_price", "website_set_price_lock", "website_update_seo", "website_create_draft_product", "website_rollback_price"]));
    const ro = (await handleRpc({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "website_update_price" } }, { tools: tools.filter((t) => t.allowed(readOnlyCtx.auth)), canWrite: readOnlyCtx.auth.write, run: async () => ({ content: [] }) })) as { result: { isError: boolean; content: { text: string }[] } };
    expect(ro.result.content[0].text).toMatch(/read only/);
  });

  it("reads the catalogue without any procurement data", async () => {
    const summary = await call("website_catalogue_summary", {});
    expect(summary.byBrand.some((b: { brandId: number }) => b.brandId === brandId)).toBe(true);
    const list = await call("website_products", { brand: brandId, limit: 1 });
    expect(list.total).toBe(2);
    expect(list.products).toHaveLength(1);
    const page2 = await call("website_products", { brand: brandId, limit: 1, cursor: list.nextCursor });
    expect(page2.products[0].productId).not.toBe(list.products[0].productId);
    expect(page2.nextCursor).toBeUndefined();
    // a parent category includes its subcategory; a sku finds the product
    expect((await call("website_products", { category: categoryId })).total).toBe(2);
    expect((await call("website_product_get", { sku: `${tag}-P2` })).subcategory).toBe(`${tag} Gaming`);
    const full = await call("website_product_get", { product_id: productId });
    expect(full).toMatchObject({ productId, listPriceAedInclVat: "1000.00", priceAedInclVat: "1000.00", priceShown: true, status: "published" });
    expect(full.structuredData.offer).toMatchObject({ price: "1000.00", valueAddedTaxIncluded: true });
    const tree = await call("website_categories", {});
    expect(tree.categories.find((c: { categoryId: number }) => c.categoryId === categoryId).subcategories[0].categoryId).toBe(subId);
    for (const out of [summary, list, full, tree]) {
      expect(keysOf(out).filter((k) => PROCUREMENT.test(k))).toEqual([]);
      expect(JSON.stringify(out)).not.toContain("999999");
    }
  });

  it("changes a price: audited, re-read, site refreshed, same price on the page, JSON-LD and feeds", async () => {
    fetchSpy.mockClear();
    const r = await call("website_update_price", { product_id: productId, expected_current_price_aed: 1000, new_price_aed: 1050, reason: "Distributor list price went up", source_urls: ["https://example.test/price"] });
    expect(r).toMatchObject({ oldPriceAedInclVat: "1000.00", newPriceAedInclVat: "1050.00", changePct: 5, siteRefreshed: true });
    expect(r.product.listPriceAedInclVat).toBe("1050.00");
    expect(fetchSpy).toHaveBeenCalledWith("http://site.test/api/revalidate", { tags: ["catalog"] });

    const [row] = await db.select().from(schema.auditLog).where(eq(schema.auditLog.id, r.auditLogId));
    expect(row).toMatchObject({ userId: admin, action: "claude.website_update_price", entity: "site_product", entityId: productId });
    expect(row.before).toMatchObject({ field: "list_price", value: "1000.00" });
    expect(row.after).toMatchObject({ field: "list_price", value: "1050.00", reason: "Distributor list price went up", sources: ["https://example.test/price"], via: { grantId: ctx.auth.grantId, tool: "website_update_price" } });

    const { publicProduct } = await import("@/lib/website/site-catalog");
    const { publicMerchantFeed } = await import("@/lib/website/merchant");
    const { portalOpenAIFeed } = await import("@/lib/website/openai-feed");
    const page = await publicProduct(`${tag.toLowerCase()}-one`);
    expect(page?.price).toBe("1050.00");
    const merchant = (await publicMerchantFeed()).items.find((i) => i.link.endsWith(`${tag.toLowerCase()}-one`));
    expect(merchant?.price).toBe("1050.00");
    const openai = (await portalOpenAIFeed()).find((x) => x.url.endsWith(`${tag.toLowerCase()}-one`));
    expect(openai?.price).toBe("1050.00 AED");

    // the same call again changes nothing (idempotent), with no new audit row
    const again = await call("website_update_price", { product_id: productId, expected_current_price_aed: 1000, new_price_aed: 1050, reason: "retry" });
    expect(again).toMatchObject({ unchanged: true });
  });

  it("refuses each guard with its code", async () => {
    await refused("website_update_price", { product_id: productId, expected_current_price_aed: 999, new_price_aed: 1060, reason: "stale read" }, "CONFLICT");
    await refused("website_update_price", { product_id: productId, expected_current_price_aed: 1050, new_price_aed: 2000, reason: "too far" }, "CHANGE_TOO_LARGE");
    await refused("website_update_price", { product_id: productId, expected_current_price_aed: 1050, new_price_aed: 0, reason: "zero" }, "INVALID_PRICE");
    await refused("website_update_price", { product_id: productId, expected_current_price_aed: 1050, new_price_aed: "abc", reason: "text" }, "INVALID_PRICE");

    await call("website_set_price_lock", { product_id: productId, locked: true, reason: "Tender price agreed" });
    await refused("website_update_price", { product_id: productId, expected_current_price_aed: 1050, new_price_aed: 1060, reason: "try" }, "PRICE_LOCKED");
    await call("website_set_price_lock", { product_id: productId, locked: false, reason: "Tender over" });

    await siteDb.update(S.siteProducts).set({ salePrice: "990.00", saleEndsAt: new Date(Date.now() + 86400_000) }).where(eq(S.siteProducts.id, productId));
    const onSale = await call("website_product_get", { product_id: productId });
    expect(onSale).toMatchObject({ priceAedInclVat: "990.00", compareAtPriceAedInclVat: "1050.00", promoActive: true });
    const { publicProduct } = await import("@/lib/website/site-catalog");
    expect(await publicProduct(`${tag.toLowerCase()}-one`)).toMatchObject({ price: "990.00", compareAtPrice: "1050.00" });
    // the feeds: Google gets the regular price plus sale_price, ChatGPT the price a buyer pays now
    const { publicMerchantFeed } = await import("@/lib/website/merchant");
    const { portalOpenAIFeed } = await import("@/lib/website/openai-feed");
    expect((await publicMerchantFeed()).items.find((i) => i.link.endsWith(`${tag.toLowerCase()}-one`))).toMatchObject({ price: "1050.00", salePrice: "990.00" });
    expect((await portalOpenAIFeed()).find((x) => x.url.endsWith(`${tag.toLowerCase()}-one`))?.price).toBe("990.00 AED");
    await refused("website_update_price", { product_id: productId, expected_current_price_aed: 1050, new_price_aed: 1060, reason: "try" }, "PROMO_ACTIVE");
    await siteDb.update(S.siteProducts).set({ salePrice: null, saleEndsAt: null }).where(eq(S.siteProducts.id, productId));
  });

  it("lets exactly one of two racing changes win", async () => {
    const both = await Promise.allSettled([
      tool("website_update_price").call({ product_id: otherId, expected_current_price_aed: 1000, new_price_aed: 1010, reason: "race A" }, ctx),
      tool("website_update_price").call({ product_id: otherId, expected_current_price_aed: 1000, new_price_aed: 1020, reason: "race B" }, ctx),
    ]);
    expect(both.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const lost = both.find((x) => x.status === "rejected") as PromiseRejectedResult;
    expect(lost.reason).toMatchObject({ code: "CONFLICT" });
  });

  it("lists the history and rolls a change back through the same guards", async () => {
    const h = await call("website_price_history", { product_id: productId });
    const change = h.changes.find((c: { field: string; new: string }) => c.field === "list_price" && c.new === "1050.00");
    expect(change).toMatchObject({ old: "1000.00", reason: "Distributor list price went up", via: expect.stringContaining("website_update_price") });
    expect(h.changes.some((c: { field: string }) => c.field === "price_locked")).toBe(true);
    const r = await call("website_rollback_price", { product_id: productId, audit_log_id: change.auditLogId, reason: "Wrong source" });
    expect(r).toMatchObject({ rolledBack: change.auditLogId, newPriceAedInclVat: "1000.00" });
    const after = await call("website_price_history", { product_id: productId });
    expect(after.changes[0]).toMatchObject({ action: "claude.website_rollback_price", rollbackOf: change.auditLogId, old: "1050.00", new: "1000.00" });
  });

  it("updates SEO with compare-and-set, sanitises, never touches the slug", async () => {
    const p = await call("website_product_get", { product_id: productId });
    const r = await call("website_update_seo", {
      product_id: productId,
      expected_updated_at: p.updatedAt,
      seo_title: "x".repeat(64),
      meta_description: "A short description.",
      h1: `${tag} Laptop One for offices`,
      description: "Fast laptop.\n\n<script>alert(1)</script>",
      image_alt_texts: { [String(mediaId)]: "Front view" },
      tags: ["office", "office", "14-inch"],
      related_product_ids: [otherId],
      reason: "SEO pass",
    });
    expect(r.warnings).toHaveLength(1);
    expect(r.changes.map((c: { field: string }) => c.field)).toEqual(expect.arrayContaining(["seo_title", "meta_description", "h1", "description", "image_alt_texts", "tags", "related_product_ids"]));
    const [row] = await siteDb.select().from(S.siteProducts).where(eq(S.siteProducts.id, productId));
    expect(row.slug).toBe(`${tag.toLowerCase()}-one`);
    expect(row.summaryHtml).not.toContain("<script");
    expect(row.tags).toEqual(["office", "14-inch"]);
    const { publicProduct } = await import("@/lib/website/site-catalog");
    const page = await publicProduct(row.slug);
    expect(page?.h1).toBe(`${tag} Laptop One for offices`);
    expect(page?.related[0]?.slug).toBe(`${tag.toLowerCase()}-two`);

    // the old updatedAt no longer matches
    await refused("website_update_seo", { product_id: productId, expected_updated_at: p.updatedAt, seo_title: "Another", reason: "late" }, "CONFLICT");
    await expect(tool("website_update_seo").call({ product_id: productId, expected_updated_at: r.product.updatedAt, slug: "new-address", reason: "try" }, ctx)).rejects.toThrow(/slug/);
    await refused("website_update_seo", { product_id: productId, expected_updated_at: r.product.updatedAt, seo_title: "x".repeat(71), reason: "long" }, "INVALID_INPUT");
  });

  it("creates drafts only, and refuses duplicates and foreign picture links", async () => {
    await expect(tool("website_create_draft_product").call({ name: `${tag} New`, brand: brandId, mpn: `${tag}-P3`, category: categoryId, status: "published", reason: "new model" }, ctx)).rejects.toThrow(/status/);
    await expect(tool("website_create_draft_product").call({ name: `${tag} New`, brand: brandId, mpn: `${tag}-P3`, category: categoryId, publish: true, reason: "new model" }, ctx)).rejects.toThrow(/publish/);
    const d = await call("website_create_draft_product", { name: `${tag} New`, brand: `${tag} Brand`, mpn: `${tag}-P3`, category: `${tag.toLowerCase()}-laptops`, subcategory: subId, price_aed_incl_vat: 2500, description: "**Bold**", reason: "new model" });
    created.push(d.productId);
    expect(d).toMatchObject({ created: true, status: "draft" });
    const [row] = await siteDb.select().from(S.siteProducts).where(eq(S.siteProducts.id, d.productId));
    expect(row).toMatchObject({ status: "draft", categoryId: subId, listPrice: "2500.00" });
    await refused("website_create_draft_product", { name: "Something else", brand: brandId, mpn: `${tag}-p3`, category: categoryId, reason: "dup mpn" }, "DUPLICATE");
    await refused("website_create_draft_product", { name: `${tag} laptop ONE`, brand: brandId, mpn: `${tag}-P9`, category: categoryId, reason: "dup name" }, "DUPLICATE");
    await refused("website_create_draft_product", { name: `${tag} Other`, brand: brandId, mpn: `${tag}-P8`, category: categoryId, image_urls: ["https://cdn.elsewhere.test/a.png"], reason: "pics" }, "IMAGE_SOURCE_NOT_ALLOWED");
    const trail = await db.select({ action: schema.auditLog.action }).from(schema.auditLog).where(eq(schema.auditLog.entityId, d.productId));
    expect(trail.map((t) => t.action)).toContain("claude.website_create_draft_product");
  });
});
