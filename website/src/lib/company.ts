/**
 * The legal company behind zeronixtech.com and where customers get help with orders (owner 2026-12-02, for Google
 * Merchant Center). The trading name, main phone and office address shown on the site come from Website › Settings
 * (brand); keep them and the policy pages (content/pages/*.md, published in Website › Content) in step with these.
 */
export const LEGAL_NAME = "Zeronix Technology LLC";

/** Shown in the footer, on Contact and About, and in the Organization schema (owner 2026-12-05, Merchant Center review). */
export const TRADE_LICENCE = { number: "1467798", authority: "Dubai DED" } as const;
export const VAT_TRN = "104865090500003";

/**
 * Brands Zeronix Technology LLC is an authorised reseller for (owner 2026-12-05). Shown with their logos on About.
 * partnerId: fill in from each brand's partner portal; an empty one is simply not shown.
 */
export const AUTHORISED_BRANDS = [
  { name: "Lenovo", logo: "/images/brands/lenovo.svg", href: "/brands/lenovo", partnerId: "" },
  { name: "HP", logo: "/images/brands/hp.svg", href: "/brands/hp", partnerId: "" },
  { name: "Dell", logo: "/images/brands/dell.svg", href: "/brands/dell", partnerId: "" },
] as const;

/** The company's main business site; zeronixtech.com is its online shop. */
export const MAIN_SITE = { url: "https://www.zeronix.ae", label: "zeronix.ae" } as const;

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
