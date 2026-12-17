import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { preload } from "react-dom";
import { Providers } from "@/components/providers";
import { AppSplash } from "@/components/pwa/app-splash";
import { PRODUCT } from "@/lib/product";
import { APPLE_STARTUP_IMAGES, PWA_ICONS } from "@/lib/pwa";
import "./globals.css";

// Bundled, not next/font/google: the production Docker build broke when Google served it font URLs with query strings.
// Geist and Geist Mono are variable fonts (latin), SIL Open Font License, see fonts/OFL-LICENSE.txt.
const geistSans = localFont({ src: "./fonts/Geist-latin-wght.woff2", variable: "--font-sans", weight: "100 900" });
const geistMono = localFont({ src: "./fonts/GeistMono-latin-wght.woff2", variable: "--font-geist-mono", weight: "100 900" });
/** Seven-segment digits for the header clock (DSEG7 Classic, SIL Open Font License, see fonts/DSEG-LICENSE.txt). */
const digital = localFont({ src: "./fonts/DSEG7Classic-Bold.woff2", variable: "--font-dseg", display: "block" });

export const metadata: Metadata = {
  title: { default: PRODUCT.name, template: `%s · ${PRODUCT.name}` },
  description: PRODUCT.tagline,
  applicationName: PRODUCT.name,
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: `${PWA_ICONS}/icon.svg`, type: "image/svg+xml" },
    ],
    apple: `${PWA_ICONS}/apple-icon.png`,
  },
  // installed on an iPhone: full screen under a see-through status bar (the header pads itself below it)
  appleWebApp: {
    capable: true,
    title: PRODUCT.shortName,
    statusBarStyle: "black-translucent",
    startupImage: APPLE_STARTUP_IMAGES,
  },
  // older iOS versions only read the apple- prefixed name
  other: { "apple-mobile-web-app-capable": "yes" },
  formatDetection: { telephone: false },
};

/** The browser bar and Android status bar take the colour of the header (white, or the dark header in dark mode). */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Android: the page shrinks above the keyboard, so the focused field and the bottom bar stay visible
  interactiveWidget: "resizes-content",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#11151f" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  // the typefaces (plain @font-face in globals.css, shared with the documents): fetched with the page, not late
  preload("/fonts/Inter-latin-wght.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  preload("/fonts/PlusJakartaSans-latin-wght.woff2", { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return (
    <html
      lang="en"
      suppressHydrationWarning
      data-theme="saas"
      className={`${geistSans.variable} ${geistMono.variable} ${digital.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-background text-foreground">
        <AppSplash name={PRODUCT.name} sub={PRODUCT.tagline} />
        <Providers appName={PRODUCT.shortName}>{children}</Providers>
      </body>
    </html>
  );
}
