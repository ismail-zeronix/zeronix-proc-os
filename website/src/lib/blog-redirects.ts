/**
 * Old blog category addresses (2026-11-30 to 2026-12-06 the categories were product areas) and where each lives now:
 * the proxy answers them with a 308. Kept in step with OLD_BLOG_CATEGORIES in the portal's src/lib/website/blog-terms.ts
 * (the site cannot import portal code; tests/website-known-pages.test.ts compares the two).
 */
export const OLD_BLOG_CATEGORIES: Record<string, string> = {
  "business-laptops": "/blog/topic/business-laptops",
  laptops: "/blog/topic/business-laptops",
  desktops: "/blog/topic/desktops",
  workstations: "/blog/topic/workstations",
  servers: "/blog/topic/servers",
  monitors: "/blog/topic/monitors",
  networking: "/blog/topic/networking",
  "video-conferencing": "/blog/topic/video-conferencing",
  export: "/blog/category/wholesale-export",
  "buying-guides": "/guides",
};

/** The blog's landing pages: /blog/category/x, /blog/topic/x, /blog/brand/x. */
export const BLOG_TERM_KINDS = ["category", "topic", "brand"] as const;
export type BlogTermKind = (typeof BLOG_TERM_KINDS)[number];
