/** Matching goods typed by hand between a sale and its supplier bill. No database, so forms can use it too. */

/** A name as two documents are matched on it: no case, spaces or punctuation. */
export const goodsName = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .slice(0, 200);

/** A delivery fee charged to the customer: nobody sends us a goods bill for it. */
export const isDeliveryFee = (description: string) => /^(delivery|shipping)\b/i.test(description.trim());
