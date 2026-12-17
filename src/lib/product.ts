/**
 * The product's identity, in one place: its name, short name and tagline. Screens, emails, the web app manifest and page
 * titles read it from here instead of spelling the name out. Renaming the product is a change of
 * NEXT_PUBLIC_PRODUCT_NAME / NEXT_PUBLIC_PRODUCT_SHORT_NAME / NEXT_PUBLIC_PRODUCT_TAGLINE, no code change
 * (NEXT_PUBLIC_ values are built into the browser bundle, so set them before `next build`).
 *
 * Read it on the server. Client components get the name as a prop from their page or layout.
 */
export const PRODUCT = {
  name: process.env.NEXT_PUBLIC_PRODUCT_NAME || "ZeronixOS",
  shortName: process.env.NEXT_PUBLIC_PRODUCT_SHORT_NAME || "ZeronixOS",
  tagline: process.env.NEXT_PUBLIC_PRODUCT_TAGLINE || "CRM, sales, accounts and projects in one place",
} as const;
