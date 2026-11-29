import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { searchTerms } from "@/lib/search";
import { CONTRACT_VERSION, type SiteWholesaleResponse, type SiteWholesaleRow } from "./contract";

/**
 * The public wholesale list (zeronixtech.com/wholesale): what suppliers offered in the last 14 days, brand new only, each
 * product once (its newest offer). Only product facts leave the portal: never a price, a supplier, the supplier's message
 * or stock note (it can name the supplier). "On order" offers are kept and marked; "out of stock" ones are dropped.
 */

const DAYS = 14;
export const WHOLESALE_PAGE_SIZE = 30;

/** Procurement's category keys (lib/offer-draft.ts) as buyers read them. */
const CATEGORY_NAMES: Record<string, string> = {
  laptop: "Laptops",
  desktop: "Desktops",
  workstation: "Workstations",
  "all-in-one": "All-in-ones",
  monitor: "Monitors",
  accessory: "Accessories",
  component: "Components",
  printer: "Printers",
  networking: "Networking",
  storage: "Storage",
  other: "Other IT",
};

const ORDER_NOTE = String.raw`on order|allocation|pre-?order|\yeta\y|incoming|arriving`;
const OUT_NOTE = String.raw`out of stock|sold out|\yoos\y`;

export interface WholesaleQuery {
  category?: string;
  brand?: string;
  q?: string;
  page?: number;
}

type Row = {
  product_id: number;
  category: string;
  brand: string;
  model_name: string;
  part_number: string;
  cpu: string;
  ram_gb: number | null;
  storage: string;
  display: string;
  gpu: string;
  os: string;
  spec_summary: string;
  on_order: boolean;
  received_at: Date | string;
  total: string | number;
};

/** "Core i7-1355U · 16 GB · 512 GB SSD · 15.6" FHD · RTX 4050 · Win 11 Pro", from the offer's own fields. */
function specLine(r: Row): string {
  const parts = [r.cpu, r.ram_gb ? `${r.ram_gb} GB` : "", r.storage, r.display, r.gpu, r.os].map((x) => x.trim()).filter(Boolean);
  return (parts.length ? parts.join(" · ") : r.spec_summary).slice(0, 200);
}

export async function publicWholesale(query: WholesaleQuery): Promise<SiteWholesaleResponse> {
  const page = Math.max(1, Math.min(500, Math.floor(query.page ?? 1)));
  const category = query.category && CATEGORY_NAMES[query.category] ? query.category : "";
  const brand = (query.brand ?? "").trim().slice(0, 60);

  // the newest fresh, new-condition offer of each product (not out of stock)
  const base: SQL = sql`
    SELECT DISTINCT ON (o.product_id)
      o.product_id, o.category, p.brand, p.model_name, p.part_number, p.spec_summary,
      o.cpu, o.ram_gb, o.storage, o.display, o.gpu, o.os,
      -- searchable text from product facts only (offers.search_norm holds the supplier's message, which can name them)
      regexp_replace(lower(concat_ws(' ', p.brand, p.model_name, p.part_number, o.category, o.cpu, o.ram_gb::text || 'gb',
        o.storage, o.display, o.gpu, o.os)), '[^a-z0-9]', '', 'g') AS search_norm,
      (o.stock_note ~* ${ORDER_NOTE}) AS on_order, o.received_at
    FROM offers o
    JOIN products p ON p.id = o.product_id
    WHERE o.received_at > now() - make_interval(days => ${DAYS})
      AND o.condition = 'new'
      AND NOT (o.stock_note ~* ${OUT_NOTE})
    ORDER BY o.product_id, o.received_at DESC, o.id DESC`;

  const where: SQL[] = [sql`true`];
  for (const t of searchTerms(query.q ?? "").slice(0, 6)) where.push(sql`l.search_norm LIKE ${"%" + t + "%"}`);
  const searched = sql.join(where, sql` AND `);
  const inCategory = category ? sql`AND l.category = ${category}` : sql``;
  const ofBrand = brand ? sql`AND lower(l.brand) = lower(${brand})` : sql``;

  const [rows, cats, brands] = await Promise.all([
    db.execute<Row>(sql`
      WITH l AS (${base})
      SELECT l.*, count(*) OVER () AS total FROM l
      WHERE ${searched} ${inCategory} ${ofBrand}
      ORDER BY l.received_at DESC, l.brand, l.model_name
      LIMIT ${WHOLESALE_PAGE_SIZE} OFFSET ${(page - 1) * WHOLESALE_PAGE_SIZE}`),
    db.execute<{ category: string; n: string | number; latest: Date | string }>(sql`
      WITH l AS (${base})
      SELECT l.category, count(*) AS n, max(l.received_at) AS latest FROM l WHERE ${searched} GROUP BY 1 ORDER BY 2 DESC`),
    db.execute<{ brand: string; n: string | number }>(sql`
      WITH l AS (${base})
      SELECT l.brand, count(*) AS n FROM l WHERE ${searched} ${inCategory} AND l.brand <> '' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 24`),
  ]);

  const out: SiteWholesaleRow[] = rows.rows.map((r) => ({
    id: r.product_id,
    category: CATEGORY_NAMES[r.category] ?? "Other IT",
    brand: r.brand,
    model: r.model_name,
    partNumber: r.part_number,
    specs: specLine(r),
    updatedAt: new Date(r.received_at).toISOString(),
    availability: r.on_order ? "order" : "ready",
  }));
  const latest = cats.rows.reduce<number>((m, c) => Math.max(m, new Date(c.latest).getTime()), 0);

  return {
    contract: CONTRACT_VERSION,
    rows: out,
    total: Number(rows.rows[0]?.total ?? 0),
    page,
    pageSize: WHOLESALE_PAGE_SIZE,
    categories: cats.rows.map((c) => ({ slug: c.category, name: CATEGORY_NAMES[c.category] ?? "Other IT", count: Number(c.n) })),
    brands: brands.rows.map((b) => ({ name: b.brand, count: Number(b.n) })),
    updatedAt: latest ? new Date(latest).toISOString() : null,
  };
}
