/**
 * The Gaming section (/gaming, owner 2026-11-22, simplified 2026-12-13): which categories count as gaming, and the games
 * list for the game pages (what each game asks of a PC). The gaming PCs themselves are ordinary catalog products in the
 * Gaming PCs category and its sub-categories (Website › Products), added and priced by the owner. GTA VI has no PC
 * version or official requirements yet, so its figures are a prediction and the page says so.
 */

/** Categories shown under Gaming (category bar, /gaming) instead of with the business categories. */
export const GAMING_CATEGORIES: { slug: string; name: string; short: string; glyph: "desktop" | "laptop" | "monitor" | "gpu" | "headset" }[] = [
  { slug: "gaming-pcs", name: "Gaming PCs", short: "Gaming PCs", glyph: "desktop" },
  { slug: "gaming-laptops", name: "Gaming laptops", short: "Laptops", glyph: "laptop" },
  { slug: "gaming-monitors", name: "Gaming monitors", short: "Monitors", glyph: "monitor" },
  { slug: "graphics-cards", name: "Graphics cards", short: "Graphics cards", glyph: "gpu" },
  { slug: "gaming-accessories", name: "Gaming accessories", short: "Accessories", glyph: "headset" },
];
const GAMING_SLUGS = new Set(GAMING_CATEGORIES.map((c) => c.slug));
export const isGamingCategory = (slug: string) => GAMING_SLUGS.has(slug);
/** A nav category that belongs under Gaming: a gaming category or one of its sub-categories (Gaming PCs › 1440p). */
export const isGamingNav = (c: { slug: string; parent?: string }) => isGamingCategory(c.slug) || (!!c.parent && isGamingCategory(c.parent));

/** The five made-up builds of 2026-11-22: once unpublished, their old addresses move to /gaming (proxy.ts). */
export const OLD_BUILD_SLUGS = new Set(["zeronix-volt-gaming-pc", "zeronix-havoc-gaming-pc", "zeronix-riptide-gaming-pc", "zeronix-warpath-gaming-pc", "zeronix-juggernaut-gaming-pc"]);

export interface Game {
  slug: string;
  title: string;
  genre: string;
  /** Shown on the card: "On PC" or the PC release status. */
  pcStatus: string;
  /** No PC version or official requirements yet: numbers are predictions. */
  predicted?: boolean;
  /** Why it is on the list in the UAE (players, scene). */
  note: string;
  /** The card's accent colour (flat, no gradient). */
  accent: string;
  /** 1-5 how hard the game pushes each part. */
  demand: { cpu: number; gpu: number };
  ramGb: number;
  vramGb: number;
  storageGb: number;
  /** A page of its own (GTA VI has a bigger page at this address). */
  path?: string;
}

export const GAMES: Game[] = [
  {
    slug: "gta-6",
    title: "Grand Theft Auto VI",
    genre: "Open world",
    pcStatus: "PC expected 2027",
    predicted: true,
    note: "Out on PS5 and Xbox since 19 November 2026. The PC version is expected in 2027; Rockstar has not confirmed a date or requirements yet.",
    accent: "#e5407a",
    demand: { cpu: 5, gpu: 5 },
    ramGb: 32,
    vramGb: 12,
    storageGb: 150,
    path: "/gaming/gta-6-pc",
  },
  {
    slug: "gta-5",
    title: "GTA V & GTA Online",
    genre: "Open world",
    pcStatus: "On PC",
    note: "Still one of the most played games in the UAE, with busy local roleplay servers.",
    accent: "#3fae5a",
    demand: { cpu: 3, gpu: 3 },
    ramGb: 16,
    vramGb: 8,
    storageGb: 110,
  },
  {
    slug: "call-of-duty-warzone",
    title: "Call of Duty: Warzone",
    genre: "Battle royale",
    pcStatus: "On PC",
    note: "The biggest shooter in the region's lobbies, free to play.",
    accent: "#8a9a5b",
    demand: { cpu: 4, gpu: 4 },
    ramGb: 16,
    vramGb: 8,
    storageGb: 150,
  },
  {
    slug: "ea-sports-fc",
    title: "EA Sports FC",
    genre: "Football",
    pcStatus: "On PC",
    note: "The UAE's favourite sports game, from couch matches to Ultimate Team.",
    accent: "#1f8bd6",
    demand: { cpu: 2, gpu: 2 },
    ramGb: 16,
    vramGb: 6,
    storageGb: 100,
  },
  {
    slug: "counter-strike-2",
    title: "Counter-Strike 2",
    genre: "Tactical shooter",
    pcStatus: "On PC",
    note: "Steam's most played game, and the main event at every UAE esports night.",
    accent: "#e8a23a",
    demand: { cpu: 4, gpu: 2 },
    ramGb: 16,
    vramGb: 4,
    storageGb: 85,
  },
  {
    slug: "valorant",
    title: "Valorant",
    genre: "Tactical shooter",
    pcStatus: "On PC",
    note: "Huge in the Gulf, with Riot servers in Bahrain for low ping.",
    accent: "#ff4655",
    demand: { cpu: 3, gpu: 1 },
    ramGb: 16,
    vramGb: 4,
    storageGb: 50,
  },
  {
    slug: "fortnite",
    title: "Fortnite",
    genre: "Battle royale",
    pcStatus: "On PC",
    note: "The game most young players in the UAE start on.",
    accent: "#9d4dbb",
    demand: { cpu: 3, gpu: 3 },
    ramGb: 16,
    vramGb: 6,
    storageGb: 100,
  },
  {
    slug: "battlefield-6",
    title: "Battlefield 6",
    genre: "Shooter",
    pcStatus: "On PC",
    note: "Big 64-player maps that reward a strong graphics card.",
    accent: "#e66b2e",
    demand: { cpu: 4, gpu: 4 },
    ramGb: 16,
    vramGb: 8,
    storageGb: 90,
  },
  {
    slug: "pubg-battlegrounds",
    title: "PUBG: Battlegrounds",
    genre: "Battle royale",
    pcStatus: "On PC",
    note: "Free to play on PC, with a big Arabic-speaking player base.",
    accent: "#d9a520",
    demand: { cpu: 3, gpu: 3 },
    ramGb: 16,
    vramGb: 6,
    storageGb: 50,
  },
  {
    slug: "apex-legends",
    title: "Apex Legends",
    genre: "Battle royale",
    pcStatus: "On PC",
    note: "Fast hero shooter where a 165 Hz screen pays off.",
    accent: "#cd3333",
    demand: { cpu: 3, gpu: 3 },
    ramGb: 16,
    vramGb: 6,
    storageGb: 75,
  },
  {
    slug: "marvel-rivals",
    title: "Marvel Rivals",
    genre: "Hero shooter",
    pcStatus: "On PC",
    note: "One of Steam's top games, and heavy on the graphics card.",
    accent: "#c8102e",
    demand: { cpu: 3, gpu: 5 },
    ramGb: 16,
    vramGb: 8,
    storageGb: 70,
  },
  {
    slug: "dota-2",
    title: "Dota 2",
    genre: "MOBA",
    pcStatus: "On PC",
    note: "The Middle East's biggest MOBA, with servers in Dubai.",
    accent: "#b8312f",
    demand: { cpu: 3, gpu: 2 },
    ramGb: 16,
    vramGb: 4,
    storageGb: 60,
  },
  {
    slug: "cyberpunk-2077",
    title: "Cyberpunk 2077",
    genre: "Open world RPG",
    pcStatus: "On PC",
    note: "The game people use to test a new PC. Ray tracing needs the top builds.",
    accent: "#f2c230",
    demand: { cpu: 4, gpu: 5 },
    ramGb: 16,
    vramGb: 12,
    storageGb: 70,
  },
  {
    slug: "rocket-league",
    title: "Rocket League",
    genre: "Sports",
    pcStatus: "On PC",
    note: "Easy to run, hard to master, and a regular at UAE tournaments.",
    accent: "#2f7de1",
    demand: { cpu: 2, gpu: 2 },
    ramGb: 8,
    vramGb: 4,
    storageGb: 25,
  },
];

export const gameBySlug = (slug: string) => GAMES.find((g) => g.slug === slug) ?? null;
export const gamePath = (g: Game) => g.path ?? `/gaming/games/${g.slug}`;
export const GTA6 = gameBySlug("gta-6")!;

export const DEMAND_WORDS = ["", "Light", "Moderate", "Medium", "High", "Very high"] as const;

