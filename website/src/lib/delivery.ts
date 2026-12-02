/**
 * Delivery charges as Website › Settings › Store sets them: a normal charge and free-delivery amount, and each emirate may
 * have its own of both. Mirrors the portal (src/lib/website/store-core.ts); the portal works the charge out again when the
 * order is placed, so what the cart and checkout show here is a preview. Pure, so tests can check it, and usable by both
 * the product page (server) and the cart (client).
 */

export const EMIRATES = ["Dubai", "Abu Dhabi", "Sharjah", "Ajman", "Umm Al Quwain", "Ras Al Khaimah", "Fujairah"] as const;

export interface DeliveryRules {
  fee: number;
  freeAbove: number;
  emirateFees: Partial<Record<string, number>>;
  /** Older portals do not send it. */
  emirateFreeAbove?: Partial<Record<string, number>>;
}

/** Emirates that share a charge and free-delivery amount (0 = none, or delivery is free anyway). */
export interface DeliveryZone {
  emirates: string[];
  fee: number;
  freeAbove: number;
}

const isSet = (v: number | undefined): v is number => typeof v === "number" && v >= 0;

/** One emirate's charge and free-delivery amount ("" = not chosen yet: the normal ones). */
export function emirateDelivery(rules: DeliveryRules, emirate = ""): { fee: number; freeAbove: number } {
  const fee = rules.emirateFees?.[emirate];
  const free = rules.emirateFreeAbove?.[emirate];
  return { fee: Math.max(0, isSet(fee) ? fee : rules.fee), freeAbove: Math.max(0, isSet(free) ? free : rules.freeAbove) };
}

/** The delivery charge for this cart, AED incl. VAT. */
export function deliveryFee(rules: DeliveryRules | undefined, goods: number, delivery: "delivery" | "pickup", emirate = ""): number {
  if (!rules || delivery === "pickup") return 0;
  const e = emirateDelivery(rules, emirate);
  return e.freeAbove > 0 && goods >= e.freeAbove ? 0 : e.fee;
}

export function deliveryZones(rules: DeliveryRules | undefined): DeliveryZone[] {
  if (!rules) return [];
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

/** "Dubai, Sharjah and Ajman" */
export function emirateList(names: string[]): string {
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * The free-delivery bar: how much more the cart needs. With an emirate, that emirate's amount; without one (the cart),
 * the next amount the cart has not reached, and where it applies when emirates differ. null = no bar (delivery is free
 * everywhere, or there is no free-delivery amount to reach).
 */
export function freeDeliveryProgress(rules: DeliveryRules | undefined, goods: number, emirate = ""): { left: number; threshold: number; where: string; freeTo?: string } | null {
  if (!rules) return null;
  if (emirate) {
    const e = emirateDelivery(rules, emirate);
    return e.fee > 0 && e.freeAbove > 0 ? { left: Math.max(0, e.freeAbove - goods), threshold: e.freeAbove, where: "" } : null;
  }
  const zones = deliveryZones(rules);
  const goal = zones.filter((z) => z.fee > 0 && z.freeAbove > 0);
  if (!goal.length) return null;
  const ahead = goal.filter((z) => z.freeAbove > goods);
  if (!ahead.length) return { left: 0, threshold: Math.max(...goal.map((z) => z.freeAbove)), where: "" };
  const next = Math.min(...ahead.map((z) => z.freeAbove));
  const nextZones = ahead.filter((z) => z.freeAbove === next);
  // one amount for every emirate that charges needs no place names
  const everywhere = nextZones.length === goal.length && zones.every((z) => z.fee === 0 || z.freeAbove > 0);
  // emirates this cart already delivers free to, said first so nobody there thinks they still pay
  const freeTo = zones.filter((z) => z.fee > 0 && z.freeAbove > 0 && z.freeAbove <= goods).flatMap((z) => z.emirates);
  return { left: next - goods, threshold: next, where: everywhere ? "" : emirateList(nextZones.flatMap((z) => z.emirates)), ...(freeTo.length ? { freeTo: emirateList(freeTo) } : {}) };
}

/**
 * One sentence for the product page text: "Delivery is free on orders from AED 500 in Dubai, Sharjah and Ajman (AED 1,000
 * in the other emirates)". `money` formats an amount.
 */
export function freeDeliverySentence(zones: DeliveryZone[], money: (n: number) => string): string {
  if (!zones.length || zones.every((z) => z.fee === 0)) return "Delivery is free to all seven emirates";
  const byAmount: { amount: number; emirates: string[] }[] = [];
  for (const z of zones) {
    const amount = z.fee === 0 ? 0 : z.freeAbove;
    if (amount <= 0 && z.fee > 0) continue; // never free there
    const g = byAmount.find((x) => x.amount === amount);
    if (g) g.emirates.push(...z.emirates);
    else byAmount.push({ amount, emirates: [...z.emirates] });
  }
  if (!byAmount.length) return "We deliver to all seven emirates";
  byAmount.sort((a, b) => a.amount - b.amount);
  const covered = byAmount.reduce((n, g) => n + g.emirates.length, 0);
  if (byAmount.length === 1 && covered === EMIRATES.length) return `Delivery is free on orders from ${money(byAmount[0].amount)}`;
  const where = (i: number) => (i === byAmount.length - 1 && i > 0 && covered === EMIRATES.length ? "the other emirates" : emirateList(byAmount[i].emirates));
  const [first, ...rest] = byAmount;
  const lead = first.amount === 0 ? `Delivery is free to ${where(0)}` : `Delivery is free on orders from ${money(first.amount)} in ${where(0)}`;
  return rest.length ? `${lead} (${rest.map((g, i) => `${money(g.amount)} in ${where(i + 1)}`).join("; ")})` : lead;
}
