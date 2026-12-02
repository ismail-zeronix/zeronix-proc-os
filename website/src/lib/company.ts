/**
 * The legal company behind zeronixtech.com and where customers get help with orders (owner 2026-12-02, for Google
 * Merchant Center). The trading name, main phone and office address shown on the site come from Website › Settings
 * (brand); keep them and the policy pages (content/pages/*.md, published in Website › Content) in step with these.
 */
export const LEGAL_NAME = "Zeronix Technology LLC";

/** Orders, delivery, returns and refunds. */
export const SUPPORT_EMAIL = "sales@zeronix.ae";

/** The shop's policy pages: footer bottom row, the phone menu and checkout. */
export const POLICY_LINKS = [
  { href: "/shipping", label: "Shipping" },
  { href: "/returns", label: "Returns and refunds" },
  { href: "/terms", label: "Terms" },
  { href: "/privacy", label: "Privacy" },
  { href: "/cookies", label: "Cookies" },
] as const;
