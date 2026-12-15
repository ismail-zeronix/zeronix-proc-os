import { z } from "zod";

/**
 * The shop's rules without a database (S.3): markup and rounding, order totals and VAT, the checkout form. Prices on the
 * site include 5% VAT, so totals split the VAT out of them rather than adding it.
 */

export const VAT_RATE = 0.05;

export const PAYMENT_METHODS = ["card", "request", "cod", "bank"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  card: "Pay online now: card, Apple Pay, Google Pay (Nomod)",
  request: "Order request: we confirm and send a payment link or invoice",
  cod: "Cash on delivery",
  bank: "Bank transfer",
};

/** How an order is paid, in words: an export order is always paid at the cargo agent, after they inspect the goods. */
export const EXPORT_PAYMENT_LABEL = "Pay after inspection at the cargo agent in Dubai";
export const paymentLabel = (o: { delivery: string; payment: PaymentMethod }) => (o.delivery === "export" ? EXPORT_PAYMENT_LABEL : PAYMENT_LABEL[o.payment]);

/**
 * How long a customer stays signed in: SESSION_IDLE_DAYS since their last visit, SESSION_MAX_DAYS in all. The account
 * holds no cards or passwords, so this is long; a session can be ended at once in Website › Customers.
 */
export const SESSION_IDLE_DAYS = 90;
export const SESSION_MAX_DAYS = 365;
export function sessionOpen(s: { createdAt: Date; lastSeenAt: Date; endedAt: Date | null }, now = Date.now()): boolean {
  return !s.endedAt && now - s.lastSeenAt.getTime() < SESSION_IDLE_DAYS * 86400_000 && now - s.createdAt.getTime() < SESSION_MAX_DAYS * 86400_000;
}

export const ORDER_STATUSES = ["new", "confirmed", "paid", "shipped", "delivered", "cancelled"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_LABEL: Record<OrderStatus, string> = { new: "New", confirmed: "Confirmed", paid: "Paid", shipped: "Shipped", delivered: "Delivered", cancelled: "Cancelled" };

export const EMIRATES = ["Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"] as const;

export interface StoreSettings {
  /** Added to a listing's price on import, in percent. */
  markupPercent: number;
  payments: PaymentMethod[];
  bankDetails: string;
  deliveryNote: string;
  /** The Google review link (owner 2026-12-13): a "Review us on Google" button in the delivered email; "" = no button. */
  reviewUrl: string;
  /** ZeronixOS users.id whose connected Mail mailbox sends store emails (sign-in codes, order confirmations). */
  mailUserId: number | null;
  /** Where new-order notices go. */
  notifyEmail: string;
  delivery: DeliveryRules;
  /** ZeronixOS users.id suggested as the salesperson when a web order becomes a Sales order. */
  webOrderOwnerId: number | null;
  /** Days a customer has to return an item (as on the Delivery and warranty page); 0 = not stated, so no return policy is published. */
  returnDays: number;
  /**
   * Selling area, stricter option: card and bank transfer also need a UAE IP. Off by default since the international
   * checkout (2026-12-13): as on Microless, the UAE delivery address decides, wherever the shopper browses from.
   */
  uaeOnlyPayments: boolean;
  /** Selling area: show a WhatsApp link next to the international order request. */
  abroadWhatsApp: boolean;
  /** ZeronixOS users.id who also hears about every international order request (the export salesperson); null = only the chat agents. */
  exportOwnerId: number | null;
}

/**
 * Delivery charge, AED incl. VAT. Collecting from the office is always free. Each emirate may have its own charge and its
 * own free-delivery amount (owner 2026-12-02: further emirates pay more and need a bigger order to deliver free).
 */
export interface DeliveryRules {
  /** The charge when no emirate fee applies; 0 = free delivery. */
  fee: number;
  /** Orders at or above this (incl. VAT) deliver free; 0 = no free-delivery amount. */
  freeAbove: number;
  /** A different charge for some emirates (e.g. further away); left out = the normal fee. */
  emirateFees: Partial<Record<string, number>>;
  /** A different free-delivery amount for some emirates; left out = the normal amount, 0 = never free there. */
  emirateFreeAbove?: Partial<Record<string, number>>;
}

export const DELIVERY_DEFAULTS: DeliveryRules = { fee: 0, freeAbove: 0, emirateFees: {}, emirateFreeAbove: {} };

export const STORE_DEFAULTS: StoreSettings = {
  markupPercent: 0,
  // "card" is left for the owner to switch on once Nomod is connected
  payments: ["request", "cod", "bank"],
  bankDetails: "",
  deliveryNote: "Delivery across the UAE in 2–4 working days.",
  reviewUrl: "",
  mailUserId: null,
  notifyEmail: "",
  delivery: DELIVERY_DEFAULTS,
  webOrderOwnerId: null,
  returnDays: 0,
  uaeOnlyPayments: false,
  abroadWhatsApp: true,
  exportOwnerId: null,
};

const isSet = (v: number | undefined): v is number => typeof v === "number" && v >= 0;

/** One emirate's charge and free-delivery amount ("" = an emirate not chosen yet: the normal ones). */
export function emirateDelivery(rules: DeliveryRules | undefined, emirate = ""): { fee: number; freeAbove: number } {
  const r = { ...DELIVERY_DEFAULTS, ...rules };
  const fee = r.emirateFees?.[emirate];
  const free = r.emirateFreeAbove?.[emirate];
  return { fee: Math.max(0, isSet(fee) ? fee : r.fee), freeAbove: Math.max(0, isSet(free) ? free : r.freeAbove) };
}

/** The delivery charge for an order, "25.00" (incl. VAT). `goods` is the cart total incl. VAT. */
export function deliveryFee(rules: DeliveryRules | undefined, goods: number | string, delivery: "delivery" | "pickup" | "export", emirate = ""): string {
  // handing an export order to the buyer's cargo agent in Dubai is free; the freight is between them and the agent
  if (delivery !== "delivery") return "0.00";
  const e = emirateDelivery(rules, emirate);
  if (e.freeAbove > 0 && Number(goods) >= e.freeAbove) return "0.00";
  return e.fee.toFixed(2);
}

/** Emirates that share a charge and free-delivery amount, in the order of EMIRATES: what the shop pages show. */
export interface DeliveryZone {
  emirates: string[];
  fee: number;
  /** 0 = no free-delivery amount (or delivery is free anyway). */
  freeAbove: number;
}

export function deliveryZones(rules: DeliveryRules | undefined): DeliveryZone[] {
  const zones: DeliveryZone[] = [];
  for (const em of EMIRATES) {
    const e = emirateDelivery(rules, em);
    const freeAbove = e.fee === 0 ? 0 : e.freeAbove;
    const z = zones.find((x) => x.fee === e.fee && x.freeAbove === freeAbove);
    if (z) z.emirates.push(em);
    else zones.push({ emirates: [em], fee: e.fee, freeAbove });
  }
  return zones;
}

/** The most delivery can cost for an order of this size anywhere in the UAE (the product page and the Google feed). */
export function highestDeliveryFee(rules: DeliveryRules | undefined, goods: number): number {
  return Math.max(0, ...EMIRATES.map((em) => Number(deliveryFee(rules, goods, "delivery", em))));
}

/** A quote line as Sales takes it: price per unit before VAT. */
export interface SalesLine {
  description: string;
  qty: number;
  unitPriceAed: number;
}

/**
 * A web order (prices with 5% VAT) as Sales quote lines (prices before VAT, VAT added on the subtotal by the quote's own
 * rule, lib/quotation.ts totals). Each unit price is the VAT-inclusive price / 1.05 to the fils; the delivery charge is
 * its own line. Rounding can leave the Sales total a few fils off the web total, so a line with quantity 1 (delivery
 * first) is nudged by a few fils until both totals agree. `diff` is what is still off (0 in all but odd cases).
 * An export order (`vatRate` 0) is priced without VAT already, so its lines go in as they are.
 */
export function salesLinesForWebOrder(
  items: Pick<OrderLine, "name" | "mpn" | "qty" | "unitPrice">[],
  deliveryFee: string | number,
  webTotal: string | number,
  totalOf: (lines: { qty: number; unitPrice: number }[]) => number,
  vatRate = VAT_RATE,
): { lines: SalesLine[]; total: number; diff: number } {
  const net = (incl: string | number) => Math.round((Number(incl) * 100) / (1 + vatRate)) / 100;
  const lines: SalesLine[] = items.map((i) => ({ description: i.mpn ? `${i.name} (part no. ${i.mpn})` : i.name, qty: i.qty, unitPriceAed: net(i.unitPrice) }));
  if (Number(deliveryFee) > 0) lines.push({ description: "Delivery", qty: 1, unitPriceAed: net(deliveryFee) });
  const target = Math.round(Number(webTotal) * 100);
  const sum = () => Math.round(totalOf(lines.map((l) => ({ qty: l.qty, unitPrice: l.unitPriceAed }))) * 100);
  // VAT on the subtotal moves the total in steps of 1.05 fils, so a few web totals cannot be hit exactly: then the
  // closest one is kept (1 fils off at most)
  const adjustable = [...lines].reverse().find((l) => l.qty === 1);
  if (adjustable && sum() !== target) {
    const base = Math.round(adjustable.unitPriceAed * 100);
    let best = { fils: base, off: Math.abs(sum() - target) };
    for (const step of [1, -1, 2, -2, 3, -3, 4, -4, 5, -5]) {
      adjustable.unitPriceAed = (base + step) / 100;
      const off = Math.abs(sum() - target);
      if (off < best.off) best = { fils: base + step, off };
      if (off === 0) break;
    }
    adjustable.unitPriceAed = best.fils / 100;
  }
  const total = sum() / 100;
  return { lines, total, diff: Math.round((Number(webTotal) - total) * 100) / 100 };
}

/** Stock label of a product on the site. */
export const AVAILABILITY = ["in_stock", "ships_soon", "on_order"] as const;
export type Availability = (typeof AVAILABILITY)[number];
export const AVAILABILITY_LABEL: Record<Availability, string> = { in_stock: "In stock", ships_soon: "Ships in 2–5 days", on_order: "On order" };

/**
 * A listing price plus the markup, rounded up to the next price ending in 9: 4,149 + 8% = 4,480.92 → 4,489.
 * Returns "4489.00" (two decimals, as list_price is stored).
 */
export function markedUp(price: string | number, percent: number): string {
  const raw = Number(price) * (1 + Math.max(0, percent) / 100);
  const whole = Math.ceil(Math.round(raw * 100) / 100);
  return (whole + ((9 - (whole % 10) + 10) % 10)).toFixed(2);
}

/** A product's price fields as stored (AED with VAT, two decimals as text). */
export interface PriceFields {
  listPrice: string | number | null;
  salePrice?: string | number | null;
  /** The sale waits until then (null = runs now): a campaign's sale is set up ahead and starts by itself. */
  saleStartsAt?: Date | string | null;
  saleEndsAt?: Date | string | null;
}

export interface EffectivePrice {
  /** What a buyer pays now: the sale price while a sale runs, else the list price; null = no price. "4149.00". */
  price: string | null;
  /** The list price struck through while a sale runs; null otherwise. */
  compareAt: string | null;
  /** ISO time the running sale ends; null when there is no sale or it has no end. */
  saleEndsAt: string | null;
  /** ISO time the running sale started, when it had a start; null otherwise. */
  saleStartsAt: string | null;
  onSale: boolean;
}

/**
 * The one rule for which price counts (site cards and pages, JSON-LD, checkout, carts, feeds, the Claude connector): a
 * sale runs while its price is above 0 and below the list price, its start is empty or past and its end is empty or still
 * ahead.
 */
export function effectivePrice(p: PriceFields, now: Date = new Date()): EffectivePrice {
  const list = p.listPrice === null || p.listPrice === undefined || p.listPrice === "" ? null : Number(p.listPrice);
  const sale = p.salePrice === null || p.salePrice === undefined || p.salePrice === "" ? null : Number(p.salePrice);
  const ends = p.saleEndsAt ? new Date(p.saleEndsAt) : null;
  const starts = p.saleStartsAt ? new Date(p.saleStartsAt) : null;
  const onSale = list !== null && list > 0 && sale !== null && sale > 0 && sale < list && (!starts || starts.getTime() <= now.getTime()) && (!ends || ends.getTime() > now.getTime());
  if (onSale) return { price: sale!.toFixed(2), compareAt: list!.toFixed(2), saleEndsAt: ends ? ends.toISOString() : null, saleStartsAt: starts ? starts.toISOString() : null, onSale: true };
  return { price: list === null || !Number.isFinite(list) ? null : list.toFixed(2), compareAt: null, saleEndsAt: null, saleStartsAt: null, onSale: false };
}

export interface OrderLine {
  productId: number;
  slug: string;
  name: string;
  mpn: string;
  qty: number;
  /** AED with VAT, per unit. */
  unitPrice: string;
}

/** The VAT in a web order's prices: none for an export order. */
export const orderVatRate = (delivery: string) => (delivery === "export" ? 0 : VAT_RATE);

/** The lines at export prices: the 5% VAT taken out of each unit price, to the fils (website lib/price.ts does the same). */
export const exportLines = <L extends { unitPrice: string }>(lines: L[]): L[] => lines.map((l) => ({ ...l, unitPrice: (Math.round((Number(l.unitPrice) * 100) / (1 + VAT_RATE)) / 100).toFixed(2) }));

/** Total with VAT, the VAT inside it and the amount before VAT, all as "1234.56". */
export function orderTotals(lines: Pick<OrderLine, "qty" | "unitPrice">[], vatRate = VAT_RATE): { subtotal: string; vat: string; total: string } {
  const totalFils = lines.reduce((s, l) => s + Math.round(Number(l.unitPrice) * 100) * l.qty, 0);
  const vatFils = Math.round(totalFils - totalFils / (1 + vatRate));
  return { subtotal: ((totalFils - vatFils) / 100).toFixed(2), vat: (vatFils / 100).toFixed(2), total: (totalFils / 100).toFixed(2) };
}

const text = (max: number) => z.string().trim().max(max);

export const addressSchema = z.object({
  emirate: z.union([z.enum(EMIRATES), z.literal("")]),
  area: text(120),
  street: text(200),
});
export type SiteAddress = z.infer<typeof addressSchema>;

/** One address in the customer address book: UAE only (an emirate is required), one of them the default. */
export const savedAddressSchema = z.object({
  id: z.string().trim().regex(/^[a-z0-9-]{1,40}$/i, "Bad address id"),
  label: text(40),
  emirate: z.enum(EMIRATES, "Please choose an emirate"),
  area: text(120).min(2, "Please enter the area"),
  street: text(200).min(3, "Please enter the building and street"),
  isDefault: z.boolean(),
});
export type SavedAddress = z.infer<typeof savedAddressSchema>;

/** The checkout's address: a UAE one, or for an export order the country, the city (`area`) and the cargo agent in Dubai. */
export const orderAddressSchema = addressSchema.extend({
  country: z.string().regex(/^[A-Z]{2}$/, "Please choose your country").optional(),
  agent: z.object({ name: text(120), phone: text(40), address: text(300) }).optional(),
});
export type OrderAddress = { emirate: string; area: string; street: string; country?: string; agent?: { name: string; phone: string; address: string } };

/** Where the shopper was at checkout, if they agreed to share it (browser location). */
export const locationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().min(0).max(1_000_000).optional(),
});

/**
 * A phone number we can call (the site's lib/validate.ts says the same to the shopper first): 8 to 15 digits with the
 * country code; a UAE number (+971, or typed without a code) is a 9-digit mobile 5X XXX XXXX or an 8-digit landline.
 */
export function phoneOk(v: string): boolean {
  const t = v.trim();
  if (!/^[+\d][\d\s().-]*$/.test(t)) return false;
  let digits = t.replace(/^00/, "+").replace(/\D/g, "");
  if (!t.startsWith("+") && !t.startsWith("00")) digits = `971${digits.replace(/^0+/, "")}`;
  if (digits.length < 8 || digits.length > 15) return false;
  return !digits.startsWith("971") || /^971(5\d{8}|[234679]\d{7})$/.test(digits);
}

/**
 * A UAE mobile for the checkout (owner 2026-12-13: online orders are for the UAE only): +971 5X with a real mobile
 * prefix, and not a made-up 0501234567 or 0500000000 (the site's validate.ts rules.uaeMobile says the same first).
 */
export function uaeMobileOk(v: string): boolean {
  const t = v.trim();
  if (!/^[+\d][\d\s().-]*$/.test(t)) return false;
  let digits = t.replace(/^00/, "+").replace(/\D/g, "");
  // typed without a "+": 0501234567, or the code without the plus (971501234567)
  if (!t.startsWith("+") && !t.startsWith("00") && !(digits.startsWith("971") && digits.length === 12)) digits = `971${digits.replace(/^0+/, "")}`;
  const m = /^9715([024568])(\d{7})$/.exec(digits);
  return !!m && !/^(\d)\1+$/.test(m[2]) && !["1234567", "7654321"].includes(m[2]);
}

/**
 * The two checkout modes (owner 2026-12-13): delivery to the UAE is the online checkout (pay online, on delivery or by
 * transfer); any other country sends an order request with no payment, and sales confirm price, shipping and terms.
 * "" (not chosen yet) counts as the UAE. The website has the same rule in lib/delivery-country.ts.
 */
export type CheckoutMode = "online" | "request";
export const checkoutMode = (deliveryCountry: string): CheckoutMode => (!deliveryCountry || deliveryCountry.toUpperCase() === "AE" ? "online" : "request");

/**
 * Online orders are always to a UAE address (checkoutSchema). With the stricter Selling-area tick on, card and bank
 * transfer also need a UAE IP (`country` = where the IP says they are, "" = not known, counted as the UAE).
 */
export const ONLY_IN_UAE: PaymentMethod[] = ["card", "bank"];
export function paymentsFrom(payments: PaymentMethod[], country: string, uaeOnly: boolean): PaymentMethod[] {
  if (!uaeOnly || !country || country === "AE") return payments;
  const left = payments.filter((p) => !ONLY_IN_UAE.includes(p));
  // nothing left to pay with from abroad: they can still send an order request (no payment)
  return left.length ? left : ["request"];
}

/** A card order still not paid this long after it was placed: staff call the customer (owner 2026-12-13). */
export const UNPAID_AFTER = 60 * 60_000;
export const unpaidCard = (o: { payment: string; paidAt: Date | null; status: string; createdAt: Date }, now = Date.now()) =>
  o.payment === "card" && !o.paidAt && o.status !== "cancelled" && now - o.createdAt.getTime() > UNPAID_AFTER;

/** A UAE TRN: 15 digits starting 100 (spaces allowed). */
export const trnOk = (v: string) => !v || /^100\d{12}$/.test(v.replace(/[\s-]/g, ""));

/** A name with at least two letters and no links. */
const nameOk = (v: string) => /\p{L}.*\p{L}/u.test(v) && !/https?:|www\.|@|<|>/i.test(v);

export const checkoutSchema = z
  .object({
    items: z.array(z.object({ slug: text(120).min(1), qty: z.number().int().min(1).max(100) })).min(1, "Your cart is empty").max(30),
    name: text(120).min(2, "Please enter your name").refine(nameOk, "Please enter your full name"),
    email: z.email("Please enter a valid email address").max(200),
    phone: text(40).refine(uaeMobileOk, "Please enter a UAE mobile number. Outside the UAE? Please order on WhatsApp."),
    company: text(160),
    trn: text(20).refine(trnOk, "A UAE TRN has 15 digits and starts with 100"),
    // online orders are delivered in the UAE only (owner 2026-12-13); older export orders stay as they were saved
    delivery: z.enum(["delivery", "pickup"], "We deliver online orders in the UAE only. Outside the UAE? Please order on WhatsApp."),
    address: orderAddressSchema,
    payment: z.enum(PAYMENT_METHODS),
    notes: text(1000),
    /** Kept for older pages still open: the checkout no longer asks for the shopper's location (2026-12-03). */
    location: locationSchema.nullable().optional(),
    /** The browser's cart id (abandoned carts), and the signed link of a reminder whose offer they are using. */
    cartKey: z.string().regex(/^[a-z0-9-]{8,40}$/i).optional(),
    offer: z.string().max(80).optional(),
    /** The offer or collection this visit last came through (the site's sessionStorage), for campaign results. */
    attribution: z
      .object({ campaign: z.string().regex(/^[a-z0-9-]{1,80}$/), section: z.string().regex(/^[a-z0-9-]{1,40}$/i), collection: z.string().regex(/^[a-z0-9-]{1,80}$/) })
      .partial()
      .optional(),
  })
  .refine((v) => v.delivery !== "delivery" || (v.address.emirate && `${v.address.area} ${v.address.street}`.trim().length >= 3), { message: "Please fill in the delivery address", path: ["address"] });
export type CheckoutInput = z.infer<typeof checkoutSchema>;

/** "WEB-00012". */
export const orderNumber = (id: number) => `WEB-${String(id).padStart(5, "0")}`;

export const profileSchema = z.object({
  name: text(120),
  phone: text(40).refine((v) => !v || phoneOk(v), "Please enter a valid phone number"),
  company: text(160),
  trn: text(20).refine(trnOk, "A UAE TRN has 15 digits and starts with 100"),
  address: addressSchema.optional(),
  /** The whole address book; left out = unchanged. */
  addresses: z.array(savedAddressSchema).max(10, "Up to 10 addresses").optional(),
  /** Where they want deliveries (the Deliver to dialog); left out = unchanged. */
  country: z
    .string()
    .trim()
    .toUpperCase()
    .refine((c) => c === "" || /^[A-Z]{2}$/.test(c), "Please choose a country")
    .optional(),
});

// ---------- international order requests (owner 2026-12-13) ----------

/** How the goods leave us: we ship, their cargo agent in Dubai, they collect, or talk it over with sales. */
export const EXPORT_SHIPPING = ["zeronix", "agent", "collect", "discuss"] as const;
export const EXPORT_SHIPPING_LABEL: Record<(typeof EXPORT_SHIPPING)[number], string> = {
  zeronix: "Zeronix arranges international shipping",
  agent: "My own cargo agent in Dubai",
  collect: "I collect from Zeronix in Dubai",
  discuss: "Discuss shipping with the sales team",
};

/**
 * The delivery side of an order request from the cart. No payment, no delivery charge, no VAT decision: the export team
 * confirms price, shipping and terms in a CRM quote. The country must be outside the UAE (UAE deliveries use checkout).
 */
export const requestDetailsSchema = z.object({
  country: z
    .string()
    .trim()
    .toUpperCase()
    .refine((c) => /^[A-Z]{2}$/.test(c), "Please choose the destination country")
    .refine((c) => c !== "AE", "Delivery in the UAE uses the normal checkout"),
  city: text(120).min(2, "Please enter the destination city"),
  address: text(300),
  postalCode: text(20),
  customerType: z.enum(["individual", "business"]),
  whatsapp: text(40).refine((v) => !v || phoneOk(v), "Please enter a valid WhatsApp number"),
  taxNumber: text(40),
  shipping: z.enum(EXPORT_SHIPPING),
  agent: z.object({ company: text(160), contact: text(120), phone: text(40), address: text(300) }).default({ company: "", contact: "", phone: "", address: "" }),
});
export type RequestDetailsInput = z.infer<typeof requestDetailsSchema>;

/** ZRX-REQ-000123 from the request's id. */
export const requestReference = (id: number) => `ZRX-REQ-${String(id).padStart(6, "0")}`;
