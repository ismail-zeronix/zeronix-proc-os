import splash from "./pwa-splash.json";

/**
 * The installed app's colours and icon set (scripts/make-app-icons.mjs): Royal Indigo with the brand ring.
 */

/** Background of the app icon, launch screen and browser bar of the installed app. */
export const PWA_BACKGROUND = "#19164D";
export const PWA_ACCENT = "#49CA96";
/** Folder of icon-192.png, icon-512.png, icon-maskable-512.png and apple-icon.png. */
export const PWA_ICONS = "/icons";
/** The mark on its own tile (login card, offline cache). */
export const PWA_MARK = "/icons/mark.svg";

/**
 * iOS launch images, one per iPhone screen (portrait). The files are made by scripts/make-app-icons.mjs from the same
 * list (src/lib/pwa-splash.json); iOS picks the one whose media query matches, otherwise it shows a blank screen.
 */
export const APPLE_STARTUP_IMAGES = (splash as { w: number; h: number; r: number }[]).map(({ w, h, r }) => ({
  url: `/splash/apple-splash-${w * r}x${h * r}.png`,
  media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
}));
