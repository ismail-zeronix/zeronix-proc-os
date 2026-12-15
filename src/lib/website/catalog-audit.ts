import "server-only";
import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { audit } from "@/lib/audit";

/**
 * The trail of website catalogue changes, in the ZeronixOS audit_log (entity "site_product", entityId = the product):
 * one row per field changed, with the old and new value, why, the sources, and who (a person, or a person through the
 * Claude connector and which connection). Price history and rollback (lib/mcp/website-tools.ts) read it back, so the
 * portal's own price edits (product editor, Import listing) write here too.
 */

/** Fields whose changes make up a product's price history. */
export const PRICE_FIELDS = ["list_price", "sale_price", "sale_starts_at", "sale_ends_at", "price_locked"] as const;
export type PriceField = (typeof PRICE_FIELDS)[number];

export interface CatalogChange {
  productId: number;
  variantId?: number | null;
  /** list_price, sale_price, sale_starts_at, sale_ends_at, price_locked, seo_title, meta_description, h1, description, tags... */
  field: string;
  old: unknown;
  value: unknown;
}

export interface CatalogChangeMeta {
  userId: number | null;
  orgId?: number;
  /** "claude.website_update_price", "website.price_edit", "website.price_import"... */
  action: string;
  reason: string;
  sources?: string[];
  /** Set when the change came through the Claude connector: the connection (mcp_grants.id) and the tool. */
  via?: { grantId: number; tool: string } | null;
  /** A price change over 10% made with allow_large_change (the user approved it in the chat). */
  largeChange?: boolean;
  /** The audit row this change undoes. */
  rollbackOf?: number;
}

const show = (v: unknown) => (v === null || v === undefined || v === "" ? "empty" : typeof v === "string" ? v : JSON.stringify(v));

/** Writes one audit row per change and returns their ids in the same order. Call it inside the site transaction. */
export async function recordCatalogChanges(meta: CatalogChangeMeta, changes: CatalogChange[]): Promise<number[]> {
  const ids: number[] = [];
  for (const c of changes) {
    const who = meta.via ? "via Claude: " : "";
    const summary = `${who}${c.field} of website product ${c.productId}${c.variantId ? ` (variant ${c.variantId})` : ""}: ${show(c.old).slice(0, 80)} → ${show(c.value).slice(0, 80)}`;
    ids.push(
      await audit(db, {
        userId: meta.userId,
        orgId: meta.orgId,
        action: meta.action,
        entity: "site_product",
        entityId: c.productId,
        summary: summary.slice(0, 500),
        before: { field: c.field, value: c.old ?? null, variantId: c.variantId ?? null },
        after: {
          field: c.field,
          value: c.value ?? null,
          variantId: c.variantId ?? null,
          reason: meta.reason,
          sources: meta.sources ?? [],
          via: meta.via ?? null,
          largeChange: meta.largeChange ?? false,
          rollbackOf: meta.rollbackOf ?? null,
        },
      }),
    );
  }
  return ids;
}

type Snap = { field?: string; value?: unknown; variantId?: number | null; reason?: string; sources?: string[]; via?: { grantId: number; tool: string } | null; largeChange?: boolean; rollbackOf?: number | null };

export interface CatalogChangeRow {
  auditLogId: number;
  at: Date;
  action: string;
  field: string;
  variantId: number | null;
  old: unknown;
  value: unknown;
  reason: string;
  sources: string[];
  by: string | null;
  byUserId: number | null;
  via: { grantId: number; tool: string } | null;
  largeChange: boolean;
  rollbackOf: number | null;
}

function toRow(r: { id: number; at: Date; action: string; userId: number | null; before: unknown; after: unknown; by: string | null }): CatalogChangeRow {
  const b = (r.before ?? {}) as Snap;
  const a = (r.after ?? {}) as Snap;
  return {
    auditLogId: r.id,
    at: r.at,
    action: r.action,
    field: a.field ?? b.field ?? "",
    variantId: a.variantId ?? b.variantId ?? null,
    old: b.value ?? null,
    value: a.value ?? null,
    reason: a.reason ?? "",
    sources: a.sources ?? [],
    by: r.by,
    byUserId: r.userId,
    via: a.via ?? null,
    largeChange: Boolean(a.largeChange),
    rollbackOf: a.rollbackOf ?? null,
  };
}

// read when called, not at import: tests that stub the database module load this file too
const cols = () => {
  const A = schema.auditLog;
  return { id: A.id, at: A.at, action: A.action, userId: A.userId, before: A.before, after: A.after, by: schema.users.name };
};

/** A product's price changes, newest first, optionally between two times. */
export async function priceHistory(productId: number, range: { from?: Date; to?: Date } = {}): Promise<CatalogChangeRow[]> {
  const A = schema.auditLog;
  const fields = sql.join(PRICE_FIELDS.map((f) => sql`${f}`), sql`, `);
  const rows = await db
    .select(cols())
    .from(A)
    .leftJoin(schema.users, eq(schema.users.id, A.userId))
    .where(and(eq(A.entity, "site_product"), eq(A.entityId, productId), sql`${A.after}->>'field' in (${fields})`, range.from ? gte(A.at, range.from) : undefined, range.to ? lte(A.at, range.to) : undefined))
    .orderBy(desc(A.at), desc(A.id))
    .limit(500);
  return rows.map(toRow);
}

/** One catalogue change by its audit id; null when it is not a website product change. */
export async function catalogChange(auditLogId: number): Promise<(CatalogChangeRow & { productId: number }) | null> {
  const A = schema.auditLog;
  const [r] = await db
    .select({ ...cols(), entity: A.entity, entityId: A.entityId })
    .from(A)
    .leftJoin(schema.users, eq(schema.users.id, A.userId))
    .where(eq(A.id, auditLogId));
  if (!r || r.entity !== "site_product" || r.entityId === null) return null;
  return { ...toRow(r), productId: r.entityId };
}
