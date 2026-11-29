import { saasLook } from "./edition";
import splash from "./pwa-splash.json";

/**
 * The installed app's colours and icon set, per install (scripts/make-app-icons.mjs draws both sets):
 * Zeronix: navy with the mint Z (public/icons, public/splash);
 * SaaS (lib/edition.ts saasLook()): Royal Indigo with the brand ring (public/icons/saas, public/splash/saas).
 */
const SAAS = saasLook();

/** Background of the app icon, launch screen and browser bar of the installed app. */
export const PWA_BACKGROUND = SAAS ? "#19164D" : "#0B1220";
export const PWA_ACCENT = SAAS ? "#49CA96" : "#35C7A5";
/** Folder of icon-192.png, icon-512.png, icon-maskable-512.png and apple-icon.png. */
export const PWA_ICONS = SAAS ? "/icons/saas" : "/icons";
/** The mark on its own tile (login card, offline cache). */
export const PWA_MARK = SAAS ? "/icons/saas/mark.svg" : "/icons/zeronix-mark.svg";

/**
 * iOS launch images, one per iPhone screen (portrait). The files are made by scripts/make-app-icons.mjs from the same
 * list (src/lib/pwa-splash.json); iOS picks the one whose media query matches, otherwise it shows a blank screen.
 */
export const APPLE_STARTUP_IMAGES = (splash as { w: number; h: number; r: number }[]).map(({ w, h, r }) => ({
  url: `/splash${SAAS ? "/saas" : ""}/apple-splash-${w * r}x${h * r}.png`,
  media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
}));
