import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  primaryKey,
  pgPolicy,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import type { ChatCard } from "@/lib/chat/types";
import type { Grant, SettingLock } from "@/lib/access/resolve";
import type { SellerSnapshot } from "@/lib/seller-types";
import type { ImportMade } from "@/lib/import-center/made";
import type { ItemUnit } from "@/lib/item-units";

/**
 * Organisations (tenants): one row per customer company. Every new table carries organization_id, and the accounting tables also get
 * the org_isolation row-level-security policy (see lib/org.ts). They are enforced when the app connects as the non-owner
 * role zx_app with FORCE ROW LEVEL SECURITY (SaaS, scripts/db-roles.sql); a superuser connection (local development) skips them.
 * Our TRN stays in settings (quote_trn) and the trade licence in brand_profile: read them through orgProfile().
 */
export const organizations = pgTable("organizations", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  legalName: text("legal_name").notNull().default(""),
  /** ISO country code: decides the tax regime and chart-of-accounts template. */
  country: text("country").notNull().default("AE"),
  baseCurrency: text("base_currency").notNull().default("AED"),
  taxRegime: text("tax_regime", { enum: ["AE_VAT", "OM_VAT"] }).notNull().default("AE_VAT"),
  /** UAE: emirate of the fixed establishment, where standard-rated sales are reported (VAT 201 box 1). */
  emirate: text("emirate").notNull().default("dubai"),
  /** The first day the company is registered for VAT; null = not registered: no VAT on its papers, and VAT it pays is part of the cost. */
  vatFrom: date("vat_from"),
  /** 1 = January (UAE); India runs April to March (4). */
  fiscalYearStartMonth: integer("fiscal_year_start_month").notNull().default(1),
  timezone: text("timezone").notNull().default("Asia/Dubai"),
  status: text("status", { enum: ["active", "suspended"] }).notNull().default("active"),
  // ---- billing (SaaS, manual invoices: lib/billing.ts) ----
  /** trial (until trialEndsOn, or open when null), paid (until paidUntil), free (never ends). */
  plan: text("plan", { enum: ["trial", "paid", "free"] }).notNull().default("trial"),
  trialEndsOn: date("trial_ends_on"),
  paidUntil: date("paid_until"),
  /** What it pays a month, AED before VAT (shown in the console and the reminders); null = not set. */
  priceMonthly: numeric("price_monthly", { precision: 12, scale: 2, mode: "number" }),
  billingNote: text("billing_note").notNull().default(""),
  /** Why it is paused: "unpaid" when the billing job paused it (a recorded payment then reactivates it), else "". */
  pausedReason: text("paused_reason").notNull().default(""),
  /** The last reminder sent (lib/billing.ts reminderFor), so each one goes once. */
  billingReminder: text("billing_reminder").notNull().default(""),
  /**
   * Closing the organisation (platform console): the day from which its data may be deleted for good. Set 30 days
   * ahead on a paused organisation; the console then offers the final delete (platform_delete_org()). Null = staying.
   */
  deleteAfter: date("delete_after"),
  /** The industry picked at set-up (lib/industries.ts): a starting template only, kept for reference. Nothing branches on it. */
  industry: text("industry"),
  /** The set-up wizard (/welcome): open = the owner is sent there and staff wait, later = put off (home reminds), done. */
  setupState: text("setup_state", { enum: ["open", "later", "done"] }).notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [
  // an organisation sees its own row only (the platform console reads all of them through its own database role)
  pgPolicy("org_self", {
    for: "all",
    using: sql`id = nullif(current_setting('app.org_id', true), '')::int`,
    withCheck: sql`id = nullif(current_setting('app.org_id', true), '')::int`,
  }),
]);

/**
 * The organisation (tenant) a row belongs to. Filled in by the database from app.org_id, which the connection pool sets
 * for every query (src/db/index.ts), so inserts never name it; with no organisation set the insert fails (fail closed).
 */
const ORG_SETTING = sql`nullif(current_setting('app.org_id', true), '')::int`;
const orgId = () =>
  integer("organization_id")
    .notNull()
    .default(ORG_SETTING)
    .references(() => organizations.id);
/** For rows that may belong to no organisation (an error on the sign-in page). */
const orgIdNullable = () =>
  integer("organization_id")
    .default(ORG_SETTING)
    .references(() => organizations.id);

/**
 * The currency a document is in. The database fills it in with the company's own (trigger doc_currency, migration 0006),
 * so nothing that makes a document has to remember it. Every company has one currency today.
 */
const docCurrency = () => text("currency").notNull().default("");

/** Row-level security for a tenant table: rows of the organisation set by withOrg() (app.org_id) only. */
const orgPolicy = () =>
  pgPolicy("org_isolation", {
    for: "all",
    using: sql`organization_id = ${ORG_SETTING}`,
    withCheck: sql`organization_id = ${ORG_SETTING}`,
  });

/**
 * A company's own roles: a copy of a ready role (src/modules/roles.ts) with only the rights that differ from it. Shown
 * under its own name; everything that asks "is this an admin" looks at the ready role behind it (users.role).
 */
export const roles = pgTable(
  "roles",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    name: text("name").notNull(),
    base: text("base", { enum: ["admin", "accountant", "sales", "store"] }).notNull(),
    /** Right → allowed or not, only where it differs from the base. */
    changes: jsonb("changes").$type<Record<string, boolean>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("roles_name_uq").on(t.organizationId, sql`lower(${t.name})`), orgPolicy()],
);

/**
 * What the platform gave a company: its package, what that held, the exceptions for this company, the settings it fixed
 * and the limits. Written by the platform console only; the app's own role may read it, never change it (db/roles.ts).
 * No row = no extras, only what every company always has.
 */
export const orgAccess = pgTable(
  "org_access",
  {
    organizationId: integer("organization_id")
      .primaryKey()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** platform_packages.key, for the name and the price. */
    package: text("package").notNull().default(""),
    /** The package's features as given: a package may change for new companies only. */
    features: text("features").array().notNull().default(sql`'{}'::text[]`),
    /** Feature → on or off for this company, with the last day when it is a trial. */
    exceptions: jsonb("exceptions").$type<Record<string, Grant>>().notNull().default({}),
    /** Setting → the value the platform fixed, or hidden. */
    locks: jsonb("locks").$type<Record<string, SettingLock>>().notNull().default({}),
    /** Show the features it does not have as "Ask for this" in its settings. */
    showMore: boolean("show_more").notNull().default(false),
    /** Most active people; null = no limit. */
    userLimit: integer("user_limit"),
    /** File storage in MB; null = no limit. */
    storageMb: integer("storage_mb"),
    /** Emails a day sent for it; null = no limit. */
    emailsPerDay: integer("emails_per_day"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  () => [orgPolicy()],
);

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  organizationId: orgId(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  /** The ready role (src/modules/roles.ts); with a role of the company's own, the ready role it was copied from. */
  role: text("role", { enum: ["owner", "admin", "accountant", "sales", "store"] }).notNull().default("sales"),
  /** The company's own role, when they have one. */
  roleId: integer("role_id").references(() => roles.id),
  isActive: boolean("is_active").notNull().default(true),
  /** Raised to sign the user out everywhere (password change, deactivation, "Sign out everywhere"): see lib/auth/token.ts. */
  sessionVersion: integer("session_version").notNull().default(1),
  /** For a sales role: "own" = the records they are on (and what hangs off them), "all" = everyone's. Other roles see all. */
  dataScope: text("data_scope", { enum: ["own", "all"] }).notNull().default("own"),
  /** Their monthly sales target before VAT, in the company's currency; null = none (the home's target ring and the team table). */
  monthlyTarget: numeric("monthly_target", { precision: 14, scale: 3, mode: "number" }),
  /** Shown in the email signature. */
  jobTitle: text("job_title").notNull().default(""),
  phone: text("phone").notNull().default(""),
  mobile: text("mobile").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
},
  // one owner per company: handing over moves the role, never copies it
  (t) => [uniqueIndex("users_one_owner_uq").on(t.organizationId).where(sql`role = 'owner'`), orgPolicy()]);

/**
 * Item categories: one flat list per organisation that groups items in lists, filters and reports. They never decide a
 * ledger account. A category presets what a new item in it is like (kind, unit, VAT code, stock and serial tracking).
 */
export const itemCategories = pgTable(
  "item_categories",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    name: text("name").notNull(),
    sort: integer("sort").notNull().default(0),
    kind: text("kind", { enum: ["goods", "service"] }).notNull().default("goods"),
    unit: text("unit").notNull().default(""),
    taxCode: text("tax_code").notNull().default("SR"),
    trackStock: boolean("track_stock").notNull().default(false),
    trackSerials: boolean("track_serials").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("item_categories_name_uq").on(t.organizationId, sql`lower(${t.name})`), orgPolicy()],
);

/**
 * What a company sells or buys again and again: goods (a trader's stock items, optionally tracked by quantity and serial
 * number) or services. Document lines may point at an item (item_id); a line typed by hand still works as before.
 * on_hand / stock_value / avg_cost are kept by the stock engine (lib/inventory) and only change with a stock move.
 */
export const items = pgTable(
  "items",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    /** Our code for it; ITM-00001 when left blank. Unique per organisation, whatever the case. */
    sku: text("sku").notNull(),
    name: text("name").notNull(),
    /** Shown on quotes and invoices under the name. */
    description: text("description").notNull().default(""),
    categoryId: integer("category_id").references(() => itemCategories.id, { onDelete: "set null" }),
    brand: text("brand").notNull().default(""),
    partNumber: text("part_number").notNull().default(""),
    /** The part number without spaces, dashes or case (lib/items.ts partNorm), to match documents and supplier lines. */
    partNorm: text("part_norm").notNull().default(""),
    /** pcs, hour, day, job... (lib/items.ts UNITS). */
    unit: text("unit").notNull().default("pcs"),
    /** The code scanned for one of its own unit. Unique in the company, across every item and unit (checked when saved). */
    barcode: text("barcode").notNull().default(""),
    /** Bigger units it is also bought and sold in, each with its own price and barcode (lib/item-units.ts). */
    units: jsonb("units").$type<ItemUnit[]>().notNull().default([]),
    kind: text("kind", { enum: ["goods", "service"] }).notNull().default("goods"),
    trackStock: boolean("track_stock").notNull().default(false),
    trackSerials: boolean("track_serials").notNull().default(false),
    /** Selling and buying price per unit in AED, before VAT; only a suggestion for new lines. */
    salePrice: numeric("sale_price", { precision: 15, scale: 3, mode: "number" }),
    purchasePrice: numeric("purchase_price", { precision: 15, scale: 3, mode: "number" }),
    taxCode: text("tax_code").notNull().default("SR"),
    /** Warn when what is available falls below this. Empty = no warning. */
    reorderLevel: numeric("reorder_level", { precision: 13, scale: 3, mode: "number" }),
    onHand: numeric("on_hand", { precision: 13, scale: 3, mode: "number" }).notNull().default(0),
    stockValue: numeric("stock_value", { precision: 15, scale: 3, mode: "number" }).notNull().default(0),
    avgCost: numeric("avg_cost", { precision: 18, scale: 6, mode: "number" }).notNull().default(0),
    isActive: boolean("is_active").notNull().default(true),
    notes: text("notes").notNull().default(""),
    /**
     * When someone who manages items looked at it. Null: made from a document by someone else, waiting in Items › New
     * items to check, where it is kept or merged into the item it duplicates (lib/items-merge.ts).
     */
    checkedAt: timestamp("checked_at", { withTimezone: true }).defaultNow(),
    checkedBy: integer("checked_by").references(() => users.id, { onDelete: "set null" }),
    /** Other names and codes it was entered under (kept from items merged into it); the item field finds it by them. */
    aliases: text("aliases").array().notNull().default(sql`'{}'::text[]`),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("items_sku_uq").on(t.organizationId, sql`lower(${t.sku})`),
    index("items_category_idx").on(t.organizationId, t.categoryId),
    index("items_part_norm_idx").on(t.organizationId, t.partNorm),
    uniqueIndex("items_barcode_uq").on(t.organizationId, t.barcode).where(sql`${t.barcode} <> ''`),
    index("items_units_idx").using("gin", t.units.op("jsonb_path_ops")),
    index("items_name_trgm").using("gin", t.name.op("gin_trgm_ops")),
    check("items_service_no_stock", sql`${t.kind} = 'goods' OR (${t.trackStock} = false AND ${t.trackSerials} = false)`),
    check("items_serials_need_stock", sql`${t.trackSerials} = false OR ${t.trackStock} = true`),
    orgPolicy(),
  ],
);

/**
 * The stock ledger: every unit in or out of a tracked item, written in the transaction that saves its document (bill,
 * invoice, credit or debit note, adjustment) together with its journal entry. Rows are never changed, except a sale's
 * uncosted_qty going down as later stock gives those units a cost; a voided or corrected document writes "void" rows that
 * take its own back (those are then marked voided). Average cost is
 * worked out in saving order (id), and each row keeps the value it moved, so the sum of values on any date is the
 * Inventory account on that date.
 */
export const stockMoves = pgTable(
  "stock_moves",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
    date: date("date").notNull(),
    /** opening, purchase, sale, sale_return, purchase_return, adjust_in, adjust_out, settle, void (lib/inventory/costing.ts). */
    kind: text("kind").notNull(),
    /** Units: + in, − out; 0 on a settle row (it only gives earlier units their cost). */
    qty: numeric("qty", { precision: 13, scale: 3, mode: "number" }).notNull(),
    unitCost: numeric("unit_cost", { precision: 18, scale: 6, mode: "number" }).notNull().default(0),
    /** Value in AED: + into stock, − out of it. */
    value: numeric("value", { precision: 15, scale: 3, mode: "number" }).notNull(),
    sourceType: text("source_type").notNull(),
    sourceId: integer("source_id").notNull(),
    /** The document line (bill_items, invoice_items, credit_note_items, debit_note_items, stock_adjustment_lines). */
    sourceLineId: integer("source_line_id"),
    entryId: integer("entry_id").references(() => journalEntries.id),
    /** Sold beyond what was in stock: units still waiting for a cost (the next stock in settles them, oldest first). */
    uncostedQty: numeric("uncosted_qty", { precision: 13, scale: 3, mode: "number" }).notNull().default(0),
    /** A settle row: the sale it gave a cost to. */
    settlesMoveId: integer("settles_move_id").references((): AnyPgColumn => stockMoves.id),
    /** A return or void: the row it takes back. */
    returnOfMoveId: integer("return_of_move_id").references((): AnyPgColumn => stockMoves.id),
    /** Taken back by a void row: its document was voided, or corrected and moved again. */
    voided: boolean("voided").notNull().default(false),
    /** The item's stock after this row, in saving order. */
    qtyAfter: numeric("qty_after", { precision: 13, scale: 3, mode: "number" }).notNull(),
    valueAfter: numeric("value_after", { precision: 15, scale: 3, mode: "number" }).notNull(),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("stock_moves_item_idx").on(t.organizationId, t.itemId, t.id),
    index("stock_moves_source_idx").on(t.organizationId, t.sourceType, t.sourceId),
    index("stock_moves_date_idx").on(t.organizationId, t.date),
    index("stock_moves_uncosted_idx").on(t.organizationId, t.itemId).where(sql`${t.uncostedQty} > 0`),
    uniqueIndex("stock_moves_line_uq").on(t.organizationId, t.sourceType, t.sourceId, t.sourceLineId, t.kind).where(sql`${t.sourceLineId} IS NOT NULL AND ${t.kind} NOT IN ('settle', 'void') AND NOT ${t.voided}`),
    orgPolicy(),
  ],
);

/** One serial number of an item: where it is now (in stock, sold, back with the supplier...) and how it came in. */
export const stockSerials = pgTable(
  "stock_serials",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
    serial: text("serial").notNull(),
    /** Upper case, no spaces: how serials are matched. */
    serialNorm: text("serial_norm").notNull(),
    status: text("status", { enum: ["in_stock", "sold", "returned", "written_off"] }).notNull(),
    /** The move that brought it in; empty when it was sold before it was received. */
    receivedMoveId: integer("received_move_id").references(() => stockMoves.id),
    lastMoveId: integer("last_move_id").references(() => stockMoves.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("stock_serials_uq").on(t.organizationId, t.itemId, t.serialNorm), index("stock_serials_norm_idx").on(t.organizationId, t.serialNorm), orgPolicy()],
);

/** Which serials each move carried: the history behind a warranty lookup. */
export const stockMoveSerials = pgTable(
  "stock_move_serials",
  {
    organizationId: orgId(),
    moveId: integer("move_id")
      .notNull()
      .references(() => stockMoves.id),
    serialId: integer("serial_id")
      .notNull()
      .references(() => stockSerials.id),
  },
  (t) => [primaryKey({ columns: [t.moveId, t.serialId] }), index("stock_move_serials_serial_idx").on(t.serialId), orgPolicy()],
);

/**
 * A stock adjustment (SA-2027-0001): the opening count, a stock count, or goods written off. Its value goes against
 * `offset`: stock adjustments, or for the opening count opening balance equity (first day of the books) or cost of goods sold.
 */
export const stockAdjustments = pgTable(
  "stock_adjustments",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    number: text("number").notNull(),
    date: date("date").notNull(),
    kind: text("kind", { enum: ["opening", "count", "write_off"] }).notNull(),
    reason: text("reason").notNull().default(""),
    offset: text("offset", { enum: ["stock_adjustments", "opening_equity", "cogs"] }).notNull().default("stock_adjustments"),
    status: text("status", { enum: ["posted", "void"] }).notNull().default("posted"),
    totalValue: numeric("total_value", { precision: 15, scale: 3, mode: "number" }).notNull().default(0),
    voidReason: text("void_reason"),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("stock_adjustments_number_uq").on(t.organizationId, t.number), orgPolicy()],
);

export const stockAdjustmentLines = pgTable(
  "stock_adjustment_lines",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    adjustmentId: integer("adjustment_id")
      .notNull()
      .references(() => stockAdjustments.id, { onDelete: "cascade" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id),
    position: integer("position").notNull().default(0),
    /** Units added (+) or taken out (−). */
    qty: numeric("qty", { precision: 13, scale: 3, mode: "number" }).notNull(),
    /** On a count: what was counted (qty is then counted − on hand). */
    countedQty: numeric("counted_qty", { precision: 13, scale: 3, mode: "number" }),
    /** Cost per unit of what comes in; empty = the average cost. Units going out always leave at average cost. */
    unitCost: numeric("unit_cost", { precision: 18, scale: 6, mode: "number" }),
    serials: text("serials").array().notNull().default(sql`'{}'::text[]`),
  },
  (t) => [index("stock_adjustment_lines_adj_idx").on(t.adjustmentId, t.position), orgPolicy()],
);

export const settings = pgTable("settings", {
  organizationId: orgId(),
  key: text("key").notNull(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .default(sql`now()`),
  updatedBy: integer("updated_by").references(() => users.id, { onDelete: "set null" }),
},
  (t) => [primaryKey({ columns: [t.organizationId, t.key] }), orgPolicy()]);

/** A to-do for one person. `relatedType`/`relatedId` link it to a deal or company once Sales exists. */
export const tasks = pgTable(
  "tasks",
  {
    organizationId: orgId(),
    id: serial("id").primaryKey(),
    title: text("title").notNull(),
    notes: text("notes").notNull().default(""),
    /** Calendar day (UAE) it is due; null = no date. */
    dueDate: date("due_date"),
    priority: text("priority", { enum: ["normal", "high"] }).notNull().default("normal"),
    status: text("status", { enum: ["open", "done"] }).notNull().default("open"),
    assignedTo: integer("assigned_to")
      .notNull()
      .references(() => users.id),
    createdBy: integer("created_by")
      .notNull()
      .references(() => users.id),
    relatedType: text("related_type"),
    relatedId: integer("related_id"),
    /** Project checklist only (related_type "project"): its group (lib/projects.ts CHECKLIST_GROUPS), order inside the group, */
    checklistGroup: text("checklist_group"),
    position: integer("position"),
    /** must be done before the project can be marked completed, */
    required: boolean("required").notNull().default(false),
    /** and days after the project start (work, handover) or after the project was opened (survey) it is due. */
    offsetDays: integer("offset_days"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("tasks_assignee_idx").on(t.assignedTo, t.status, t.dueDate), orgPolicy()],
);

/** Company branding used in email signatures. One row (id = 1), edited by an admin. */
export const brandProfile = pgTable("brand_profile", {
  /** One row per organisation (always 1, kept for older code). */
  id: integer("id").notNull().default(1),
  organizationId: orgId().primaryKey(),
  company: text("company").notNull().default(""),
  tagline: text("tagline").notNull().default(""),
  address: text("address").notNull().default(""),
  website: text("website").notNull().default(""),
  mainPhone: text("main_phone").notNull().default(""),
  /** Where the logo sits in the signature. */
  layout: text("layout", { enum: ["left", "right", "top", "below"] }).notNull().default("left"),
  color: text("color").notNull().default("#2a78d6"),
  disclaimer: text("disclaimer").notNull().default(""),
  /** Logo as base64 (PNG, JPG or WebP, small). Empty = text mark. */
  logoB64: text("logo_b64").notNull().default(""),
  logoMime: text("logo_mime").notNull().default(""),
  /** Template, divider line, fonts, colours and the corporate-template text lines (BrandStyle in lib/signature.ts). */
  style: jsonb("style").$type<Record<string, unknown>>().notNull().default({}),
  // ---- customer documents (proposals, quotes): contact lines, and images an admin uploads ----
  docEmail: text("doc_email").notNull().default(""),
  tradeLicense: text("trade_license").notNull().default(""),
  /** The logo in white, for the dark proposal cover. */
  logoDarkB64: text("logo_dark_b64").notNull().default(""),
  logoDarkMime: text("logo_dark_mime").notNull().default(""),
  /** The authorised signatory's signature and the company stamp, printed on proposals (PNG with a transparent background). */
  signatureB64: text("signature_b64").notNull().default(""),
  signatureMime: text("signature_mime").notNull().default(""),
  stampB64: text("stamp_b64").notNull().default(""),
  stampMime: text("stamp_mime").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
},
  () => [orgPolicy()]);

/** Every email sent from the portal: who, to how many people, and when. Used for the daily send limit and, later, the CRM timeline. */
export const mailSentLog = pgTable(
  "mail_sent_log",
  {
    organizationId: orgId(),
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toAddresses: text("to_addresses").notNull().default(""),
    subject: text("subject").notNull().default(""),
    messageId: text("message_id").notNull().default(""),
    recipients: integer("recipients").notNull().default(1),
    /** The paper it carried ("invoice", 12), so the paper can say when it was last sent. */
    docType: text("doc_type").notNull().default(""),
    docId: integer("doc_id"),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("mail_sent_user_idx").on(t.userId, t.sentAt), index("mail_sent_doc_idx").on(t.organizationId, t.docType, t.docId), orgPolicy()],
);

// ---------- Sales ----------

/**
 * A company (or person) we deal with: prospect, customer, supplier or several of these at once. Kept once, so what they
 * owe us and what we owe them is one question. What it is to us stands in contact_customers and contact_suppliers.
 * Written only through lib/contacts/save.ts (tests/contacts.test.ts watches it).
 */
export const contacts = pgTable(
  "contacts",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    /** The legal name, as on a tax invoice. */
    name: text("name").notNull(),
    nameAr: text("name_ar").notNull().default(""),
    /** The language of their papers (lib/paper-words.ts); empty = the company's usual one (Settings › Paper design). */
    paperLang: text("paper_lang").notNull().default(""),
    /** Lower-case name without spaces/punctuation, to spot duplicates ("ABC Trading LLC" = "abc trading llc"). */
    nameNorm: text("name_norm").notNull(),
    industry: text("industry").notNull().default(""),
    /** Tax number as their own country calls it: TRN (UAE), VATIN (Oman). */
    taxNumber: text("tax_number").notNull().default(""),
    /** Trade licence (UAE), commercial registration (Oman). */
    registrationNo: text("registration_no").notNull().default(""),
    /** ISO code, "AE"; empty when it is not known (an old record marked as abroad). New ones start in our own country. */
    country: text("country").notNull().default(""),
    /** The address in parts, printed on papers by lib/contacts/address.ts (an order's delivery address wins when it has one). */
    street: text("street").notNull().default(""),
    area: text("area").notNull().default(""),
    city: text("city").notNull().default(""),
    /** Emirate, governorate, or whatever their country has. */
    region: text("region").notNull().default(""),
    postcode: text("postcode").notNull().default(""),
    website: text("website").notNull().default(""),
    phone: text("phone").notNull().default(""),
    /** Where invoices, statements and payment notes go. */
    email: text("email").notNull().default(""),
    /** Where we first found them (see lib/sales.ts SOURCES). */
    source: text("source").notNull().default(""),
    notes: text("notes").notNull().default(""),
    ownerId: integer("owner_id").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("contacts_name_norm_idx").on(t.organizationId, t.nameNorm), index("contacts_tax_number_idx").on(t.organizationId, t.taxNumber), orgPolicy()],
);

/**
 * The contact buys from us. The row is made by whoever adds a customer, and by the database itself (contact_role) with
 * the first order, invoice, payment received or won deal.
 */
export const contactCustomers = pgTable(
  "contact_customers",
  {
    contactId: integer("contact_id")
      .primaryKey()
      .references(() => contacts.id, { onDelete: "cascade" }),
    organizationId: orgId(),
    /** Days they have to pay; empty = the company's usual terms (Settings). */
    termsDays: integer("terms_days"),
    /** The most they may owe us, with VAT; empty = no limit. Going over it warns, never blocks. */
    creditLimit: numeric("credit_limit", { precision: 14, scale: 3, mode: "number" }),
    since: timestamp("since", { withTimezone: true }).notNull().defaultNow(),
  },
  () => [orgPolicy()],
);

/** We buy from the contact. The database makes the row with the first bill or payment made, if nobody did before. */
export const contactSuppliers = pgTable(
  "contact_suppliers",
  {
    contactId: integer("contact_id")
      .primaryKey()
      .references(() => contacts.id, { onDelete: "cascade" }),
    organizationId: orgId(),
    /** Days we have to pay; empty = the company's usual terms (Settings). */
    termsDays: integer("terms_days"),
    bankName: text("bank_name").notNull().default(""),
    iban: text("iban").notNull().default(""),
    since: timestamp("since", { withTimezone: true }).notNull().defaultNow(),
  },
  () => [orgPolicy()],
);

/**
 * Everyone who looks after a customer, in display order. The first one is also stored as contacts.owner_id (the main
 * owner); a company with no rows here falls back to that column alone.
 */
export const companyOwners = pgTable(
  "company_owners",
  {
    organizationId: orgId(),
    companyId: integer("company_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.companyId, t.userId] }), index("company_owners_user_idx").on(t.userId), orgPolicy()],
);

/** Someone who works at a contact. */
export const contactPeople = pgTable(
  "contact_people",
  {
    organizationId: orgId(),
    id: serial("id").primaryKey(),
    companyId: integer("company_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    jobTitle: text("job_title").notNull().default(""),
    email: text("email").notNull().default(""),
    phone: text("phone").notNull().default(""),
    whatsapp: text("whatsapp").notNull().default(""),
    isDecisionMaker: boolean("is_decision_maker").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("contact_people_company_idx").on(t.companyId), index("contact_people_email_idx").on(t.email), orgPolicy()],
);

/** One opportunity. A lead is simply a deal at stage "new". */
export const deals = pgTable(
  "deals",
  {
    organizationId: orgId(),
    id: serial("id").primaryKey(),
    title: text("title").notNull(),
    companyId: integer("company_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    personId: integer("person_id").references(() => contactPeople.id, { onDelete: "set null" }),
    /** Stage key from lib/sales.ts STAGES. */
    stage: text("stage").notNull().default("new"),
    /** "product" = a supply deal; "project" = site work (CCTV, cabling...) with a row in `projects` (Projects app). */
    kind: text("kind", { enum: ["product", "project"] }).notNull().default("product"),
    source: text("source").notNull().default(""),
    /** What the customer asked for, in their words. */
    requirement: text("requirement").notNull().default(""),
    /** Estimated value in AED. */
    valueAed: numeric("value_aed", { precision: 15, scale: 3, mode: "number" }),
    expectedClose: date("expected_close"),
    /** When the salesman means to follow up next (optional). Alerts use it when it comes before the stage's time limit. */
    followUpAt: timestamp("follow_up_at", { withTimezone: true }),
    ownerId: integer("owner_id").references(() => users.id, { onDelete: "set null" }),
    lostReason: text("lost_reason").notNull().default(""),
    /** The genuine-lead checklist (see lib/sales.ts CHECKS). */
    checks: jsonb("checks").$type<Record<string, boolean>>().notNull().default({}),
    stageChangedAt: timestamp("stage_changed_at", { withTimezone: true }).notNull().defaultNow(),
    /** When it was marked won or lost. */
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("deals_stage_idx").on(t.stage), index("deals_owner_idx").on(t.ownerId), index("deals_company_idx").on(t.companyId), orgPolicy()],
);

/** The timeline of a deal: calls, messages, emails, meetings, notes and stage changes. */
export const activities = pgTable(
  "activities",
  {
    organizationId: orgId(),
    id: serial("id").primaryKey(),
    /** call, whatsapp, email, meeting, note, stage, created */
    type: text("type").notNull(),
    body: text("body").notNull().default(""),
    /** How a call or message went (CALL_OUTCOMES in lib/sales.ts); counted for the salesman's day and the KPIs. */
    outcome: text("outcome"),
    dealId: integer("deal_id").references(() => deals.id, { onDelete: "cascade" }),
    companyId: integer("company_id").references(() => contacts.id, { onDelete: "cascade" }),
    /** The person spoken to; defaults to the deal's main contact. */
    personId: integer("person_id").references(() => contactPeople.id, { onDelete: "set null" }),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("activities_deal_idx").on(t.dealId, t.at),
    index("activities_company_idx").on(t.companyId, t.at),
    index("activities_user_idx").on(t.userId, t.at),
    orgPolicy(),
  ],
);

/** Everyone working on a deal, in display order. The first one is also stored as deals.owner_id (the main owner). */
export const dealAssignees = pgTable(
  "deal_assignees",
  {
    organizationId: orgId(),
    dealId: integer("deal_id")
      .notNull()
      .references(() => deals.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.dealId, t.userId] }), index("deal_assignees_user_idx").on(t.userId), orgPolicy()],
);

// ---------- Quotes ----------

/** What the customer wants, line by line, with our cost and selling price (all in AED). The base for a quote. */
export const dealItems = pgTable(
  "deal_items",
  {
    organizationId: orgId(),
    id: serial("id").primaryKey(),
    dealId: integer("deal_id")
      .notNull()
      .references(() => deals.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    description: text("description").notNull(),
    qty: numeric("qty", { precision: 13, scale: 3, mode: "number" }).notNull().default(1),
    /** The item it is, when picked from the item list (carried on to the quote, order and invoice). */
    itemId: integer("item_id").references(() => items.id, { onDelete: "restrict" }),
    /** Who we would buy it from, copied when the price was picked (stays even if the price list is deleted). */
    supplierName: text("supplier_name").notNull().default(""),
    /** Our buying price per unit in AED. Empty when typed by hand without a cost. */
    costAed: numeric("cost_aed", { precision: 15, scale: 3, mode: "number" }),
    marginPct: numeric("margin_pct", { precision: 6, scale: 2, mode: "number" }),
    /** Selling price per unit in AED, before VAT. */
    unitPriceAed: numeric("unit_price_aed", { precision: 15, scale: 3, mode: "number" }).notNull().default(0),
    /** Project BOQ only: the group heading (e.g. "Cabling & accessories"); "" for product deals. */
    section: text("section").notNull().default(""),
    /** nos, m, lot, day... (see lib/boq.ts); "" = pieces, not shown. */
    unit: text("unit").notNull().default(""),
    /** material, labour, service, lump_sum (lib/boq.ts). Only materials come from supplier prices. */
    lineType: text("line_type").notNull().default("material"),
    /** An optional extra: shown on the proposal, left out of the quote and its total. */
    optional: boolean("optional").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("deal_items_deal_idx").on(t.dealId, t.position), orgPolicy()],
);

/** A quotation sent to a customer. Its lines are a copy, so later price changes never alter a sent quote. */
export const quotes = pgTable(
  "quotes",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    currency: docCurrency(),
    /** QT-2026-0001: the year and a running number that restarts every year. */
    number: text("number").notNull(),
    /** The CRM deal it was made for; empty for an instant quote to a customer (Sales › Quotes › New quote). */
    dealId: integer("deal_id").references(() => deals.id, { onDelete: "cascade" }),
    /** The customer, always set (the deal's company when there is a deal). */
    companyId: integer("company_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    personId: integer("person_id").references(() => contactPeople.id, { onDelete: "set null" }),
    /** The salesperson the quote is in the name of (may differ from who typed it). */
    ownerId: integer("owner_id").references(() => users.id, { onDelete: "set null" }),
    /** Payment terms offered, in days after the invoice (0 = cash); carried to the order. */
    termsDays: integer("terms_days"),
    /** Inside the company only, never printed. */
    notes: text("notes").notNull().default(""),
    /** draft, sent, accepted, rejected, expired */
    status: text("status").notNull().default("draft"),
    validUntil: date("valid_until").notNull(),
    vatPct: numeric("vat_pct", { precision: 5, scale: 2, mode: "number" }).notNull().default(5),
    terms: text("terms").notNull().default(""),
    subtotal: numeric("subtotal", { precision: 15, scale: 3, mode: "number" }).notNull().default(0),
    vatAmount: numeric("vat_amount", { precision: 15, scale: 3, mode: "number" }).notNull().default(0),
    total: numeric("total", { precision: 15, scale: 3, mode: "number" }).notNull().default(0),
    /** Our cost of the lines that had one, to show the profit inside the portal (never printed). */
    costTotal: numeric("cost_total", { precision: 15, scale: 3, mode: "number" }),
    /** What the lines with a cost sell for: profit = soldWithCost - costTotal, never subtotal - costTotal. */
    soldWithCost: numeric("sold_with_cost", { precision: 15, scale: 3, mode: "number" }),
    /** Lines with no cost: the profit then covers only part of the quote. */
    uncostedLines: integer("uncosted_lines").notNull().default(0),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
  },
  (t) => [index("quotes_deal_idx").on(t.dealId), index("quotes_status_idx").on(t.status), index("quotes_company_idx").on(t.companyId), index("quotes_owner_idx").on(t.ownerId), uniqueIndex("quotes_org_number_uq").on(t.organizationId, t.number), orgPolicy()],
);

export const quoteItems = pgTable(
  "quote_items",
  {
    organizationId: orgId(),
    id: serial("id").primaryKey(),
    quoteId: integer("quote_id")
      .notNull()
      .references(() => quotes.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    description: text("description").notNull(),
    qty: numeric("qty", { precision: 13, scale: 3, mode: "number" }).notNull().default(1),
    unitPrice: numeric("unit_price", { precision: 15, scale: 3, mode: "number" }).notNull().default(0),
    /** Copied from the project BOQ: section heading and unit ("" on product quotes). */
    section: text("section").notNull().default(""),
    unit: text("unit").notNull().default(""),
    /** How many of the item's own unit one of these is (a carton of 24: 24). Stock moves qty × this (lib/item-units.ts). */
    unitPer: numeric("unit_per", { precision: 13, scale: 3, mode: "number" }).notNull().default(1),
    /** Our cost per unit (AED) and who from, so the quote can be edited with its margin; never printed. */
    costAed: numeric("cost_aed", { precision: 15, scale: 3, mode: "number" }),
    supplierName: text("supplier_name").notNull().default(""),
    itemId: integer("item_id").references(() => items.id, { onDelete: "restrict" }),
  },
  (t) => [index("quote_items_quote_idx").on(t.quoteId, t.position), orgPolicy()],
);

/**
 * One work session: punched in, then (later) punched out. `day` is the UAE calendar day of the punch-in.
 * A reason is kept when someone punches in late or leaves inside working hours (see lib/attendance.ts).
 */
export const attendancePunches = pgTable(
  "attendance_punches",
  {
    organizationId: orgId(),
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    day: date("day").notNull(),
    inAt: timestamp("in_at", { withTimezone: true }).notNull().defaultNow(),
    outAt: timestamp("out_at", { withTimezone: true }),
    /** Punched in after the start time (outside the break). */
    late: boolean("late").notNull().default(false),
    inReason: text("in_reason").notNull().default(""),
    /** Punched out before the end time (outside the break). */
    early: boolean("early").notNull().default(false),
    outReason: text("out_reason").notNull().default(""),
    /** True when the system closed a session nobody punched out of. */
    autoClosed: boolean("auto_closed").notNull().default(false),
  },
  (t) => [index("attendance_punches_user_day_idx").on(t.userId, t.day), orgPolicy()],
);

/** A day someone was away for a known reason. Only shows on days without a punch. */
export const attendanceAbsences = pgTable(
  "attendance_absences",
  {
    organizationId: orgId(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id),
    day: date("day").notNull(),
    kind: text("kind", { enum: ["medical", "other"] }).notNull(),
    note: text("note").notNull().default(""),
    createdBy: integer("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] }), orgPolicy()],
);

/** Wrong passwords, kept to lock an email for a while after too many tries (see lib/auth/lockout.ts). */
export const loginFailures = pgTable(
  "login_failures",
  {
    id: serial("id").primaryKey(),
    email: text("email").notNull(),
    ip: text("ip").notNull().default(""),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("login_failures_email_idx").on(t.email, t.at), index("login_failures_ip_idx").on(t.ip, t.at)],
);

/**
 * A confirmed order, made from a quote the customer accepted (one order per quote). The lines are copied from the quote.
 * One delivery and one invoice per order for now: the delivery note number and date live on the order itself.
 */
export const salesOrders = pgTable(
  "sales_orders",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    currency: docCurrency(),
    /** SO-2026-0001 */
    number: text("number").notNull(),
    /** One live order per quote; a cancelled order frees the quote (sales_orders_live_quote_idx). */
    quoteId: integer("quote_id")
      .notNull()
      .references(() => quotes.id),
    /** Empty when it came from an instant quote (no CRM deal). */
    dealId: integer("deal_id").references(() => deals.id),
    companyId: integer("company_id")
      .notNull()
      .references(() => contacts.id),
    personId: integer("person_id").references(() => contactPeople.id, { onDelete: "set null" }),
    /** The customer's LPO / PO number and date. */
    customerRef: text("customer_ref").notNull().default(""),
    customerRefDate: date("customer_ref_date"),
    /** Days the customer has to pay after the invoice date (0 = cash / on delivery). */
    termsDays: integer("terms_days").notNull().default(30),
    /** open, delivered, invoiced, cancelled */
    status: text("status").notNull().default("open"),
    vatPct: numeric("vat_pct", { precision: 5, scale: 2, mode: "number" }).notNull(),
    subtotal: numeric("subtotal", { precision: 15, scale: 3, mode: "number" }).notNull(),
    vatAmount: numeric("vat_amount", { precision: 15, scale: 3, mode: "number" }).notNull(),
    total: numeric("total", { precision: 15, scale: 3, mode: "number" }).notNull(),
    costTotal: numeric("cost_total", { precision: 15, scale: 3, mode: "number" }),
    /** Copied from the quote (see quotes.soldWithCost). */
    soldWithCost: numeric("sold_with_cost", { precision: 15, scale: 3, mode: "number" }),
    uncostedLines: integer("uncosted_lines").notNull().default(0),
    deliveryAddress: text("delivery_address").notNull().default(""),
    notes: text("notes").notNull().default(""),
    /** DN-2026-0001, given when the goods are delivered. */
    dnNumber: text("dn_number"),
    deliveredOn: date("delivered_on"),
    receivedBy: text("received_by").notNull().default(""),
    cancelReason: text("cancel_reason").notNull().default(""),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("sales_orders_live_quote_idx").on(t.quoteId).where(sql`status <> 'cancelled'`),
    index("sales_orders_quote_idx").on(t.quoteId),
    index("sales_orders_status_idx").on(t.status),
    index("sales_orders_company_idx").on(t.companyId),
    uniqueIndex("sales_orders_org_number_uq").on(t.organizationId, t.number),
    uniqueIndex("sales_orders_org_dn_number_uq").on(t.organizationId, t.dnNumber),
    orgPolicy(),
  ],
);

export const salesOrderItems = pgTable(
  "sales_order_items",
  {
    organizationId: orgId(),
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => salesOrders.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    description: text("description").notNull(),
    qty: numeric("qty", { precision: 13, scale: 3, mode: "number" }).notNull(),
    /** The unit it is bought or sold in, as printed; "" on a line typed by hand. */
    unit: text("unit").notNull().default(""),
    /** How many of the item's own unit one of these is (a carton of 24: 24). Stock moves qty × this (lib/item-units.ts). */
    unitPer: numeric("unit_per", { precision: 13, scale: 3, mode: "number" }).notNull().default(1),
    unitPrice: numeric("unit_price", { precision: 15, scale: 3, mode: "number" }).notNull(),
    itemId: integer("item_id").references(() => items.id, { onDelete: "restrict" }),
    /** Serial numbers picked ahead for the customer (taken over by the invoice). */
    serials: text("serials").array().notNull().default(sql`'{}'::text[]`),
  },
  (t) => [index("sales_order_items_order_idx").on(t.orderId, t.position), index("sales_order_items_item_idx").on(t.itemId), orgPolicy()],
);

/**
 * A tax invoice. Never edited after it is issued: a mistake is cancelled with a credit note. The number comes from the
 * Admin series (prefix + next number) so it can continue the numbers used before the portal. The customer name and
 * TRN are copied at issue, as the details must be the ones of that day.
 */
export const invoices = pgTable(
  "invoices",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    currency: docCurrency(),
    number: text("number").notNull(),
    /**
     * "sale": issued here, from an order, from a quote or typed directly. "opening": a customer invoice still unpaid when
     * the portal took over from Zoho, kept with Zoho's number and total, no lines, no order; it counts in what customers
     * owe but not in sales or VAT.
     */
    kind: text("kind", { enum: ["sale", "opening"] }).notNull().default("sale"),
    /** One active (not cancelled) invoice per order; a cancelled one is followed by a new one. Empty for direct and opening invoices. */
    orderId: integer("order_id").references(() => salesOrders.id),
    /** The quote a direct invoice was made from (an order keeps its own link to its quote). */
    quoteId: integer("quote_id").references(() => quotes.id, { onDelete: "set null" }),
    dealId: integer("deal_id").references(() => deals.id),
    companyId: integer("company_id")
      .notNull()
      .references(() => contacts.id),
    issueDate: date("issue_date").notNull(),
    supplyDate: date("supply_date").notNull(),
    termsDays: integer("terms_days").notNull(),
    dueDate: date("due_date").notNull(),
    customerName: text("customer_name").notNull(),
    customerAddress: text("customer_address").notNull().default(""),
    customerTrn: text("customer_trn").notNull().default(""),
    /** Our name, address, TRN and bank as they were when it was issued (lib/seller.ts); null on older documents. */
    sellerSnapshot: jsonb("seller_snapshot").$type<SellerSnapshot>(),
    customerRef: text("customer_ref").notNull().default(""),
    vatPct: numeric("vat_pct", { precision: 5, scale: 2, mode: "number" }).notNull(),
    subtotal: numeric("subtotal", { precision: 15, scale: 3, mode: "number" }).notNull(),
    vatAmount: numeric("vat_amount", { precision: 15, scale: 3, mode: "number" }).notNull(),
    total: numeric("total", { precision: 15, scale: 3, mode: "number" }).notNull(),
    /** What its credit notes have given back so far, before VAT and with VAT. What the customer owes is total less this and less what they paid. */
    creditedNet: numeric("credited_net", { precision: 15, scale: 3, mode: "number" }).notNull().default(0),
    creditedTotal: numeric("credited_total", { precision: 15, scale: 3, mode: "number" }).notNull().default(0),
    /** issued, cancelled */
    status: text("status").notNull().default("issued"),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("invoices_company_idx").on(t.companyId), index("invoices_due_idx").on(t.status, t.dueDate), index("invoices_order_idx").on(t.orderId), uniqueIndex("invoices_live_order_idx").on(t.orderId).where(sql`status <> 'cancelled' AND order_id IS NOT NULL`), uniqueIndex("invoices_live_quote_idx").on(t.quoteId).where(sql`status <> 'cancelled' AND quote_id IS NOT NULL AND order_id IS NULL`), uniqueIndex("invoices_org_number_uq").on(t.organizationId, t.number), orgPolicy()],
);

export const invoiceItems = pgTable(
  "invoice_items",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    invoiceId: integer("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    description: text("description").notNull(),
    qty: numeric("qty", { precision: 13, scale: 3, mode: "number" }).notNull(),
    /** The unit it is bought or sold in, as printed; "" on a line typed by hand. */
    unit: text("unit").notNull().default(""),
    /** How many of the item's own unit one of these is (a carton of 24: 24). Stock moves qty × this (lib/item-units.ts). */
    unitPer: numeric("unit_per", { precision: 13, scale: 3, mode: "number" }).notNull().default(1),
    unitPrice: numeric("unit_price", { precision: 15, scale: 3, mode: "number" }).notNull(),
    /** Decides the sales account: Sales, products or Sales, services. */
    lineKind: text("line_kind", { enum: ["product", "service"] }).notNull().default("product"),
    /** VAT code of this line (lib/tax/ae-vat.ts): decides its rate and the VAT 201 box. */
    taxCode: text("tax_code").notNull().default("SR"),
    itemId: integer("item_id").references(() => items.id, { onDelete: "restrict" }),
    /** Serial numbers sold on this line (items with serials). */
    serials: text("serials").array().notNull().default(sql`'{}'::text[]`),
    /**
     * How the line is supplied: "stock" leaves stock (a stock item; short units wait for the next bill of that item), "buy"
     * is bought for this sale and waits for a supplier bill line linked to it (bill_items.invoice_item_id). Services: "stock".
     */
    supply: text("supply", { enum: ["stock", "buy"] }).notNull().default("stock"),
  },
  (t) => [index("invoice_items_invoice_idx").on(t.invoiceId, t.position), index("invoice_items_item_idx").on(t.itemId), orgPolicy()],
);

/** Gives back all or part of an invoice (CN-2026-0001). An invoice can have several; when they reach its whole value it is cancelled. */
export const creditNotes = pgTable(
  "credit_notes",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    currency: docCurrency(),
    number: text("number").notNull(),
    invoiceId: integer("invoice_id")
      .notNull()
      .references(() => invoices.id),
    issueDate: date("issue_date").notNull(),
    reason: text("reason").notNull(),
    /** Why, as a code of the country's list (lib/tax creditReasons); "" where the country has none, or on older notes. */
    reasonCode: text("reason_code").notNull().default(""),
    /** Its stock items are on the shelf again, at what they cost. False: the customer keeps them, or nothing was sold from stock. */
    goodsBack: boolean("goods_back").notNull().default(true),
    /** The day the goods came back or the price was agreed: the note is due within 14 days of it. Empty on older notes. */
    eventDate: date("event_date"),
    subtotal: numeric("subtotal", { precision: 15, scale: 3, mode: "number" }).notNull(),
    vatAmount: numeric("vat_amount", { precision: 15, scale: 3, mode: "number" }).notNull(),
    total: numeric("total", { precision: 15, scale: 3, mode: "number" }).notNull(),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("credit_notes_invoice_idx").on(t.invoiceId), uniqueIndex("credit_notes_org_number_uq").on(t.organizationId, t.number), orgPolicy()],
);

/** What a credit note gives back, line by line: all or part of an invoice line, at its price or at a lower one. */
export const creditNoteItems = pgTable(
  "credit_note_items",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    creditNoteId: integer("credit_note_id")
      .notNull()
      .references(() => creditNotes.id, { onDelete: "cascade" }),
    invoiceItemId: integer("invoice_item_id").references(() => invoiceItems.id, { onDelete: "set null" }),
    position: integer("position").notNull().default(0),
    description: text("description").notNull(),
    qty: numeric("qty", { precision: 13, scale: 3, mode: "number" }).notNull(),
    /** The unit it is bought or sold in, as printed; "" on a line typed by hand. */
    unit: text("unit").notNull().default(""),
    /** How many of the item's own unit one of these is (a carton of 24: 24). Stock moves qty × this (lib/item-units.ts). */
    unitPer: numeric("unit_per", { precision: 13, scale: 3, mode: "number" }).notNull().default(1),
    unitPrice: numeric("unit_price", { precision: 15, scale: 3, mode: "number" }).notNull(),
    lineKind: text("line_kind", { enum: ["product", "service"] }).notNull().default("product"),
    taxCode: text("tax_code").notNull().default("SR"),
    /** The item of the invoice line it gives back. */
    itemId: integer("item_id").references(() => items.id, { onDelete: "restrict" }),
    /** Units of a stock item coming back into stock (empty: none, the customer keeps them or it is only a price). */
    qtyBack: numeric("qty_back", { precision: 13, scale: 3, mode: "number" }),
    serials: text("serials").array().notNull().default(sql`'{}'::text[]`),
  },
  (t) => [index("credit_note_items_note_idx").on(t.creditNoteId, t.position), index("credit_note_items_item_idx").on(t.invoiceItemId), orgPolicy()],
);

/**
 * Money received from a customer (RV-2026-0001 receipt), cash or bank transfer. What it paid is in payment_allocations:
 * one invoice, several, or none yet (the rest is an advance). A wrong entry is voided with a reason, never deleted, so
 * the receipt numbers stay complete.
 */
export const payments = pgTable(
  "payments",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    currency: docCurrency(),
    /** Our name, address, TRN and bank as they were when it was issued (lib/seller.ts); null on older documents. */
    sellerSnapshot: jsonb("seller_snapshot").$type<SellerSnapshot>(),
    number: text("number").notNull(),
    /** Only on receipts from before allocations existed. Read payment_allocations instead. */
    invoiceId: integer("invoice_id").references(() => invoices.id),
    companyId: integer("company_id")
      .notNull()
      .references(() => contacts.id),
    paidOn: date("paid_on").notNull(),
    amount: numeric("amount", { precision: 15, scale: 3, mode: "number" }).notNull(),
    /** cash, bank */
    method: text("method").notNull(),
    /** The cash box or bank account the money went into / came out of (the ledger posts there). Null = the default of its method. */
    bankAccountId: integer("bank_account_id").references((): AnyPgColumn => bankAccounts.id),
    reference: text("reference").notNull().default(""),
    notes: text("notes").notNull().default(""),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason").notNull().default(""),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payments_invoice_idx").on(t.invoiceId), index("payments_company_idx").on(t.companyId), uniqueIndex("payments_org_number_uq").on(t.organizationId, t.number), orgPolicy()],
);

/** How much of a receipt went to which invoice. Applying an advance later adds a row with its own date; taking one off voids the row. */
export const paymentAllocations = pgTable(
  "payment_allocations",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    paymentId: integer("payment_id")
      .notNull()
      .references(() => payments.id),
    invoiceId: integer("invoice_id")
      .notNull()
      .references(() => invoices.id),
    amount: numeric("amount", { precision: 15, scale: 3, mode: "number" }).notNull(),
    appliedOn: date("applied_on").notNull(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("payment_allocations_payment_idx").on(t.paymentId), index("payment_allocations_invoice_idx").on(t.invoiceId), orgPolicy()],
);

/**
 * What we order from a supplier, our number PO-2026-0001. It never touches the books or the stock: the supplier's bill
 * does, and takes its lines from here (bills.purchase_order_id, bill_items.po_item_id). What is still to come is always
 * worked out from those bills, so a bill that is voided or corrected counts by itself (lib/purchase-orders.ts).
 */
export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    currency: docCurrency(),
    number: text("number").notNull(),
    supplierId: integer("supplier_id")
      .notNull()
      .references(() => contacts.id),
    /** The number of the supplier's quotation. */
    supplierRef: text("supplier_ref").notNull().default(""),
    orderDate: date("order_date").notNull(),
    /** The day the goods should be here; empty = not agreed. */
    expectedOn: date("expected_on"),
    termsDays: integer("terms_days").notNull().default(0),
    /** Another place than our own address, e.g. the customer's site. */
    deliverTo: text("deliver_to").notNull().default(""),
    /** Bought for this customer order. */
    orderId: integer("order_id").references(() => salesOrders.id, { onDelete: "set null" }),
    vatPct: numeric("vat_pct", { precision: 5, scale: 2, mode: "number" }).notNull().default(0),
    subtotal: numeric("subtotal", { precision: 15, scale: 3, mode: "number" }).notNull(),
    vatAmount: numeric("vat_amount", { precision: 15, scale: 3, mode: "number" }).notNull().default(0),
    total: numeric("total", { precision: 15, scale: 3, mode: "number" }).notNull(),
    /** open, closed (nothing more is coming), cancelled */
    status: text("status", { enum: ["open", "closed", "cancelled"] }).notNull().default("open"),
    /** Why it was closed or cancelled. */
    endReason: text("end_reason").notNull().default(""),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    /** Printed on the paper. */
    notes: text("notes").notNull().default(""),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("purchase_orders_supplier_idx").on(t.supplierId),
    index("purchase_orders_order_idx").on(t.orderId),
    index("purchase_orders_status_idx").on(t.organizationId, t.status, t.expectedOn),
    uniqueIndex("purchase_orders_org_number_uq").on(t.organizationId, t.number),
    orgPolicy(),
  ],
);

export const purchaseOrderItems = pgTable(
  "purchase_order_items",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    purchaseOrderId: integer("purchase_order_id")
      .notNull()
      .references(() => purchaseOrders.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    description: text("description").notNull(),
    qty: numeric("qty", { precision: 13, scale: 3, mode: "number" }).notNull(),
    /** The unit it is bought or sold in, as printed; "" on a line typed by hand. */
    unit: text("unit").notNull().default(""),
    /** How many of the item's own unit one of these is (a carton of 24: 24). Stock moves qty × this (lib/item-units.ts). */
    unitPer: numeric("unit_per", { precision: 13, scale: 3, mode: "number" }).notNull().default(1),
    unitCost: numeric("unit_cost", { precision: 18, scale: 6, mode: "number" }).notNull(),
    taxCode: text("tax_code").notNull().default("SR"),
    itemId: integer("item_id").references(() => items.id, { onDelete: "restrict" }),
    /** The invoice line it is ordered for (a sale made before buying); the bill made from it carries the link on. */
    invoiceItemId: integer("invoice_item_id").references(() => invoiceItems.id, { onDelete: "set null" }),
  },
  (t) => [
    index("purchase_order_items_po_idx").on(t.purchaseOrderId, t.position),
    index("purchase_order_items_item_idx").on(t.itemId),
    index("purchase_order_items_invoice_item_idx").on(t.invoiceItemId),
    orgPolicy(),
  ],
);

/**
 * Money we owe or spent (Accounts › Purchases), our number BL-2026-0001:
 * - `bill`: a supplier's invoice, paid later (part or full);
 * - `expense`: paid on the spot (rent, fuel, salaries...), saved together with its payment;
 * - `opening`: a supplier bill still unpaid when the portal took over from Zoho (kept out of profit and VAT).
 * A wrong entry is voided with a reason, never deleted. Linked to a customer order, its cost counts against that order.
 */
export const bills = pgTable(
  "bills",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    currency: docCurrency(),
    number: text("number").notNull(),
    kind: text("kind", { enum: ["bill", "expense", "opening"] }).notNull().default("bill"),
    supplierId: integer("supplier_id").references(() => contacts.id),
    /** Who was paid when there is no supplier record (landlord, DEWA, a staff member). */
    paidTo: text("paid_to").notNull().default(""),
    /** The supplier's own invoice number. */
    supplierRef: text("supplier_ref").notNull().default(""),
    billDate: date("bill_date").notNull(),
    termsDays: integer("terms_days").notNull().default(0),
    dueDate: date("due_date").notNull(),
    /** Key from lib/purchases.ts CATEGORIES. */
    category: text("category").notNull(),
    orderId: integer("order_id").references(() => salesOrders.id),
    /** Bought for a direct invoice, which has no order. */
    invoiceId: integer("invoice_id").references(() => invoices.id),
    dealId: integer("deal_id").references(() => deals.id),
    /** The order to the supplier it was made from. */
    purchaseOrderId: integer("purchase_order_id").references(() => purchaseOrders.id),
    vatPct: numeric("vat_pct", { precision: 5, scale: 2, mode: "number" }).notNull().default(0),
    subtotal: numeric("subtotal", { precision: 15, scale: 3, mode: "number" }).notNull(),
    vatAmount: numeric("vat_amount", { precision: 15, scale: 3, mode: "number" }).notNull().default(0),
    total: numeric("total", { precision: 15, scale: 3, mode: "number" }).notNull(),
    /** What its debit notes have taken off so far, before VAT and with VAT. */
    creditedNet: numeric("credited_net", { precision: 15, scale: 3, mode: "number" }).notNull().default(0),
    creditedTotal: numeric("credited_total", { precision: 15, scale: 3, mode: "number" }).notNull().default(0),
    /** open, void */
    status: text("status").notNull().default("open"),
    voidReason: text("void_reason").notNull().default(""),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    notes: text("notes").notNull().default(""),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // the same supplier invoice cannot be entered twice
    uniqueIndex("bills_supplier_ref_idx").on(t.supplierId, t.supplierRef).where(sql`supplier_ref <> '' AND status <> 'void'`),
    index("bills_supplier_idx").on(t.supplierId),
    index("bills_due_idx").on(t.status, t.dueDate),
    index("bills_order_idx").on(t.orderId),
    index("bills_invoice_idx").on(t.invoiceId),
    index("bills_purchase_order_idx").on(t.purchaseOrderId),
    index("bills_date_idx").on(t.billDate),
    uniqueIndex("bills_org_number_uq").on(t.organizationId, t.number),
    orgPolicy(),
  ],
);

export const billItems = pgTable(
  "bill_items",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    billId: integer("bill_id")
      .notNull()
      .references(() => bills.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    description: text("description").notNull(),
    qty: numeric("qty", { precision: 13, scale: 3, mode: "number" }).notNull().default(1),
    /** The unit it is bought or sold in, as printed; "" on a line typed by hand. */
    unit: text("unit").notNull().default(""),
    /** How many of the item's own unit one of these is (a carton of 24: 24). Stock moves qty × this (lib/item-units.ts). */
    unitPer: numeric("unit_per", { precision: 13, scale: 3, mode: "number" }).notNull().default(1),
    unitCost: numeric("unit_cost", { precision: 18, scale: 6, mode: "number" }).notNull(),
    /** VAT code of this line (lib/tax/ae-vat.ts). */
    taxCode: text("tax_code").notNull().default("SR"),
    itemId: integer("item_id").references(() => items.id, { onDelete: "restrict" }),
    /** Serial numbers received on this line (items with serials). */
    serials: text("serials").array().notNull().default(sql`'{}'::text[]`),
    /** The line of the purchase order it delivers. */
    poItemId: integer("po_item_id").references(() => purchaseOrderItems.id, { onDelete: "set null" }),
    /** The invoice line it was bought for (a sale made before buying): it no longer waits for a bill (lib/inventory/waiting.ts). */
    invoiceItemId: integer("invoice_item_id").references(() => invoiceItems.id, { onDelete: "set null" }),
  },
  (t) => [
    index("bill_items_bill_idx").on(t.billId, t.position),
    index("bill_items_item_idx").on(t.itemId),
    index("bill_items_po_item_idx").on(t.poItemId),
    index("bill_items_invoice_item_idx").on(t.invoiceItemId),
    orgPolicy(),
  ],
);

/**
 * A filed VAT return: the boxes as they were filed, so later changes cannot alter it. A period not filed yet has no row:
 * its return is worked out live from the ledger. Undone, it stays here with the reason.
 */
export const vatReturns = pgTable(
  "vat_returns",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    periodStart: date("period_start").notNull(),
    periodEnd: date("period_end").notNull(),
    /** The return as filed (lib/tax/vat201.ts). */
    boxes: jsonb("boxes").notNull(),
    payable: numeric("payable", { precision: 15, scale: 3, mode: "number" }).notNull(),
    /** The FTA's reference for the filing. */
    reference: text("reference").notNull().default(""),
    /** The lock date before filing: undoing the filing puts it back. */
    previousLockDate: date("previous_lock_date"),
    filedBy: integer("filed_by").references(() => users.id, { onDelete: "set null" }),
    filedAt: timestamp("filed_at", { withTimezone: true }).notNull().defaultNow(),
    paidOn: date("paid_on"),
    paymentReference: text("payment_reference").notNull().default(""),
    bankAccountId: integer("bank_account_id").references((): AnyPgColumn => bankAccounts.id),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
    undoReason: text("undo_reason").notNull().default(""),
  },
  (t) => [uniqueIndex("vat_returns_period_uq").on(t.organizationId, t.periodEnd).where(sql`undone_at IS NULL`), orgPolicy()],
);

/** Goods sent back to a supplier, or a price they reduced (DBN-2026-0001): takes the cost and the VAT we reclaim off a bill. */
export const debitNotes = pgTable(
  "debit_notes",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    currency: docCurrency(),
    number: text("number").notNull(),
    billId: integer("bill_id")
      .notNull()
      .references(() => bills.id),
    issueDate: date("issue_date").notNull(),
    reason: text("reason").notNull(),
    /** The credit note number on the supplier's own document, if they sent one. */
    supplierRef: text("supplier_ref").notNull().default(""),
    /** The goods on its item lines go back to the supplier: they leave stock. False: only the price came down. */
    goodsBack: boolean("goods_back").notNull().default(false),
    subtotal: numeric("subtotal", { precision: 15, scale: 3, mode: "number" }).notNull(),
    vatAmount: numeric("vat_amount", { precision: 15, scale: 3, mode: "number" }).notNull(),
    total: numeric("total", { precision: 15, scale: 3, mode: "number" }).notNull(),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("debit_notes_bill_idx").on(t.billId), orgPolicy(), uniqueIndex("debit_notes_org_number_uq").on(t.organizationId, t.number)],
);

export const debitNoteItems = pgTable(
  "debit_note_items",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    debitNoteId: integer("debit_note_id")
      .notNull()
      .references(() => debitNotes.id, { onDelete: "cascade" }),
    billItemId: integer("bill_item_id").references(() => billItems.id, { onDelete: "set null" }),
    position: integer("position").notNull().default(0),
    description: text("description").notNull(),
    qty: numeric("qty", { precision: 13, scale: 3, mode: "number" }).notNull(),
    /** The unit it is bought or sold in, as printed; "" on a line typed by hand. */
    unit: text("unit").notNull().default(""),
    /** How many of the item's own unit one of these is (a carton of 24: 24). Stock moves qty × this (lib/item-units.ts). */
    unitPer: numeric("unit_per", { precision: 13, scale: 3, mode: "number" }).notNull().default(1),
    unitCost: numeric("unit_cost", { precision: 18, scale: 6, mode: "number" }).notNull(),
    taxCode: text("tax_code").notNull().default("SR"),
    /** The item of the bill line it sends back or reduces. */
    itemId: integer("item_id").references(() => items.id, { onDelete: "restrict" }),
    serials: text("serials").array().notNull().default(sql`'{}'::text[]`),
  },
  (t) => [index("debit_note_items_note_idx").on(t.debitNoteId, t.position), index("debit_note_items_item_idx").on(t.billItemId), orgPolicy()],
);

/**
 * An advance handed back (RF-2026-0001): to a customer, or by a supplier to us. It comes out of one receipt or voucher,
 * which then has that much less left to apply. Voided with a reason, never deleted.
 */
export const advanceRefunds = pgTable(
  "advance_refunds",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    currency: docCurrency(),
    number: text("number").notNull(),
    party: text("party", { enum: ["customer", "supplier"] }).notNull(),
    paymentId: integer("payment_id").references(() => payments.id),
    supplierPaymentId: integer("supplier_payment_id").references((): AnyPgColumn => supplierPayments.id),
    refundedOn: date("refunded_on").notNull(),
    amount: numeric("amount", { precision: 15, scale: 3, mode: "number" }).notNull(),
    /** cash, bank */
    method: text("method").notNull(),
    bankAccountId: integer("bank_account_id").references((): AnyPgColumn => bankAccounts.id),
    reference: text("reference").notNull().default(""),
    reason: text("reason").notNull(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason").notNull().default(""),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("advance_refunds_payment_idx").on(t.paymentId), index("advance_refunds_supplier_payment_idx").on(t.supplierPaymentId), orgPolicy(), uniqueIndex("advance_refunds_org_number_uq").on(t.organizationId, t.number)],
);

/**
 * Money paid out (payment voucher PV-2026-0001). What it paid is in supplier_payment_allocations: one bill or expense,
 * several, or none yet (the rest is an advance to the supplier). Voided with a reason, never deleted.
 */
export const supplierPayments = pgTable(
  "supplier_payments",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    currency: docCurrency(),
    /** Our name, address, TRN and bank as they were when it was issued (lib/seller.ts); null on older documents. */
    sellerSnapshot: jsonb("seller_snapshot").$type<SellerSnapshot>(),
    number: text("number").notNull(),
    /** Only on vouchers from before allocations existed. Read supplier_payment_allocations instead. */
    billId: integer("bill_id").references(() => bills.id),
    supplierId: integer("supplier_id").references(() => contacts.id),
    /** Who was paid when there is no supplier record (an expense to a landlord, DEWA, a staff member). */
    paidTo: text("paid_to").notNull().default(""),
    paidOn: date("paid_on").notNull(),
    amount: numeric("amount", { precision: 15, scale: 3, mode: "number" }).notNull(),
    /** cash, bank */
    method: text("method").notNull(),
    /** The cash box or bank account the money went into / came out of (the ledger posts there). Null = the default of its method. */
    bankAccountId: integer("bank_account_id").references((): AnyPgColumn => bankAccounts.id),
    reference: text("reference").notNull().default(""),
    notes: text("notes").notNull().default(""),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason").notNull().default(""),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("supplier_payments_bill_idx").on(t.billId), index("supplier_payments_supplier_idx").on(t.supplierId), uniqueIndex("supplier_payments_org_number_uq").on(t.organizationId, t.number), orgPolicy()],
);

/**
 * A cheque a customer gave us (in) or one we gave a supplier (out). The receipt or voucher settles the invoice or bill the
 * day it is handed over, against Cheques in hand or Cheques issued; the bank only changes when it is deposited or paid
 * (cleared). A returned cheque undoes both on the day it came back, so the invoice or bill is owed again.
 */
export const cheques = pgTable(
  "cheques",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    currency: docCurrency(),
    direction: text("direction", { enum: ["in", "out"] }).notNull(),
    paymentId: integer("payment_id").references((): AnyPgColumn => payments.id),
    supplierPaymentId: integer("supplier_payment_id").references((): AnyPgColumn => supplierPayments.id),
    number: text("number").notNull(),
    /** The bank printed on a customer's cheque. */
    bank: text("bank").notNull().default(""),
    /** The date written on it: it cannot be deposited or paid before. */
    dueOn: date("due_on").notNull(),
    amount: numeric("amount", { precision: 15, scale: 3, mode: "number" }).notNull(),
    /** Our account: the one a cheque we gave is drawn on, or the one a customer's cheque was deposited in. */
    bankAccountId: integer("bank_account_id").references((): AnyPgColumn => bankAccounts.id),
    status: text("status", { enum: ["held", "cleared", "returned", "cancelled"] }).notNull().default("held"),
    clearedOn: date("cleared_on"),
    returnedOn: date("returned_on"),
    returnReason: text("return_reason").notNull().default(""),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("cheques_payment_uq").on(t.paymentId),
    uniqueIndex("cheques_supplier_payment_uq").on(t.supplierPaymentId),
    index("cheques_status_idx").on(t.organizationId, t.status, t.dueOn),
    check("cheques_one_payment", sql`(direction = 'in' AND payment_id IS NOT NULL AND supplier_payment_id IS NULL) OR (direction = 'out' AND supplier_payment_id IS NOT NULL AND payment_id IS NULL)`),
    orgPolicy(),
  ],
);

/**
 * Money that moved without a customer, supplier or expense (BT-2026-0001): between two of our own accounts, what the owner
 * puts in or takes out, and interest the bank pays. Never changed: cancelled with a reason and entered again.
 */
export const bankMoves = pgTable(
  "bank_moves",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    currency: docCurrency(),
    number: text("number").notNull(),
    kind: text("kind", { enum: ["transfer", "owner_in", "owner_out", "interest"] }).notNull(),
    movedOn: date("moved_on").notNull(),
    amount: numeric("amount", { precision: 15, scale: 3, mode: "number" }).notNull(),
    fromAccountId: integer("from_account_id").references((): AnyPgColumn => bankAccounts.id),
    toAccountId: integer("to_account_id").references((): AnyPgColumn => bankAccounts.id),
    /** Owner money: the system key of the account it stands in (owner_current, owner_loan, share_capital). */
    ownerAccount: text("owner_account"),
    reference: text("reference").notNull().default(""),
    notes: text("notes").notNull().default(""),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    voidReason: text("void_reason").notNull().default(""),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("bank_moves_org_number_uq").on(t.organizationId, t.number),
    check("bank_moves_sides", sql`amount > 0 AND (kind IN ('transfer', 'owner_out')) = (from_account_id IS NOT NULL) AND (kind <> 'owner_out') = (to_account_id IS NOT NULL) AND (kind IN ('owner_in', 'owner_out')) = (owner_account IS NOT NULL)`),
    orgPolicy(),
  ],
);

/**
 * A statement from the bank for one account, read from its file. One at a time per account: it is worked through until
 * the bank and the books agree (status done), then the next one follows on from its closing balance.
 */
export const bankStatements = pgTable(
  "bank_statements",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    bankAccountId: integer("bank_account_id")
      .notNull()
      .references((): AnyPgColumn => bankAccounts.id),
    fileName: text("file_name").notNull().default(""),
    fromOn: date("from_on").notNull(),
    toOn: date("to_on").notNull(),
    opening: numeric("opening", { precision: 15, scale: 3, mode: "number" }).notNull(),
    closing: numeric("closing", { precision: 15, scale: 3, mode: "number" }).notNull(),
    /** First statement of an account only: entries (journal lines) of earlier days that the bank did not have yet when it starts. */
    waiting: integer("waiting").array().notNull().default(sql`'{}'`),
    status: text("status", { enum: ["open", "done"] }).notNull().default("open"),
    doneAt: timestamp("done_at", { withTimezone: true }),
    doneBy: integer("done_by").references(() => users.id, { onDelete: "set null" }),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("bank_statements_one_open_uq").on(t.bankAccountId).where(sql`status = 'open'`), index("bank_statements_account_idx").on(t.organizationId, t.bankAccountId, t.id), orgPolicy()],
);

/** One line of the bank's statement, as the bank wrote it. Plus is money in, minus is money out. */
export const bankStatementLines = pgTable(
  "bank_statement_lines",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    statementId: integer("statement_id")
      .notNull()
      .references(() => bankStatements.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    bookedOn: date("booked_on").notNull(),
    description: text("description").notNull().default(""),
    reference: text("reference").notNull().default(""),
    amount: numeric("amount", { precision: 15, scale: 3, mode: "number" }).notNull(),
  },
  (t) => [index("bank_statement_lines_statement_idx").on(t.statementId, t.position), check("bank_statement_lines_amount", sql`amount <> 0`), orgPolicy()],
);

/** Which entries of our books a line of the statement is: one, or several that add up to it. An entry is matched once. */
export const bankMatches = pgTable(
  "bank_matches",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    statementLineId: integer("statement_line_id")
      .notNull()
      .references(() => bankStatementLines.id, { onDelete: "cascade" }),
    journalLineId: integer("journal_line_id")
      .notNull()
      .references((): AnyPgColumn => journalLines.id),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("bank_matches_journal_line_uq").on(t.journalLineId), index("bank_matches_line_idx").on(t.statementLineId), orgPolicy()],
);

/** How much of a voucher went to which bill. Works like payment_allocations. */
export const supplierPaymentAllocations = pgTable(
  "supplier_payment_allocations",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    paymentId: integer("payment_id")
      .notNull()
      .references(() => supplierPayments.id),
    billId: integer("bill_id")
      .notNull()
      .references(() => bills.id),
    amount: numeric("amount", { precision: 15, scale: 3, mode: "number" }).notNull(),
    appliedOn: date("applied_on").notNull(),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("supplier_payment_allocations_payment_idx").on(t.paymentId), index("supplier_payment_allocations_bill_idx").on(t.billId), orgPolicy()],
);

/**
 * The company shared documents (Files app): LPOs, signed delivery notes, licences, supplier lists... The file itself sits
 * on disk under FILES_DIR with a random name; this row is what people see. It can be linked to a company, deal, order or
 * invoice so it shows there too.
 */
export const files = pgTable(
  "files",
  {
    organizationId: orgId(),
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    storedName: text("stored_name").notNull().unique(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    folder: text("folder").notNull().default("other"),
    notes: text("notes").notNull().default(""),
    /** company, deal, order, invoice */
    relatedType: text("related_type"),
    relatedId: integer("related_id"),
    uploadedBy: integer("uploaded_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("files_folder_idx").on(t.folder, t.createdAt), index("files_related_idx").on(t.relatedType, t.relatedId), orgPolicy()],
);

// ---------- Projects ----------

/** Kinds of project work (CCTV, networking...). Admin-editable; the key is what projects store. */
export const projectTypes = pgTable("project_types", {
  organizationId: orgId(),
  key: text("key").notNull(),
  label: text("label").notNull(),
  /** BOQ sections a new project of this type starts with (editable per project). */
  defaultSections: text("default_sections").array().notNull().default(sql`'{}'::text[]`),
  isActive: boolean("is_active").notNull().default(true),
  position: integer("position").notNull().default(0),
},
  (t) => [primaryKey({ columns: [t.organizationId, t.key] }), orgPolicy()]);

/**
 * The execution side of a deal of kind "project" (one project per deal). While the deal is open the project is a lead
 * and shows the deal's stage; once the deal is won, `status` tracks the work. Customer, contact, value and team come
 * from the deal, so they are never copied here.
 */
export const projects = pgTable(
  "projects",
  {
    organizationId: orgId(),
    id: serial("id").primaryKey(),
    /** PRJ-2026-0001 */
    number: text("number").notNull(),
    dealId: integer("deal_id")
      .notNull()
      .unique()
      .references(() => deals.id, { onDelete: "cascade" }),
    typeKey: text("type_key")
      .notNull(),
    /** not_started, in_progress, on_hold, completed, closed, cancelled (see lib/projects.ts) */
    status: text("status").notNull().default("not_started"),
    /** Who runs the site work; defaults to the deal owner. */
    managerId: integer("manager_id").references(() => users.id, { onDelete: "set null" }),
    siteAddress: text("site_address").notNull().default(""),
    siteMapUrl: text("site_map_url").notNull().default(""),
    /** The BOQ section headings in order; lines point at them by name (deal_items.section). */
    boqSections: text("boq_sections").array().notNull().default(sql`'{}'::text[]`),
    startDate: date("start_date"),
    targetDate: date("target_date"),
    completedOn: date("completed_on"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    notes: text("notes").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("projects_status_idx").on(t.status), index("projects_type_idx").on(t.typeKey), foreignKey({ columns: [t.organizationId, t.typeKey], foreignColumns: [projectTypes.organizationId, projectTypes.key] }), uniqueIndex("projects_org_number_uq").on(t.organizationId, t.number), orgPolicy()],
);

/** The starting checklist of each project type: copied into a new project as tasks (admin-editable). */
export const projectTaskTemplates = pgTable(
  "project_task_templates",
  {
    organizationId: orgId(),
    id: serial("id").primaryKey(),
    typeKey: text("type_key")
      .notNull(),
    /** survey, work, handover (lib/projects.ts CHECKLIST_GROUPS) */
    checklistGroup: text("checklist_group").notNull(),
    title: text("title").notNull(),
    /** Days after the project was opened (survey) or after its start date (work, handover); null = no due date. */
    offsetDays: integer("offset_days"),
    required: boolean("required").notNull().default(false),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("project_task_templates_type_idx").on(t.typeKey, t.checklistGroup, t.position), foreignKey({ columns: [t.organizationId, t.typeKey], foreignColumns: [projectTypes.organizationId, projectTypes.key] }).onDelete("cascade"), orgPolicy()],
);

/**
 * The proposal of a project (one per project): a list of blocks (lib/proposal.ts). `version` goes up on every save, so a
 * save based on an older version is refused instead of overwriting someone else's changes.
 */
export const proposals = pgTable("proposals", {
  organizationId: orgId(),
  id: serial("id").primaryKey(),
  projectId: integer("project_id")
    .notNull()
    .unique()
    .references(() => projects.id, { onDelete: "cascade" }),
  title: text("title").notNull().default(""),
  blocks: jsonb("blocks").$type<unknown[]>().notNull().default([]),
  version: integer("version").notNull().default(1),
  updatedBy: integer("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
},
  () => [orgPolicy()]);

/** A proposal saved as a starting point for others, for one project type or for all (type_key null). */
export const proposalTemplates = pgTable("proposal_templates", {
  organizationId: orgId(),
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  typeKey: text("type_key"),
  blocks: jsonb("blocks").$type<unknown[]>().notNull(),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
},
  (t) => [foreignKey({ columns: [t.organizationId, t.typeKey], foreignColumns: [projectTypes.organizationId, projectTypes.key] }), orgPolicy()]);

/** Standard texts people saved from a terms block (warranty, exclusions...), offered in every proposal. */
export const termsLibrary = pgTable("terms_library", {
  organizationId: orgId(),
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  doc: jsonb("doc").$type<unknown>().notNull(),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
},
  () => [orgPolicy()]);

/**
 * The proposal exactly as it was when a quote was made or updated from it: its blocks, the BOQ lines and the cover
 * details. The quote's print page, PDF and email use this copy, so a sent proposal never changes afterwards.
 */
export const proposalSnapshots = pgTable("proposal_snapshots", {
  organizationId: orgId(),
  id: serial("id").primaryKey(),
  proposalId: integer("proposal_id")
    .notNull()
    .references(() => proposals.id, { onDelete: "cascade" }),
  quoteId: integer("quote_id")
    .notNull()
    .unique()
    .references(() => quotes.id, { onDelete: "cascade" }),
  blocks: jsonb("blocks").$type<unknown[]>().notNull(),
  /** { lines, sections, vatPct } as the price block draws them. */
  boq: jsonb("boq").$type<unknown>().notNull(),
  /** Customer, contact, site, project and quote numbers, date (components/proposal/proposal-document.tsx CoverInfo). */
  cover: jsonb("cover").$type<unknown>().notNull(),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
},
  () => [orgPolicy()]);

// ---------- Chat ----------

/**
 * A conversation in the team chat: a direct message between two people (`dm`), a named group channel (`group`), the
 * thread of a deal or project (`record`), or one person's Activity feed where mention cards land (`system`).
 */
export const chatChannels = pgTable(
  "chat_channels",
  {
    organizationId: orgId(),
    id: serial("id").primaryKey(),
    kind: text("kind", { enum: ["dm", "group", "record", "system"] }).notNull(),
    name: text("name").notNull().default(""),
    topic: text("topic").notNull().default(""),
    isPrivate: boolean("is_private").notNull().default(false),
    /** "smallerId:largerId" for a DM, so two people only ever have one. */
    dmKey: text("dm_key").unique(),
    /** deal or project, for a record thread. */
    recordType: text("record_type"),
    recordId: integer("record_id"),
    /** Whose Activity feed this is (kind = system). */
    ownerId: integer("owner_id").references(() => users.id, { onDelete: "cascade" }),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    lastMessageAt: timestamp("last_message_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("chat_channels_record_idx").on(t.recordType, t.recordId), uniqueIndex("chat_channels_owner_idx").on(t.ownerId), orgPolicy()],
);

/** Who is in a conversation, and how far they have read. */
export const chatMembers = pgTable(
  "chat_members",
  {
    organizationId: orgId(),
    channelId: integer("channel_id")
      .notNull()
      .references(() => chatChannels.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["owner", "member"] }).notNull().default("member"),
    /** The last message id they have seen; everything after it counts as unread. */
    lastReadId: integer("last_read_id").notNull().default(0),
    mutedUntil: timestamp("muted_until", { withTimezone: true }),
    pinned: boolean("pinned").notNull().default(false),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.channelId, t.userId] }), index("chat_members_user_idx").on(t.userId), orgPolicy()],
);

/**
 * One chat message. Mentions are kept in the text as `@[Name](user:12)` and in `mentions` for lookups; a `card` attaches a
 * record (deal, quote, task...). `source` says where it came from when it was not typed in the chat (a timeline note, a task).
 */
export const chatMessages = pgTable(
  "chat_messages",
  {
    organizationId: orgId(),
    id: serial("id").primaryKey(),
    channelId: integer("channel_id")
      .notNull()
      .references(() => chatChannels.id, { onDelete: "cascade" }),
    /** Null for lines the portal writes itself. */
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    kind: text("kind", { enum: ["text", "card", "system"] }).notNull().default("text"),
    body: text("body").notNull().default(""),
    mentions: integer("mentions").array().notNull().default(sql`'{}'::integer[]`),
    card: jsonb("card").$type<ChatCard>(),
    /** The message this one quotes. */
    replyToId: integer("reply_to_id"),
    /** The message this one is a thread reply to. */
    threadId: integer("thread_id"),
    replyCount: integer("reply_count").notNull().default(0),
    /** chat, activity, task */
    source: text("source").notNull().default("chat"),
    sourceId: integer("source_id"),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("chat_messages_channel_idx").on(t.channelId, t.id),
    index("chat_messages_thread_idx").on(t.threadId),
    index("chat_messages_mentions_idx").using("gin", t.mentions),
    // message search (pg_trgm is switched on by scripts/migrate.ts)
    index("chat_messages_body_trgm_idx").using("gin", t.body.op("gin_trgm_ops")),
    orgPolicy(),
  ],
);

/** Emoji reactions on a message, one row per person per emoji. */
export const chatReactions = pgTable(
  "chat_reactions",
  {
    organizationId: orgId(),
    messageId: integer("message_id")
      .notNull()
      .references(() => chatMessages.id, { onDelete: "cascade" }),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    emoji: text("emoji").notNull(),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.userId, t.emoji] }), orgPolicy()],
);

/** Each person's chat settings: status (do not disturb), sounds and desktop alerts, last seen. */
export const chatPrefs = pgTable("chat_prefs", {
  organizationId: orgId(),
  userId: integer("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** auto = online while the portal is open, away, dnd */
  status: text("status", { enum: ["auto", "away", "dnd"] }).notNull().default("auto"),
  dndUntil: timestamp("dnd_until", { withTimezone: true }),
  statusText: text("status_text").notNull().default(""),
  sound: boolean("sound").notNull().default(true),
  desktop: boolean("desktop").notNull().default(true),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
},
  () => [orgPolicy()]);

// ---------- Notifications ----------

/**
 * One line in someone's bell. `assign` = a record was given to them; `system` = a rule found work that is due or late
 * (lib/notifications/rules.ts); `digest` = the admin's daily team summary. `dedupe_key` makes each step of a rule fire
 * once per person ("deal_no_quote:12:overdue"). A system alert is resolved when its condition no longer holds.
 */
export const notifications = pgTable(
  "notifications",
  {
    organizationId: orgId(),
    id: serial("id").primaryKey(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["assign", "system", "digest"] }).notNull(),
    /** The rule or event key, e.g. deal_no_quote, task_overdue, deal_assigned. */
    rule: text("rule").notNull(),
    priority: text("priority", { enum: ["critical", "high", "normal", "info"] }).notNull().default("normal"),
    title: text("title").notNull(),
    body: text("body").notNull().default(""),
    /** Where clicking it goes (a portal path). */
    link: text("link").notNull().default(""),
    recordType: text("record_type"),
    recordId: integer("record_id"),
    /** Who did it (assignments); null for the system. */
    actorId: integer("actor_id").references(() => users.id, { onDelete: "set null" }),
    dedupeKey: text("dedupe_key").notNull(),
    /** The deadline the alert is about, for "in 3 h" / "2 days late". */
    dueAt: timestamp("due_at", { withTimezone: true }),
    readAt: timestamp("read_at", { withTimezone: true }),
    snoozedUntil: timestamp("snoozed_until", { withTimezone: true }),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("notifications_user_key_idx").on(t.userId, t.dedupeKey),
    index("notifications_user_idx").on(t.userId, t.resolvedAt, t.readAt),
    index("notifications_rule_idx").on(t.rule, t.resolvedAt),
    orgPolicy(),
  ],
);

/**
 * Server errors (Admin › Errors), written by instrumentation.ts onRequestError: which page or action failed, for whom and
 * why, so first-week problems are seen instead of guessed. Kept 60 days.
 */
export const errorLog = pgTable(
  "error_log",
  {
    organizationId: orgIdNullable(),
    id: serial("id").primaryKey(),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
    path: text("path").notNull().default(""),
    method: text("method").notNull().default(""),
    /** render, route, action, proxy */
    routeType: text("route_type").notNull().default(""),
    routePath: text("route_path").notNull().default(""),
    message: text("message").notNull().default(""),
    digest: text("digest").notNull().default(""),
    stack: text("stack").notNull().default(""),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [
    index("error_log_at_idx").on(t.at),
    // an error on the sign-in page belongs to no organisation: it may be written, and only the platform console reads it
    pgPolicy("org_isolation", {
      for: "all",
      using: sql`organization_id = ${ORG_SETTING}`,
      withCheck: sql`organization_id IS NULL OR organization_id = ${ORG_SETTING}`,
    }),
  ],
);

/** Who changed what in the money side (and later everywhere): one row per action, with the record before and after. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    userId: integer("user_id").references(() => users.id, { onDelete: "set null" }),
    /** e.g. "invoice.issue", "payment.void", "bill.create". */
    action: text("action").notNull(),
    /** Table-ish name of the record ("invoice", "payment", "bill"...) and its id. */
    entity: text("entity").notNull(),
    entityId: integer("entity_id"),
    /** One line for people: "INV-00123 issued to Acme, AED 5,250.00". */
    summary: text("summary").notNull().default(""),
    before: jsonb("before"),
    after: jsonb("after"),
    ip: text("ip").notNull().default(""),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("audit_log_entity_idx").on(t.entity, t.entityId), index("audit_log_org_at_idx").on(t.organizationId, t.at), orgPolicy()],
);

/**
 * A saved document as it was before each correction (lib/corrections.ts): its old entry is reversed and a new one posted,
 * and here is who changed it, why, and what it said before. Never changed or removed.
 */
export const documentVersions = pgTable(
  "document_versions",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    /** invoice, bill (also an expense), payment, supplier_payment. */
    docType: text("doc_type").notNull(),
    docId: integer("doc_id").notNull(),
    /** 1 = as first saved. */
    version: integer("version").notNull(),
    reason: text("reason").notNull(),
    /** What changed, one plain line each: "Total: 1,050.00 → 945.00". */
    changes: text("changes").array().notNull().default(sql`'{}'::text[]`),
    /** The document and its lines before the change. */
    before: jsonb("before").notNull(),
    changedBy: integer("changed_by").references(() => users.id, { onDelete: "set null" }),
    changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("document_versions_doc_uq").on(t.organizationId, t.docType, t.docId, t.version), orgPolicy()],
);

/**
 * A new quote, invoice or bill as far as its writer got: the form's own values, saved while typing. No number and not in
 * the books; only the writer sees it, and it is deleted in the transaction that makes the document (lib/drafts.ts).
 */
export const docDrafts = pgTable(
  "doc_drafts",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** quote, invoice, bill (lib/draft-kinds.ts). */
    kind: text("kind").notNull(),
    /** Who it is for, as the list of drafts shows it. */
    label: text("label").notNull().default(""),
    total: numeric("total", { precision: 15, scale: 3, mode: "number" }).notNull().default(0),
    data: jsonb("data").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("doc_drafts_mine_idx").on(t.organizationId, t.userId, t.kind), orgPolicy()],
);

/**
 * How a company writes the number of each kind of document (Settings › Numbers). No row = the usual format of that
 * document (the module files in src/modules). Numbers are only taken through takeNumber() in lib/doc-numbers.ts.
 */
export const docSeries = pgTable(
  "doc_series",
  {
    organizationId: orgId(),
    key: text("key").notNull(),
    prefix: text("prefix").notNull(),
    year: text("year", { enum: ["none", "yyyy", "yy"] }).notNull(),
    digits: integer("digits").notNull(),
    /** Starts at 1 again each financial year. */
    yearly: boolean("yearly").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: integer("updated_by").references(() => users.id, { onDelete: "set null" }),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.key] }),
    check("doc_series_yearly_has_year", sql`NOT ${t.yearly} OR ${t.year} <> 'none'`),
    orgPolicy(),
  ],
);

/** The running numbers: one per document, and one per financial year when it starts again (period 0 = never). */
export const docCounters = pgTable(
  "doc_counters",
  {
    organizationId: orgId(),
    key: text("key").notNull(),
    period: integer("period").notNull().default(0),
    nextNumber: integer("next_number").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.key, t.period] }), orgPolicy()],
);

// ---------- Ledger (accounts plan A1): chart of accounts, journals, tax codes, bank accounts ----------

/**
 * Chart of accounts. Group accounts only add up their children; postings go to leaf accounts. Accounts with a
 * system_key (AR, AP, VAT, inventory, the expense categories...) are the ones the portal posts to by itself: they can be
 * renamed and renumbered but not retyped or switched off. Seeded from a template by ensureLedger() (lib/ledger/setup.ts).
 */
export const ledgerAccounts = pgTable(
  "accounts",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    type: text("type", { enum: ["asset", "liability", "equity", "income", "expense"] }).notNull(),
    /** Finer kind used by reports and pickers: bank, cash, receivable, payable, inventory, tax, cogs, fixed_asset, other. */
    subtype: text("subtype").notNull().default("other"),
    parentId: integer("parent_id").references((): AnyPgColumn => ledgerAccounts.id),
    isGroup: boolean("is_group").notNull().default(false),
    systemKey: text("system_key"),
    currency: text("currency").notNull().default("AED"),
    isActive: boolean("is_active").notNull().default(true),
    description: text("description").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("accounts_code_uq").on(t.organizationId, t.code),
    uniqueIndex("accounts_system_key_uq").on(t.organizationId, t.systemKey).where(sql`system_key IS NOT NULL`),
    index("accounts_parent_idx").on(t.parentId),
    orgPolicy(),
  ],
);

/** Tax codes of the organisation's regime (UAE: SR, ZR, EX, RC, IM, OS), copied from lib/tax so accounts can be set per code. */
export const taxCodes = pgTable(
  "tax_codes",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    code: text("code").notNull(),
    label: text("label").notNull(),
    ratePct: numeric("rate_pct", { precision: 6, scale: 3, mode: "number" }).notNull(),
    selfAssessed: boolean("self_assessed").notNull().default(false),
    /** Return boxes it feeds on sales and on purchases (VAT 201 box numbers). */
    saleBoxes: text("sale_boxes").array().notNull().default(sql`'{}'::text[]`),
    purchaseBoxes: text("purchase_boxes").array().notNull().default(sql`'{}'::text[]`),
    isActive: boolean("is_active").notNull().default(true),
  },
  (t) => [uniqueIndex("tax_codes_code_uq").on(t.organizationId, t.code), orgPolicy()],
);

/** The parts of a tax code (UAE VAT: one; GST: CGST + SGST or IGST) and the accounts each part posts to. */
export const taxCodeComponents = pgTable(
  "tax_code_components",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    taxCodeId: integer("tax_code_id")
      .notNull()
      .references(() => taxCodes.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    label: text("label").notNull(),
    share: numeric("share", { precision: 6, scale: 4, mode: "number" }).notNull().default(1),
    /** Tax charged on sales (output) and tax paid on purchases (input). Self-assessed codes use both. */
    salesAccountId: integer("sales_account_id").references(() => ledgerAccounts.id),
    purchaseAccountId: integer("purchase_account_id").references(() => ledgerAccounts.id),
  },
  (t) => [uniqueIndex("tax_code_components_uq").on(t.taxCodeId, t.key), orgPolicy()],
);

/** Where money is kept: each bank account, cash box or card is one ledger account plus these details. */
export const bankAccounts = pgTable(
  "bank_accounts",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    accountId: integer("account_id")
      .notNull()
      .references(() => ledgerAccounts.id),
    name: text("name").notNull(),
    kind: text("kind", { enum: ["bank", "cash", "card", "petty"] }).notNull(),
    bankName: text("bank_name").notNull().default(""),
    accountNumber: text("account_number").notNull().default(""),
    iban: text("iban").notNull().default(""),
    swift: text("swift").notNull().default(""),
    /** The account holder as the bank knows it, printed on invoices; empty = our company name. */
    holderName: text("holder_name").notNull().default(""),
    currency: text("currency").notNull().default("AED"),
    /** The one picked by default for its kind (cash or bank payments). */
    isDefault: boolean("is_default").notNull().default(false),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("bank_accounts_account_uq").on(t.accountId), orgPolicy()],
);

/**
 * A download being made in the background (lib/export-jobs.ts): the address that makes the file, where it stands, and the
 * finished file on disk until it is removed after a day. Lower priority number goes first.
 */
export const exportJobs = pgTable(
  "export_jobs",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    url: text("url").notNull(),
    label: text("label").notNull(),
    /** queued, running, done, failed */
    status: text("status", { enum: ["queued", "running", "done", "failed"] }).notNull().default("queued"),
    priority: integer("priority").notNull().default(5),
    fileName: text("file_name"),
    contentType: text("content_type"),
    storedName: text("stored_name"),
    sizeBytes: integer("size_bytes"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp("started_at", { withTimezone: true }),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    /** When a browser tab picked it up. */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
  },
  (t) => [index("export_jobs_queue_idx").on(t.status, t.priority, t.id), index("export_jobs_user_idx").on(t.userId, t.status), orgPolicy()],
);

/** One row per organisation: what the last nightly look at its books found (lib/books-check.ts). */
export const booksChecks = pgTable(
  "books_checks",
  {
    organizationId: orgId().primaryKey(),
    /** The company day it was done for: once a night. */
    day: date("day").notNull(),
    checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
    /** How many checks do not agree, and since which day. */
    off: integer("off").notNull(),
    offSince: date("off_since"),
    /** Every check with its figures (lib/ledger/checks.ts BookCheck). */
    checks: jsonb("checks").$type<import("@/lib/ledger/checks").BookCheck[]>().notNull(),
  },
  () => [orgPolicy()],
);

/** One row per organisation: the settings of its books. */
export const accountingSettings = pgTable(
  "accounting_settings",
  {
    organizationId: orgId().primaryKey(),
    /** Nothing can be posted on or before this day (closed periods, filed VAT returns). */
    lockDate: date("lock_date"),
    /** The day the ledger starts (opening balances from Zoho are dated the day before). */
    cutoverDate: date("cutover_date"),
    /** VAT return length in months (UAE: 3, or 1 above AED 150M) and the month the first quarter of the year starts in. */
    vatPeriodMonths: integer("vat_period_months").notNull().default(3),
    vatPeriodStartMonth: integer("vat_period_start_month").notNull().default(1),
    /** Chart-of-accounts template and version it was seeded from (lets later versions add missing accounts). */
    coaTemplate: text("coa_template").notNull().default("ae-trading"),
    coaVersion: integer("coa_version").notNull().default(0),
    /** Opening balances: Zoho account name → our account id, remembered for the next import. */
    openingMap: jsonb("opening_map").$type<Record<string, number>>().notNull().default({}),
    /** Settings › Posting accounts: a system key → the account that posts instead of its usual one. */
    accountMap: jsonb("account_map").$type<Record<string, number>>().notNull().default({}),
    /** Inventory: the day item stock starts moving with bills and invoices (Inventory › Settings › Start stock). Empty = off. */
    stockStart: date("stock_start"),
    /** Selling more than is in stock: allow (stock goes negative, the cost follows when the bill comes) or block the invoice. */
    negativeStock: text("negative_stock", { enum: ["allow", "block"] }).notNull().default("block"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: integer("updated_by").references(() => users.id, { onDelete: "set null" }),
  },
  () => [orgPolicy()],
);

/**
 * A journal entry: posted and never changed. A mistake is undone by a reversal (reversal_of_id), never by an UPDATE or
 * DELETE: triggers in migration 0050 refuse both, refuse an entry whose lines do not balance, and refuse a date on or
 * before the lock date. source_type/source_id/purpose say which document posted it (unique, so posting is idempotent).
 */
export const journalEntries = pgTable(
  "journal_entries",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    number: text("number").notNull(),
    date: date("date").notNull(),
    /** manual, opening, invoice, credit_note, receipt, bill, expense, supplier_payment, bank_move, cheque, vat_settlement ... */
    sourceType: text("source_type").notNull(),
    sourceId: integer("source_id"),
    /** What the document posted ("post", "stock"...); a reversal adds ":rev", posting again after a correction "~2", "~3"... */
    purpose: text("purpose").notNull().default("post"),
    memo: text("memo").notNull().default(""),
    reversalOfId: integer("reversal_of_id").references((): AnyPgColumn => journalEntries.id),
    /** Sum of the debits (= sum of the credits), for lists. */
    total: numeric("total", { precision: 19, scale: 3, mode: "number" }).notNull(),
    currency: text("currency").notNull().default("AED"),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("journal_entries_number_uq").on(t.organizationId, t.number),
    uniqueIndex("journal_entries_source_uq").on(t.organizationId, t.sourceType, t.sourceId, t.purpose).where(sql`source_id IS NOT NULL`),
    uniqueIndex("journal_entries_reversal_uq").on(t.reversalOfId),
    index("journal_entries_date_idx").on(t.organizationId, t.date),
    orgPolicy(),
  ],
);

export const journalLines = pgTable(
  "journal_lines",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    entryId: integer("entry_id")
      .notNull()
      .references(() => journalEntries.id),
    lineNo: integer("line_no").notNull(),
    accountId: integer("account_id")
      .notNull()
      .references(() => ledgerAccounts.id),
    debit: numeric("debit", { precision: 19, scale: 3, mode: "number" }).notNull().default(0),
    credit: numeric("credit", { precision: 19, scale: 3, mode: "number" }).notNull().default(0),
    /** Foreign currency of the line (base currency when the same) and its amounts in that currency. */
    currency: text("currency").notNull().default("AED"),
    fxRate: numeric("fx_rate", { precision: 18, scale: 6, mode: "number" }).notNull().default(1),
    debitFc: numeric("debit_fc", { precision: 19, scale: 3, mode: "number" }).notNull().default(0),
    creditFc: numeric("credit_fc", { precision: 19, scale: 3, mode: "number" }).notNull().default(0),
    description: text("description").notNull().default(""),
    /** The contact the line is about, and as what (AR per customer, AP per supplier). */
    partyType: text("party_type", { enum: ["customer", "supplier"] }),
    partyId: integer("party_id"),
    /** Tax code and the taxable amount, so the VAT return can be built from the ledger. */
    taxCodeId: integer("tax_code_id").references(() => taxCodes.id),
    taxBase: numeric("tax_base", { precision: 19, scale: 3, mode: "number" }),
    /** Dimensions for profit per order, deal and project. No foreign keys: lines are never updated. */
    orderId: integer("order_id"),
    dealId: integer("deal_id"),
    projectId: integer("project_id"),
  },
  (t) => [
    index("journal_lines_entry_idx").on(t.entryId),
    index("journal_lines_account_idx").on(t.organizationId, t.accountId),
    index("journal_lines_party_idx").on(t.partyType, t.partyId),
    check("journal_lines_one_side", sql`debit >= 0 AND credit >= 0 AND (debit = 0) <> (credit = 0)`),
    orgPolicy(),
  ],
);

// ---------- Platform (the operator of the service) ----------

/**
 * The people who run the platform ("god mode"). They are not users of any organisation and sign in at /platform with a
 * password and a 6-digit code from an authenticator app (TOTP, required). Only the platform's own database role reads
 * this table: the app's role (zx_app) has no rights on it (production/saas-db-roles.sql).
 */
export const platformAdmins = pgTable("platform_admins", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  /** The TOTP secret, encrypted (lib/crypto.ts). */
  totpSecret: text("totp_secret").notNull(),
  isActive: boolean("is_active").notNull().default(true),
  sessionVersion: integer("session_version").notNull().default(1),
  /** The last TOTP time step used, so a code cannot be used twice. */
  lastTotpStep: integer("last_totp_step").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Everything a platform admin did: tenants made, paused, apps changed, every support visit (read-only or with changes,
 * and why). A tenant's admin sees the rows about their organisation in Admin (read only: zx_app may not change them).
 */
export const platformAuditLog = pgTable(
  "platform_audit_log",
  {
    id: serial("id").primaryKey(),
    organizationId: orgIdNullable(),
    adminId: integer("admin_id").references(() => platformAdmins.id, { onDelete: "set null" }),
    adminName: text("admin_name").notNull().default(""),
    /** tenant.create, tenant.suspend, tenant.apps, support.enter, support.changes, invite.create ... */
    action: text("action").notNull(),
    summary: text("summary").notNull().default(""),
    reason: text("reason").notNull().default(""),
    ip: text("ip").notNull().default(""),
    at: timestamp("at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("platform_audit_org_idx").on(t.organizationId, t.at),
    pgPolicy("org_isolation", { for: "select", using: sql`organization_id = ${ORG_SETTING}` }),
  ],
);

/**
 * A one-time link to join an organisation (/invite/<token>): made by the platform for a new tenant's first admin, or by
 * an organisation's admin for their staff. Only a hash of the token is kept. Opened through app_invite_lookup(), since
 * the person following the link is not signed in to the organisation yet.
 */
export const invites = pgTable(
  "invites",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    tokenHash: text("token_hash").notNull().unique(),
    email: text("email").notNull(),
    name: text("name").notNull().default(""),
    role: text("role", { enum: ["owner", "admin", "accountant", "sales", "store"] }).notNull().default("sales"),
    roleId: integer("role_id").references(() => roles.id, { onDelete: "set null" }),
    dataScope: text("data_scope", { enum: ["own", "all"] }).notNull().default("own"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    /** A user of the organisation, or null when the platform made it. */
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("invites_org_idx").on(t.organizationId, t.createdAt), orgPolicy()],
);

/**
 * What the platform sells (console › Packages): a name, a price in USD and the features inside. The platform console
 * alone reads and writes it; what a company got is copied to org_access.
 */
export const platformPackages = pgTable("platform_packages", {
  id: serial("id").primaryKey(),
  key: text("key").notNull().unique(),
  name: text("name").notNull(),
  hint: text("hint").notNull().default(""),
  /** USD a month. */
  price: numeric("price", { precision: 12, scale: 2, mode: "number" }).notNull().default(0),
  features: text("features").array().notNull().default(sql`'{}'::text[]`),
  userLimit: integer("user_limit"),
  storageMb: integer("storage_mb"),
  emailsPerDay: integer("emails_per_day"),
  sort: integer("sort").notNull().default(0),
  isActive: boolean("is_active").notNull().default(true),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * What the platform decided about a country (console › Countries): offered to new companies or not, and which accountant
 * checked its tax rules. The facts themselves are in lib/countries; a country with no row is offered and not checked.
 * The app only reads it (the VAT return says so while nobody checked).
 */
export const platformCountries = pgTable("platform_countries", {
  code: text("code").primaryKey(),
  isOffered: boolean("is_offered").notNull().default(true),
  /** The accountant who checked the tax codes, the return boxes and the papers, and when; empty = nobody yet. */
  checkedBy: text("checked_by").notNull().default(""),
  checkedOn: date("checked_on"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [pgPolicy("countries_read", { for: "select", using: sql`true` })]);

/** The platform's own settings (console › Platform settings), as text by key; what is not here has its usual value. */
export const platformSettings = pgTable("platform_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: integer("updated_by").references(() => platformAdmins.id, { onDelete: "set null" }),
});

/**
 * A company asking for a free trial on the SaaS sign-in page (/request-trial). It belongs to no organisation yet: only
 * the platform console reads it (zx_platform); the public form adds one through app_trial_request(), and the app's
 * role has no rights on the table. Approving creates the organisation (orgId) with the contact as its first admin.
 */
export const trialRequests = pgTable(
  "trial_requests",
  {
    id: serial("id").primaryKey(),
    company: text("company").notNull(),
    contactName: text("contact_name").notNull(),
    email: text("email").notNull(),
    phone: text("phone").notNull().default(""),
    teamSize: text("team_size").notNull().default(""),
    message: text("message").notNull().default(""),
    ip: text("ip").notNull().default(""),
    status: text("status", { enum: ["new", "approved", "declined"] }).notNull().default("new"),
    orgId: integer("org_id").references(() => organizations.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decidedBy: integer("decided_by").references(() => platformAdmins.id, { onDelete: "set null" }),
    declineReason: text("decline_reason").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("trial_requests_status_idx").on(t.status, t.createdAt)],
);

/**
 * A "forgot password" link (/reset-password/<token>), emailed from the platform mailbox (lib/platform-mail.ts). Works
 * once, for an hour. Only a hash of the token is kept. Opened through app_reset_lookup(), since the person following the
 * link is not signed in.
 */
export const passwordResets = pgTable(
  "password_resets",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    userId: integer("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    /** The address that asked for it (for the audit trail). */
    ip: text("ip").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("password_resets_user_idx").on(t.userId, t.createdAt), orgPolicy()],
);

export interface PayslipAttendance {
  daysIn: number;
  late: number;
  absent: number;
  medical: number;
  other: number;
  hours: number;
}

/**
 * The import centre (/import): one file brought in from another system. While it is open its rows are checked and put
 * right on the screen; an import writes them all at once, and can be taken back until something uses them.
 */
export const importBatches = pgTable(
  "import_batches",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    /** customers, suppliers, items, stock, receivables, payables, trial_balance (lib/import-center/kinds.ts). */
    kind: text("kind").notNull(),
    fileName: text("file_name").notNull(),
    sheet: text("sheet").notNull().default(""),
    /** The headings of the file, and which of its columns is which field. */
    headers: jsonb("headers").$type<string[]>().notNull(),
    columns: jsonb("columns").$type<Record<string, number>>().notNull().default({}),
    options: jsonb("options").$type<{ dates?: "dmy" | "mdy"; update?: boolean }>().notNull().default({}),
    status: text("status", { enum: ["open", "done", "undone"] }).notNull().default("open"),
    /** What the import did, in numbers. */
    result: jsonb("result").$type<Record<string, number>>(),
    createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    doneBy: integer("done_by").references(() => users.id, { onDelete: "set null" }),
    doneAt: timestamp("done_at", { withTimezone: true }),
    undoneAt: timestamp("undone_at", { withTimezone: true }),
  },
  (t) => [index("import_batches_kind_idx").on(t.organizationId, t.kind, t.status), uniqueIndex("import_batches_open_uq").on(t.organizationId, t.kind).where(sql`status = 'open'`), orgPolicy()],
);

export const importRows = pgTable(
  "import_rows",
  {
    id: serial("id").primaryKey(),
    organizationId: orgId(),
    batchId: integer("batch_id")
      .notNull()
      .references(() => importBatches.id, { onDelete: "cascade" }),
    /** The row's number in the file, as Excel shows it. */
    rowNo: integer("row_no").notNull(),
    cells: jsonb("cells").$type<string[]>().notNull(),
    /** What was put right on the screen, by field: wins over the file. */
    edits: jsonb("edits").$type<Record<string, string>>().notNull().default({}),
    skipped: boolean("skipped").notNull().default(false),
    /** What this row made, so the import can be taken back (lib/import-center/run.ts). */
    made: jsonb("made").$type<ImportMade[]>().notNull().default([]),
  },
  (t) => [index("import_rows_batch_idx").on(t.batchId, t.rowNo), orgPolicy()],
);
