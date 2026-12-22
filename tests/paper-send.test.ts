import "dotenv/config";
import { SignJWT } from "jose";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MESSAGES, fillMessage, messagesFor, paperValues, waLink, waNumber } from "@/lib/paper-message";
import { createTestOrg } from "./helpers/orgs";

let cookieValue: string | undefined;
const sent = vi.hoisted(() => [] as Record<string, unknown>[]);
const pages = vi.hoisted(() => [] as string[]);
vi.mock("server-only", () => ({}));
vi.mock("nodemailer", () => ({ default: { createTransport: () => ({ sendMail: async (m: Record<string, unknown>) => void sent.push(m), close: () => {} }) } }));
vi.mock("@/lib/pdf", () => ({ printPageToPdf: async (path: string) => (pages.push(path), Buffer.from("%PDF")), internalUrl: () => "" }));
const mockOrg = vi.hoisted(() => ({ id: 0 }));
vi.mock("@/db/org-context", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/db/org-context")>();
  const org = () => real.explicitOrgId() ?? (mockOrg.id || 1);
  return { ...real, resolveOrgId: async () => org(), resolveScope: async () => ({ org: org(), readOnly: false }) };
});
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => (cookieValue ? { value: cookieValue } : undefined) }), headers: async () => new Headers() }));

describe("the messages that carry a paper", () => {
  const v = paperValues({ paper: "delivery note", number: "DN-7", customer: "Noor School", contact: "Huda Salem", date: "1 Dec 2026", total: "", balance: "", dueDate: "", myName: "Sara", ourCompany: "Gulf Trading" });

  it("leaves no hole where a paper has no amount, and starts with a capital", () => {
    expect(fillMessage(DEFAULT_MESSAGES.whatsapp_text, v)).toBe("Hello Huda,\n\nHere is your delivery note DN-7 from Gulf Trading.\n\nBest regards,\nSara");
    expect(fillMessage(DEFAULT_MESSAGES.email_other_subject, v)).toBe("Delivery note DN-7 | Gulf Trading");
    expect(fillMessage(DEFAULT_MESSAGES.whatsapp_text, { ...v, total: "AED 1,050.00" })).toContain("from Gulf Trading: AED 1,050.00.");
  });

  it("offers the reminder first when an invoice is late", () => {
    expect(messagesFor("invoice")).toEqual(["invoice"]);
    expect(messagesFor("invoice", true)).toEqual(["reminder", "invoice"]);
    expect(messagesFor("credit")).toEqual(["other"]);
  });

  it("reads a phone number the way WhatsApp needs it", () => {
    expect(waNumber("+971 50 123 4567", "+968")).toBe("971501234567");
    expect(waNumber("050 123 4567, 04 333 2211", "+971")).toBe("971501234567");
    expect(waNumber("00971501234567", "+971")).toBe("971501234567");
    expect(waNumber("971501234567", "+971")).toBe("971501234567");
    expect(waNumber("9123 4567", "+968")).toBe("96891234567");
    expect(waNumber("", "+971")).toBe("");
    expect(waNumber("123", "+971")).toBe("");
    expect(waLink("96891234567", "Hi & bye\nnow")).toBe("https://wa.me/96891234567?text=Hi%20%26%20bye%0Anow");
  });
});

const live = !!process.env.DATABASE_URL && !!process.env.AUTH_SECRET;

describe.skipIf(!live)("sending papers (throwaway organisation)", () => {
  let db: typeof import("@/db").db;
  let schema: typeof import("@/db").schema;
  let D: typeof import("drizzle-orm");
  let X: typeof import("@/app/(app)/papers/actions");
  let settings: typeof import("@/lib/settings");
  const tag = `ZZSEND${Date.now()}`;
  const people: Record<string, number> = {};
  let companyId = 0;
  let invoiceId = 0;
  let late = 0;
  let today = "";

  const as = async (who: string) => {
    cookieValue = await new SignJWT({ name: who, email: `${tag}-${who}@example.test`, role: "sales", sv: 1 }).setProtectedHeader({ alg: "HS256" }).setSubject(String(people[who])).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET));
  };
  const mail = (o: object = {}) => ({ to: "huda@noor.test", subject: "Invoice", body: "Hello", ...o });

  beforeAll(async () => {
    vi.stubEnv("PLATFORM_SMTP_HOST", "mail.test");
    vi.stubEnv("PLATFORM_MAIL_FROM", "Zidran <no-reply@mail.test>");
    ({ db, schema } = await import("@/db"));
    D = await import("drizzle-orm");
    X = await import("@/app/(app)/papers/actions");
    settings = await import("@/lib/settings");
    today = (await import("@/lib/dates")).dubaiToday();
    const back = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
    mockOrg.id = (await createTestOrg({ name: tag }))[0].id;
    await (await import("@/lib/ledger/setup")).ledgerReady(mockOrg.id);
    await db.insert(schema.docSeries).values((["invoice", "journal"] as const).map((key) => ({ key, prefix: `${key}-`, year: "none" as const, digits: 4, yearly: false })));
    await db.update(schema.accountingSettings).set({ cutoverDate: back(90) }).where(D.eq(schema.accountingSettings.organizationId, mockOrg.id));
    await settings.setSetting("quote_trn", "100000000000003");
    for (const [who, role] of [["accountant", "accountant"], ["sales", "sales"], ["store", "store"]] as const) {
      people[who] = (await db.insert(schema.users).values({ name: who, email: `${tag}-${who}@example.test`, passwordHash: "x", role }).returning({ id: schema.users.id }))[0].id;
      await db.insert(schema.attendancePunches).values({ userId: people[who], day: today });
    }
    await as("accountant");
    companyId = (await db.insert(schema.contacts).values({ name: `${tag} Noor School`, nameNorm: `${tag.toLowerCase()} noor school`, region: "Dubai", email: "pay@noor.test", phone: "04 288 6500" }).returning({ id: schema.contacts.id }))[0].id;
    await db.insert(schema.contactPeople).values({ companyId, name: "Huda Salem", email: "huda@noor.test", whatsapp: "050 123 4567" });
    const A = await import("@/app/(app)/invoices/actions");
    const form = (issueDate: string, termsDays: number) => ({ companyId, issueDate, termsDays, customerAddress: "Dubai", vatPct: 5, lines: [{ description: "Goods", lineKind: "product" as const, qty: 1, unitPrice: 1000 }] });
    invoiceId = (await A.createInvoice(form(today, 30))).id;
    late = (await A.createInvoice(form(back(60), 30))).id;
  });
  beforeEach(() => {
    sent.length = 0;
    pages.length = 0;
  });

  it("opens with the address for invoices, the person's WhatsApp and the text filled in", async () => {
    const r = await X.openSend({ kind: "invoice", id: invoiceId });
    if (!r.ok) throw new Error(r.error);
    expect(r.data).toMatchObject({ email: "pay@noor.test", phone: "971501234567", mailReady: true, last: null, draft: false });
    expect(r.data.messages.map((m) => m.key)).toEqual(["invoice"]);
    expect(r.data.messages[0].body).toMatch(/Dear Huda Salem,[^]*for AED 1,050\.00[^]*Still to pay: AED 1,050\.00/);
    expect(r.data.whatsapp).toMatch(/^Hello Huda,[^]*your invoice /);
    const l = await X.openSend({ kind: "invoice", id: late });
    expect(l.ok && l.data.messages[0].subject).toMatch(/^Reminder: invoice /);
  });

  it("sends the PDF made from the print page, and the paper remembers it", async () => {
    expect(await X.sendPaper({ kind: "invoice", id: invoiceId, lang: "ar" }, mail({ cc: "boss@noor.test" }))).toEqual({ ok: true, markedSent: false });
    expect(pages).toEqual([`/print/invoice/${invoiceId}?lang=ar`]);
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ replyTo: { address: `${tag}-accountant@example.test` }, bcc: [] });
    expect((sent[0].attachments as { filename: string }[]).map((a) => a.filename)).toContain("invoice-0001.pdf");
    const r = await X.openSend({ kind: "invoice", id: invoiceId });
    expect(r.ok && r.data.last).toMatchObject({ to: "huda@noor.test, boss@noor.test", by: "accountant" });
    const other = await X.openSend({ kind: "invoice", id: late });
    expect(other.ok && other.data.last).toBeNull();
  });

  it("uses the company's reply address, and sends it a blind copy", async () => {
    await settings.setSettings({ mail_reply_to: "accounts@gulf.test", mail_copy_to: "records@gulf.test" });
    expect((await X.sendPaper({ kind: "statement", id: companyId, from: "2026-01-01", to: today }, mail())).ok).toBe(true);
    expect(sent[0]).toMatchObject({ replyTo: { address: "accounts@gulf.test" }, bcc: [{ address: "records@gulf.test" }] });
    expect(pages[0]).toBe(`/print/statement/${companyId}?from=2026-01-01&to=${today}`);
    // the customer's address list never names the copy
    const r = await X.openSend({ kind: "statement", id: companyId, from: "2026-01-01", to: today });
    expect(r.ok && r.data.last?.to).toBe("huda@noor.test");
  });

  it("refuses bad addresses, papers that are not there, and people who may not", async () => {
    expect(await X.sendPaper({ kind: "invoice", id: invoiceId }, mail({ to: "huda@" }))).toMatchObject({ ok: false, error: expect.stringMatching(/huda@/) });
    expect(await X.sendPaper({ kind: "invoice", id: 999_999_999 }, mail())).toMatchObject({ ok: false, error: expect.stringMatching(/cannot be sent/) });
    expect((await X.sendPaper({ kind: "letter" as never, id: 1 }, mail())).ok).toBe(false);
    // a salesperson who sees only their own records may not send a colleague's invoice; the store keeper none at all
    await db.update(schema.users).set({ dataScope: "own" } as never).where(D.eq(schema.users.id, people.sales));
    await as("sales");
    expect((await X.sendPaper({ kind: "invoice", id: invoiceId }, mail())).ok).toBe(false);
    await as("store");
    expect(await X.openSend({ kind: "invoice", id: invoiceId })).toMatchObject({ ok: false, error: expect.stringMatching(/may not/) });
    // the store keeper sees the customer, but not what they owe: not on the hover card, not on the sheet
    const S = await import("@/lib/auth/session");
    const owesOf = async () => {
      const access = (await S.loadAccess())!;
      const card = await (await import("@/lib/peek")).peek(access, "contact", companyId);
      const sheet = await (await import("@/lib/contact-sheet")).contactSheet(access, companyId);
      return { card: card?.lines.some((l) => l.label === "Owes us") ?? false, sheet: sheet?.seesOwed ?? false, amount: sheet?.position.theyOwe ?? 0 };
    };
    expect(await owesOf()).toEqual({ card: false, sheet: false, amount: 0 });
    await as("accountant");
    expect(await owesOf()).toMatchObject({ card: true, sheet: true });
    expect(sent).toHaveLength(0);
  });
});
