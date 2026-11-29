import { saasLook } from "./edition";

/**
 * The product's identity, in one place: its name, short name and tagline. Screens, emails, the web app manifest and page
 * titles read it from here instead of spelling the name out. Renaming the product is a change of
 * NEXT_PUBLIC_PRODUCT_NAME / NEXT_PUBLIC_PRODUCT_SHORT_NAME / NEXT_PUBLIC_PRODUCT_TAGLINE, no code change
 * (NEXT_PUBLIC_ values are built into the browser bundle, so set them before `next build`).
 * Defaults: the SaaS install has been "ZeronixOS" (demo.zeronixos.online), Zeronix's own portal "Zeronix OS".
 *
 * Read it on the server. The browser bundle does not know which install it is (MULTI_TENANT is a server setting), so a
 * client component gets the name as a prop from its page or layout; reading PRODUCT there breaks hydration.
 */
const SAAS = saasLook();

export const PRODUCT = {
  name: process.env.NEXT_PUBLIC_PRODUCT_NAME || (SAAS ? "ZeronixOS" : "Zeronix OS"),
  shortName: process.env.NEXT_PUBLIC_PRODUCT_SHORT_NAME || (SAAS ? "ZeronixOS" : "Zeronix"),
  tagline: process.env.NEXT_PUBLIC_PRODUCT_TAGLINE || "CRM, sales, accounts and projects in one place",
} as const;
