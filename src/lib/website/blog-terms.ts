/**
 * The blog's three filters (owner 2026-12-06): a category is the kind of post (a comparison, setup advice), a topic is the
 * product area, a brand is a maker. Each has its own landing page: /blog/category/x, /blog/topic/x, /blog/brand/x. Only
 * one filter at a time, so filter combinations never make URLs for search engines to crawl.
 *
 * A landing page goes into search (sitemap, index) only with MIN_POSTS_TO_INDEX posts and a written intro; with fewer it
 * is noindex,follow, and with none it is a 404. Pure data, no database: the post editor and the site API both read it.
 */

export type BlogTermKind = "category" | "topic" | "brand";

export interface BlogTerm {
  slug: string;
  name: string;
  /** Shown under the page title, and the meta description when `description` is empty. One sentence. */
  lead: string;
  /** 60–120 words of copy that only this page has. No intro = never indexed (thin page). */
  intro?: string;
  /** The search title; the name + " articles" when empty. */
  title?: string;
  description?: string;
  /** Where the card for this term sends people instead of a blog page (buying guides live at /guides). */
  href?: string;
  /** The shop page for this topic or brand, linked from its landing page. */
  shop?: string;
  /** Hidden from the filters until it has posts (product reviews: only hands-on reviews, never written from spec sheets). */
  hideEmpty?: boolean;
}

export const MIN_POSTS_TO_INDEX = 3;

export const BLOG_CATEGORIES: BlogTerm[] = [
  {
    slug: "buying-guides",
    name: "Buying guides",
    lead: "Which models fit a role or an industry, and what to ask before you order.",
    href: "/guides",
  },
  {
    slug: "product-comparisons",
    name: "Product comparisons",
    lead: "Two or three options side by side, and which one suits which office.",
    title: "IT product comparisons for UAE businesses",
    description: "Side-by-side comparisons of business laptops, desktops and network gear sold in the UAE, with the trade-offs that matter when you buy for a team.",
    intro:
      "Most buying decisions in an office come down to two or three options that look alike on a spec sheet. These posts put them next to each other: ThinkPad against EliteBook, desktops against laptops, Ubiquiti against MikroTik. Each one says who the option suits, where it falls short, and what the difference costs in the UAE. We sell all the brands we compare, so the aim is to help you pick, not to push one maker.",
  },
  {
    slug: "product-reviews",
    name: "Product reviews",
    lead: "Models we have set up and used ourselves.",
    hideEmpty: true,
  },
  {
    slug: "it-setup-advice",
    name: "IT setup advice",
    lead: "Planning servers, screens, meeting rooms and the rest of an office.",
    title: "Office IT setup advice for UAE companies",
    description: "Practical notes on servers, monitors, meeting rooms, docking stations and office setup for companies in Dubai and across the UAE.",
    intro:
      "Setting up an office means more than buying laptops. These posts cover the parts people tend to plan last: the server in the back room, the screens on each desk, the meeting room camera and booking panel, and the cables and docks that tie it together. They are written from the questions our customers in Dubai, Abu Dhabi and Sharjah ask before an order, with sizes, counts and prices where we can give them.",
  },
  {
    slug: "wholesale-export",
    name: "Wholesale and export",
    lead: "Buying in volume in Dubai, for resellers, ISPs and buyers abroad.",
    title: "IT wholesale and export from Dubai",
    description: "How resellers, ISPs and overseas buyers source laptops and network equipment in bulk from Dubai: stock, paperwork, shipping and payment.",
    intro:
      "Dubai is where many buyers from Africa, Iraq and the wider region source laptops and network gear. These posts are for them and for UAE resellers buying in volume: how bulk orders work, what to check on stock and warranty regions, how cargo agents and Jebel Ali shipping fit in, and how MikroTik and Ubiquiti wholesale differs from buying one router.",
    shop: "/wholesale",
  },
];

export const BLOG_TOPICS: BlogTerm[] = [
  {
    slug: "business-laptops",
    name: "Business laptops",
    lead: "Choosing, buying and keeping laptops for a team.",
    title: "Business laptop advice for UAE companies",
    description: "How to choose and buy business laptops in the UAE: ThinkPad, EliteBook and MacBook for each role, warranty, Arabic keyboards and bulk orders.",
    intro:
      "Laptops are most of what an office buys, and most of what goes wrong later: the wrong keyboard layout, a US model with no local warranty, a thin machine that can't run the software. These posts cover picking a model for each role, from accountants to engineers, buying ThinkPads, EliteBooks and MacBooks in the UAE, and the warranty and keyboard questions to settle before the order.",
    shop: "/products/laptops",
  },
  {
    slug: "desktops",
    name: "Desktops",
    lead: "Office PCs, mini PCs and all-in-ones.",
    title: "Office desktop PC advice for UAE businesses",
    description: "When a desktop beats a laptop, and how ThinkCentre, EliteDesk and OptiPlex office PCs compare for UAE offices and clinics.",
    intro:
      "A desktop still makes sense for reception desks, clinics, call centres and anyone who never takes work home. It costs less than a laptop with the same power and lasts longer. These posts compare the main office lines sold in the UAE, Lenovo ThinkCentre, HP EliteDesk and Dell OptiPlex, and cover tower, small and mini sizes and when a laptop is the better buy.",
    shop: "/products/desktops",
  },
  {
    slug: "workstations",
    name: "Workstations",
    lead: "Machines for CAD, BIM, rendering and engineering software.",
    title: "Workstation advice for architects and engineers in the UAE",
    description: "Choosing workstation laptops and desktops for Revit, AutoCAD and rendering in the UAE: certified graphics, memory and what each role needs.",
    intro:
      "Revit, AutoCAD, SolidWorks and rendering tools need more than a fast processor. They need certified graphics, enough memory for large models, and cooling that holds up through a long render. These posts help architects, engineers and design studios in the UAE size a workstation, laptop or desktop, so they don't pay for power they will never use or run short halfway through a project.",
    shop: "/products/workstations",
  },
  { slug: "servers", name: "Servers", lead: "File, backup and application servers for small and mid-size offices.", shop: "/products/servers" },
  { slug: "monitors", name: "Monitors", lead: "Screen size, resolution and docking for office desks.", shop: "/products/monitors" },
  {
    slug: "networking",
    name: "Networking",
    lead: "Routers, switches and Wi-Fi for offices and ISPs.",
    title: "Office and ISP networking advice in the UAE",
    description: "Ubiquiti and MikroTik for UAE offices and ISPs: which to choose, wholesale buying in Dubai, and network planning for a new office.",
    intro:
      "A slow or dropping network gets blamed on everything else first. These posts cover the equipment that office networks and small ISPs in the region are built on, mainly Ubiquiti and MikroTik: which one fits which job, what a typical office setup needs, and how installers and ISPs buy in volume in Dubai. Where it helps, they list the actual models and counts for an office of a given size.",
  },
  {
    slug: "video-conferencing",
    name: "Video conferencing",
    lead: "Meeting room cameras, audio, screen sharing and booking panels.",
    title: "Video conferencing and meeting room advice in the UAE",
    description: "Planning meeting rooms in the UAE: video conferencing systems, wireless presentation, room control and booking panels, by room size.",
    intro:
      "A meeting room works when people walk in, share a screen and start the call without help. These posts cover the parts that make that happen: the camera and microphones for each room size, wireless presentation so guests can share from their own laptop, control panels and booking screens outside the door. They are written for offices in Dubai, Abu Dhabi, Sharjah and the northern emirates.",
    shop: "/services/av-meeting-rooms",
  },
  { slug: "accessories", name: "Accessories", lead: "Docks, keyboards, mice, headsets and bags.", shop: "/products/accessories" },
  { slug: "office-it-setup", name: "Office IT setup", lead: "Everything a new office needs on day one." },
];

/** Brands with posts but no catalog page of their own (the catalog brands come from site_brands). */
export const BLOG_BRANDS: BlogTerm[] = [
  {
    slug: "lenovo",
    name: "Lenovo",
    lead: "ThinkPad laptops, ThinkCentre desktops and ThinkStation workstations.",
    title: "Lenovo ThinkPad and ThinkCentre advice for UAE businesses",
    description: "Lenovo for business in the UAE: which ThinkPad, ThinkCentre or ThinkStation fits each role, how they compare with HP and Dell, and warranty.",
    intro:
      "Lenovo's business range is what many UAE offices standardise on: ThinkPad laptops, ThinkCentre desktops and ThinkStation workstations. These posts say which ThinkPad series fits which role, how they compare with HP EliteBook and Dell Latitude, and what to check on warranty and keyboard layout when buying in the UAE. They also cover the ThinkCentre mini and tower desktops that suit reception desks and clinics, and when a ThinkStation is worth the extra cost.",
    shop: "/brands/lenovo",
  },
  {
    slug: "hp",
    name: "HP",
    lead: "EliteBook and ProBook laptops, EliteDesk and ProDesk desktops.",
    title: "HP EliteBook and EliteDesk advice for UAE businesses",
    description: "HP for business in the UAE: EliteBook and ProBook laptops, EliteDesk desktops, how they compare with Lenovo and Dell, and warranty.",
    intro:
      "HP is the other half of most UAE office fleets. These posts cover the EliteBook and ProBook laptop lines, EliteDesk and ProDesk desktops, how they line up against Lenovo ThinkPad and Dell, and the details that trip buyers up, such as Middle East versus US models, Arabic keyboards and HP Care Pack warranty. They also compare EliteDesk mini and tower desktops with Lenovo ThinkCentre and Dell OptiPlex.",
    shop: "/brands/hp",
  },
  {
    slug: "dell",
    name: "Dell",
    lead: "Latitude laptops, OptiPlex desktops and Precision workstations.",
    title: "Dell Latitude, OptiPlex and Precision advice in the UAE",
    description: "Dell for business in the UAE: Latitude laptops, OptiPlex desktops and Precision workstations, and how they compare with Lenovo and HP.",
    intro:
      "Dell's business lines are Latitude for laptops, OptiPlex for office desktops and Precision for workstations. These posts cover where Dell fits next to Lenovo and HP for UAE offices, engineers and architects, and which Precision models suit CAD and rendering work. They also compare the OptiPlex range with Lenovo ThinkCentre and HP EliteDesk for offices that buy desktops in volume, and say which size suits which desk.",
    shop: "/brands/dell",
  },
  { slug: "apple", name: "Apple", lead: "MacBook and Mac for business use.", shop: "/brands/apple" },
  {
    slug: "mikrotik",
    name: "MikroTik",
    lead: "Routers and switches for offices, installers and ISPs.",
    title: "MikroTik routers and wholesale in the UAE",
    description: "MikroTik for UAE offices and ISPs: how it compares with Ubiquiti, where it fits, and buying MikroTik wholesale in Dubai for export.",
    intro:
      "MikroTik makes low-cost routers and switches that installers and small ISPs across the Middle East and Africa build networks on. These posts cover where MikroTik fits next to Ubiquiti in an office, what its RouterOS asks of whoever manages it, and how resellers and ISPs buy it wholesale in Dubai. They are written for people who will configure the equipment themselves, so they name models and licence levels rather than describe features.",
  },
  {
    slug: "ubiquiti",
    name: "Ubiquiti",
    lead: "UniFi Wi-Fi, switches and gateways.",
    title: "Ubiquiti UniFi for UAE offices and ISPs",
    description: "Ubiquiti UniFi in the UAE: office Wi-Fi and switching, how it compares with MikroTik, and buying Ubiquiti in volume from Dubai.",
    intro:
      "Ubiquiti's UniFi line runs Wi-Fi, switches and gateways from one controller, which is why many small offices pick it. These posts compare it with MikroTik for UAE offices, cover what a typical UniFi office setup includes, and explain how installers and ISPs source Ubiquiti in volume from Dubai. They are aimed at the person who will install it, so they name models and say how many access points a space usually needs.",
  },
];

const lists: Record<BlogTermKind, BlogTerm[]> = { category: BLOG_CATEGORIES, topic: BLOG_TOPICS, brand: BLOG_BRANDS };

/** A term by kind and slug; brands not listed above get a bare entry when the catalog knows them (`catalogBrands`). */
export function blogTerm(kind: BlogTermKind, slug: string, catalogBrands: { slug: string; name: string }[] = []): BlogTerm | null {
  const hit = lists[kind].find((t) => t.slug === slug);
  if (hit) return hit;
  if (kind !== "brand") return null;
  const b = catalogBrands.find((x) => x.slug === slug);
  return b ? { slug: b.slug, name: b.name, lead: `Posts about ${b.name}.`, shop: `/brands/${b.slug}` } : null;
}

export const blogTermPath = (kind: BlogTermKind, t: BlogTerm) => t.href ?? `/blog/${kind}/${t.slug}`;

/** In search only with enough posts and its own copy; everything else is noindex,follow. */
export const termIndexable = (t: BlogTerm, posts: number) => Boolean(t.intro) && !t.href && posts >= MIN_POSTS_TO_INDEX;

/**
 * Old /blog/category/<slug> addresses (2026-11-30 to 12-06 the categories were product areas, free text) and where they
 * live now. Used for 308s so links already out there keep working.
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

/** Checks a post's filters against the lists: one category, one to three topics, known brands. Returns problems. */
export function taxonomyProblems(p: { blogCategory: string; topics: string[]; brands: string[] }, catalogBrands: string[] = []): string[] {
  const out: string[] = [];
  if (!p.blogCategory) out.push("no blog category");
  else if (!BLOG_CATEGORIES.some((c) => c.slug === p.blogCategory)) out.push(`category "${p.blogCategory}" is not in the list`);
  if (!p.topics.length) out.push("no topic");
  if (p.topics.length > 3) out.push("more than 3 topics");
  for (const t of p.topics) if (!BLOG_TOPICS.some((x) => x.slug === t)) out.push(`topic "${t}" is not in the list`);
  for (const b of p.brands) if (!BLOG_BRANDS.some((x) => x.slug === b) && !catalogBrands.includes(b)) out.push(`brand "${b}" is not known`);
  return out;
}
