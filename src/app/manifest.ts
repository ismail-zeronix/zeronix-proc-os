import type { MetadataRoute } from "next";
import { saasLook } from "@/lib/edition";
import { PRODUCT } from "@/lib/product";
import { PWA_BACKGROUND, PWA_ICONS } from "@/lib/pwa";

/** What a phone or desktop browser needs to install the portal as an app (served at /manifest.webmanifest). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: PRODUCT.name,
    short_name: PRODUCT.shortName,
    description: saasLook() ? PRODUCT.tagline : "Zeronix business operating system: CRM, sales, procurement, accounts and more.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: PWA_BACKGROUND,
    theme_color: PWA_BACKGROUND,
    icons: [
      { src: `${PWA_ICONS}/icon-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `${PWA_ICONS}/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `${PWA_ICONS}/icon-maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
