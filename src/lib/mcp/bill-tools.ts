import "server-only";
import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertFinance } from "@/lib/auth/session";
import { isCountryCode } from "@/lib/countries";
import { dubaiToday } from "@/lib/dates";
import { assertEditableDates } from "@/lib/doc-edit";
import { withOrg } from "@/lib/org";
import { phoneOwner } from "@/lib/party-phone";
import { parsePhone } from "@/lib/phone";
import { listBills } from "@/lib/purchases-data";
import { round2 } from "@/lib/quotation";
import { EMIRATES } from "@/lib/sales";
import { saveSupplierRecord } from "@/lib/supplier-save";
import { CodedError, errorText, UserError } from "@/lib/user-error";
import { dayString } from "@/lib/validation";
import { blankDoc, restore, sums, type DocState } from "@/components/doc-editor/state";
import { draftBill, draftBillInput, sameRef, VAT_TYPE_KEYS, vatTypesOf } from "./bill-draft";
import { newUploadKey, uploadLink } from "./bill-scan";
import { limit, link } from "./read-tools";
import { defineTool, finance, type McpCtx, type McpTool } from "./tool";
import { asUser, VIA } from "./write-tools";

/**
 * Entering supplier bills: find or add the supplier, then save the bill as a draft of the portal's bill form, shared with
 * the accounts team (lib/doc-drafts.ts). A person checks it against the scan and posts it; nothing here posts. Every tool
 * needs the Accounts app.
 */

const NEEDS = "needs the Accounts app";
const S = schema.suppliers;
const B = schema.bills;
const D = schema.docDrafts;
const day = dayString("Dates are YYYY-MM-DD");
const digits = (s: string) => s.replace(/\D/g, "");
const sameName = (name: string) => sql`lower(regexp_replace(trim(${S.name}), '\\s+', ' ', 'g')) = ${name.trim().replace(/\s+/g, " ").toLowerCase()}`;
const trnIs = (trn: string) => sql`regexp_replace(${S.trn}, '\\D', '', 'g') = ${digits(trn)}`;
const refIs = (ref: string) => sql`lower(regexp_replace(${B.supplierRef}, '\\s+', '', 'g')) = ${sameRef(ref)}`;

const supplierLink = (c: McpCtx, id: number) => `${c.base}/accounts/suppliers/${id}`;
const draftLink = (c: McpCtx, id: number) => `${c.base}/accounts/bills/new?draft=${id}`;

const findSupplier = defineTool({
  name: "find_supplier",
  title: "Find a supplier",
  description:
    "Look up a supplier by name, TRN or bill number (theirs or our ZBL number). Searches every supplier, also those with only paid bills or switched off. Returns id, name, TRN, phone, open bill count and a portal link. Use it before create_supplier and create_draft_bill.",
  needs: finance,
  needsText: NEEDS,
  input: z.object({ query: z.string().trim().min(2).max(100).describe("Name, TRN or bill number") }),
  async run(a, c) {
    const like = `%${a.query.replace(/[\\%_]/g, (x) => `\\${x}`)}%`;
    const trn = digits(a.query);
    const rows = await db
      .select({ id: S.id, name: S.name, trn: S.trn, phone: S.phone, isActive: S.isActive })
      .from(S)
      .where(
        or(
          sql`${S.name} ILIKE ${like}`,
          trn.length >= 5 ? sql`regexp_replace(${S.trn}, '\\D', '', 'g') LIKE ${`%${trn}%`}` : undefined,
          sql`EXISTS (SELECT 1 FROM ${B} WHERE ${B.supplierId} = ${S.id} AND ${B.status} <> 'void' AND (${refIs(a.query)} OR lower(${B.number}) = ${a.query.toLowerCase()}))`,
        ),
      )
      .orderBy(sql`(${sameName(a.query)}) DESC`, S.name)
      .limit(20);
    const open = new Map<number, number>();
    for (const r of rows) open.set(r.id, (await listBills({ kinds: ["bill", "opening"], supplierId: r.id, withVoid: false })).filter((b) => b.state.balance > 0).length);
    return { count: rows.length, suppliers: rows.map(({ isActive, ...r }) => ({ ...r, active: isActive, openBills: open.get(r.id) ?? 0, link: supplierLink(c, r.id) })) };
  },
});

const duplicate = (what: string, s: { id: number; name: string }, c: McpCtx) => new CodedError("DUPLICATE", `${what} already belongs to supplier "${s.name}" (id ${s.id}). Use that supplier.`, { supplierId: s.id, link: supplierLink(c, s.id) });

const createSupplier = defineTool({
  name: "create_supplier",
  title: "Create a supplier",
  write: true,
  needs: finance,
  needsText: NEEDS,
  description:
    "Add a supplier, with the details printed on their bill. Refuses with DUPLICATE and the existing id when the name, TRN or phone already belongs to a supplier: look with find_supplier first. Ask the user before calling.",
  input: z.object({
    name: z.string().trim().min(2, "Enter the supplier name").max(160),
    trn: z
      .string()
      .trim()
      .max(30)
      .refine((t) => !t || /^\d{15}$/.test(t.replace(/[\s-]/g, "")), "A TRN is 15 digits. Read it again, or leave it out")
      .default("")
      .describe("15 digits, as printed"),
    phone: z.string().trim().max(40).default("").describe("e.g. 04 123 4567, 050 123 4567 or +966 50 123 4567"),
    email: z.string().trim().max(200).default(""),
    address: z.string().trim().max(300).default(""),
    emirate: z.enum(EMIRATES).optional(),
    country: z.string().trim().toUpperCase().refine(isCountryCode, "country is an ISO code, e.g. AE, SA, CN").default("AE").describe("ISO country code, e.g. AE, SA, CN"),
    notes: z.string().trim().max(1900).default(""),
  }),
  async run(a, c) {
    const id = await asUser(
      c,
      { action: "create_supplier", entity: "supplier", summary: `supplier "${a.name}"` },
      async () => {
        const me = await assertFinance();
        const trn = digits(a.trn);
        const [byName] = await db.select({ id: S.id, name: S.name }).from(S).where(sameName(a.name)).limit(1);
        if (byName) throw duplicate(`"${a.name}"`, byName, c);
        const [byTrn] = trn ? await db.select({ id: S.id, name: S.name }).from(S).where(trnIs(trn)).limit(1) : [];
        if (byTrn) throw duplicate(`TRN ${trn}`, byTrn, c);
        const p = a.phone ? parsePhone(a.phone, a.country) : null;
        const byPhone = p?.valid ? await phoneOwner("supplier", p.e164) : null;
        if (byPhone) throw duplicate(`Phone ${p!.international}`, byPhone, c);
        return saveSupplierRecord(me.id, null, { name: a.name, trn, phone: a.phone, email: a.email, address: a.address, location: a.emirate ?? "", country: a.country, notes: [a.notes, `Added${VIA}`].filter(Boolean).join("\n") }, { phoneRequired: false });
      },
      (x) => x,
    );
    return { done: true, supplierId: id, link: supplierLink(c, id) };
  },
});

/** The bill drafts this person sees: everyone's shared ones and their own new ones. */
const visibleDrafts = (c: McpCtx) => and(eq(D.docType, "bill"), isNull(D.docId), or(eq(D.shared, true), eq(D.userId, c.auth.userId)));
const stateOf = (data: unknown): DocState => restore(blankDoc("bill"), data);

const createDraftBill = defineTool({
  name: "create_draft_bill",
  title: "Enter a supplier bill as a draft",
  write: true,
  needs: finance,
  needsText: NEEDS,
  description: [
    "Enter a supplier's bill from its PDF or photo as a DRAFT for the accounts team. Nothing is posted: no ledger entry, VAT, stock or payable until a person opens the draft in the portal, checks it against the scan and presses Save bill.",
    "Copy what is printed, line by line, with prices before VAT; never invent a figure. Show the user the supplier, bill number, date, lines, VAT type and total, and ask before calling.",
    "Refuses with a code: DUPLICATE (that supplier's bill number is entered already, as a bill or a draft), TOTAL_MISMATCH (lines + VAT are more than AED 1 off total_aed: read the bill again, do not adjust a price to make it fit), INVALID_VAT, INVALID_DATE, SUPPLIER_INACTIVE, NOT_FOUND.",
    "Pass every warning on to the user. The scan cannot be sent through this tool: upload it to uploadLink if you can send files over HTTP (multipart field `file`, PDF, PNG, JPG or WEBP, works once, for an hour), otherwise ask the user to press Add scan on the draft.",
  ].join(" "),
  input: draftBillInput,
  async run(a, c) {
    const key = newUploadKey();
    const saved = await asUser(
      c,
      { action: "create_draft_bill", entity: "bill_draft", summary: `draft bill ${a.bill_number} of supplier ${a.supplier_id}, AED ${a.total_aed}` },
      async () => {
        const me = await assertFinance();
        const orgId = c.auth.orgId;
        const closed = await withOrg(orgId, (tx) => assertEditableDates(tx, orgId, [a.bill_date])).then(
          () => null,
          (e) => {
            if (e instanceof UserError) return errorText(e);
            throw e;
          },
        );
        return withOrg(orgId, async (tx) => {
          // two calls for the same bill at the same moment: the second waits here and then finds the first one's draft
          await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('mcp_draft_bill'), ${a.supplier_id})`);
          const [supplier] = await tx.select({ id: S.id, name: S.name, trn: S.trn, termsDays: S.termsDays, isActive: S.isActive }).from(S).where(eq(S.id, a.supplier_id));
          if (!supplier) throw new CodedError("NOT_FOUND", `There is no supplier ${a.supplier_id}. Look it up with find_supplier.`);
          const [bill] = await tx.select({ id: B.id, number: B.number }).from(B).where(and(eq(B.supplierId, supplier.id), ne(B.status, "void"), refIs(a.bill_number))).limit(1);
          if (bill) throw new CodedError("DUPLICATE", `${supplier.name} bill ${a.bill_number} is already entered as ${bill.number}.`, { billId: bill.id, link: link.bill(c, bill.id) });
          const drafts = await tx.select({ id: D.id, data: D.data }).from(D).where(and(visibleDrafts(c), sql`${D.data}->>'supplierId' = ${String(supplier.id)}`));
          const twin = drafts.find((x) => sameRef(stateOf(x.data).supplierRef) === sameRef(a.bill_number));
          if (twin) throw new CodedError("DUPLICATE", `${supplier.name} bill ${a.bill_number} is already waiting as a draft.`, { draftId: twin.id, link: draftLink(c, twin.id) });
          const d = draftBill(a, supplier, { today: dubaiToday(), closed });
          const [row] = await tx
            .insert(D)
            .values({ organizationId: orgId, userId: me.id, docType: "bill", title: d.title, total: d.totals.totalAed, data: d.state, shared: true, uploadKey: key.uploadKey, uploadUntil: key.uploadUntil })
            .returning({ id: D.id });
          return { draftId: row.id, ...d.totals, warnings: d.warnings };
        });
      },
      (x) => x.draftId,
    );
    return { done: true, status: "draft", ...saved, link: draftLink(c, saved.draftId), uploadLink: uploadLink(c.base, key.token), uploadLinkUntil: key.uploadUntil };
  },
});

const listBillsTool = defineTool({
  name: "list_bills",
  title: "List supplier bills",
  description:
    "Supplier bills by bill date, supplier, VAT type and status, newest first. Status posted = every saved bill, paid or not; paid = fully paid ones; draft = bills waiting to be checked and posted (entered by Claude, or your own drafts). Voided bills and expenses paid on the spot are left out. A bill with lines of several VAT types is found under each. For what is owed, use bills_due.",
  needs: finance,
  needsText: NEEDS,
  input: z.object({
    from: day.optional().describe("Bill date from, YYYY-MM-DD"),
    to: day.optional().describe("Bill date to, YYYY-MM-DD"),
    supplier_id: z.number().int().positive().optional(),
    vat_type: z.enum(VAT_TYPE_KEYS).optional().describe("vat = 5%, zero = no VAT, rcm = reverse charge"),
    status: z.enum(["draft", "posted", "paid"]).default("posted"),
    limit: limit(),
  }),
  async run(a, c) {
    if (a.from && a.to && a.from > a.to) throw new UserError("'from' is after 'to'.");
    if (a.status === "draft") {
      const rows = await withOrg(c.auth.orgId, (tx) => tx.select({ id: D.id, title: D.title, data: D.data, shared: D.shared, savedAt: D.savedAt }).from(D).where(visibleDrafts(c)));
      const ids = [...new Set(rows.map((r) => Number(stateOf(r.data).supplierId)).filter((n) => Number.isInteger(n) && n > 0))];
      const names = new Map(ids.length ? (await db.select({ id: S.id, name: S.name }).from(S).where(inArray(S.id, ids))).map((s) => [s.id, s.name]) : []);
      const found = rows
        .map((r) => ({ r, s: stateOf(r.data) }))
        .map(({ r, s }) => ({ r, s, types: vatTypesOf(s.lines.filter((l) => !l.heading).map((l) => l.taxCode)) }))
        .filter(({ s, types }) => (!a.from || s.date >= a.from) && (!a.to || (!!s.date && s.date <= a.to)) && (!a.supplier_id || s.supplierId === String(a.supplier_id)) && (!a.vat_type || types.includes(a.vat_type)))
        .sort((x, y) => y.s.date.localeCompare(x.s.date) || y.r.id - x.r.id);
      const totals = found.map(({ s }) => sums(s).tax.total);
      return {
        count: found.length,
        totalAed: round2(totals.reduce((n, t) => n + t, 0)),
        bills: found.slice(0, a.limit).map(({ r, s, types }, i) => ({
          draftId: r.id,
          status: "draft",
          supplierId: Number(s.supplierId) || undefined,
          supplier: names.get(Number(s.supplierId)) ?? r.title,
          billNumber: s.supplierRef,
          billDate: s.date,
          vatTypes: types,
          totalAed: totals[i],
          proforma: s.proforma || undefined,
          fromClaude: r.shared || undefined,
          link: draftLink(c, r.id),
        })),
      };
    }
    const all = (await listBills({ kinds: ["bill", "opening"], supplierId: a.supplier_id, from: a.from, to: a.to, withVoid: false })).filter((b) => a.status !== "paid" || b.state.key === "paid");
    const codes = new Map<number, string[]>();
    if (all.length) {
      const I = schema.billItems;
      for (const l of await db.selectDistinct({ billId: I.billId, taxCode: I.taxCode }).from(I).where(inArray(I.billId, all.map((b) => b.id)))) codes.set(l.billId, [...(codes.get(l.billId) ?? []), l.taxCode]);
    }
    const typesOf = (id: number) => vatTypesOf(codes.get(id) ?? []);
    const found = a.vat_type ? all.filter((b) => typesOf(b.id).includes(a.vat_type!)) : all;
    return {
      count: found.length,
      totalAed: round2(found.reduce((n, b) => n + b.total, 0)),
      bills: found.slice(0, a.limit).map((b) => ({
        id: b.id,
        number: b.number,
        status: b.state.label,
        supplierId: b.supplierId,
        supplier: b.payee,
        billNumber: b.supplierRef,
        billDate: b.billDate,
        due: b.dueDate,
        vatTypes: typesOf(b.id),
        beforeVatAed: b.subtotal,
        vatAed: b.vatAmount,
        totalAed: b.total,
        balanceAed: b.state.balance,
        link: link.bill(c, b.id),
      })),
    };
  },
});

export const billTools: McpTool[] = [findSupplier, listBillsTool, createSupplier, createDraftBill];
