import { describe, expect, it } from "vitest";
import { deliveryFee as portalFee, deliveryZones as portalZones } from "@/lib/website/store-core";
import { deliveryFee, deliveryZones, EMIRATES, freeDeliveryProgress, freeDeliverySentence } from "../website/src/lib/delivery";

// the site's copy of the delivery rules (cart, checkout, product page, /shipping); the portal charges the real order
const rules = {
  fee: 20,
  freeAbove: 500,
  emirateFees: { "Abu Dhabi": 30, "Umm Al Quwain": 35, "Ras Al Khaimah": 35, Fujairah: 35 },
  emirateFreeAbove: { "Abu Dhabi": 1000, "Umm Al Quwain": 1000, "Ras Al Khaimah": 1000, Fujairah: 1000 },
};
const money = (n: number) => `AED ${n.toLocaleString("en-US")}`;

describe("site delivery rules", () => {
  it("charge the same as the portal for every emirate and order size", () => {
    for (const em of ["", ...EMIRATES]) for (const goods of [0, 300, 499, 500, 999, 1000, 5000]) expect(deliveryFee(rules, goods, "delivery", em).toFixed(2)).toBe(portalFee(rules, goods, "delivery", em));
    expect(deliveryZones(rules)).toEqual(portalZones(rules));
  });

  it("works with a portal that sends no free amounts by emirate", () => {
    expect(deliveryFee({ fee: 25, freeAbove: 500, emirateFees: {} }, 600, "delivery", "Fujairah")).toBe(0);
  });

  it("shows the cart the next free-delivery amount and where it applies", () => {
    expect(freeDeliveryProgress(rules, 300)).toEqual({ left: 200, threshold: 500, where: "Dubai, Sharjah and Ajman" });
    expect(freeDeliveryProgress(rules, 600)).toEqual({ left: 400, threshold: 1000, where: "Abu Dhabi, Umm Al Quwain, Ras Al Khaimah and Fujairah", freeTo: "Dubai, Sharjah and Ajman" });
    expect(freeDeliveryProgress(rules, 1200)).toEqual({ left: 0, threshold: 1000, where: "" });
    // one amount for the whole UAE: no place names
    expect(freeDeliveryProgress({ fee: 20, freeAbove: 500, emirateFees: {} }, 100)).toEqual({ left: 400, threshold: 500, where: "" });
    expect(freeDeliveryProgress({ fee: 0, freeAbove: 0, emirateFees: {} }, 100)).toBeNull();
  });

  it("shows checkout the chosen emirate's amount", () => {
    expect(freeDeliveryProgress(rules, 600, "Abu Dhabi")).toEqual({ left: 400, threshold: 1000, where: "" });
    expect(freeDeliveryProgress(rules, 600, "Dubai")).toEqual({ left: 0, threshold: 500, where: "" });
  });

  it("writes one sentence for the product page", () => {
    expect(freeDeliverySentence(deliveryZones(rules), money)).toBe("Delivery is free on orders from AED 500 in Dubai, Sharjah and Ajman (AED 1,000 in the other emirates)");
    // a zone that never delivers free is left out, and then the rest are named
    expect(freeDeliverySentence(deliveryZones({ ...rules, emirateFreeAbove: { ...rules.emirateFreeAbove, Fujairah: 0 } }), money)).toBe(
      "Delivery is free on orders from AED 500 in Dubai, Sharjah and Ajman (AED 1,000 in Abu Dhabi, Umm Al Quwain and Ras Al Khaimah)",
    );
    expect(freeDeliverySentence(deliveryZones({ fee: 20, freeAbove: 500, emirateFees: {} }), money)).toBe("Delivery is free on orders from AED 500");
    expect(freeDeliverySentence(deliveryZones({ fee: 0, freeAbove: 0, emirateFees: {} }), money)).toBe("Delivery is free to all seven emirates");
    expect(freeDeliverySentence(deliveryZones({ fee: 20, freeAbove: 0, emirateFees: {} }), money)).toBe("We deliver to all seven emirates");
  });
});
