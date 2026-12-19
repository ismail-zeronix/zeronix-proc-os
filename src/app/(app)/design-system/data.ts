/** Static content of the /design-system page and its previews: the brand scales and made-up sample rows (no database). */

export const SCALE_STEPS = ["50", "100", "200", "300", "400", "500", "600", "700", "800", "900", "950"] as const;

/** The colour families (globals.css @theme: bg-cobalt-600, text-jade-600 ...). `key` = the Tailwind name; ★ = the brand's own value. */
export const SCALES: { name: string; key: string; note: string; star?: number; hex: string[] }[] = [
  { name: "Cobalt", key: "cobalt", star: 6, note: "The logo's blue: the home band, the main button, links, marked rows", hex: ["#F1F5FF", "#E3EBFF", "#CBD8FF", "#A6BCFF", "#7597FF", "#4D7BFF", "#245BFF", "#1746D9", "#1739A8", "#162F7D", "#0B1531"] },
  { name: "Ink", key: "ink", star: 10, note: "The logo's dark, and every grey made from it: headings, text, lines, table heads", hex: ["#F6F8FD", "#EEF2FB", "#DFE5F2", "#C8D1E5", "#93A0BE", "#63708F", "#47536F", "#2F3B59", "#1B2747", "#111C3B", "#0B1531"] },
  { name: "Emerald", key: "jade", star: 5, note: "Progress and money in: the active marker, positive change, paid", hex: ["#EEFBF5", "#D5F5E7", "#ADEBD1", "#7DDDB5", "#49CA96", "#23B27D", "#189567", "#137653", "#105E43", "#0D4834", "#06291E"] },
  { name: "Deep teal", key: "lagoon", star: 5, note: "Accounts and supporting accents", hex: ["#EDF9F8", "#D3EFEC", "#A8DEDA", "#77C8C2", "#45A8A0", "#23877D", "#1C7069", "#185B56", "#144943", "#103B36", "#082521"] },
  { name: "Ocean teal", key: "ocean", star: 7, note: "Projects, the third chart series", hex: ["#F0F8FC", "#DEF0F7", "#C0E3F0", "#9BD1E4", "#72B8D0", "#509EB8", "#338199", "#266D83", "#0F4E60", "#033846", "#00222D"] },
  { name: "Coral", key: "coral", star: 5, note: "Warm accent: Inventory, charts; never for errors", hex: ["#FFF4F3", "#FEE6E4", "#FFCFCB", "#FEB0AA", "#FD827C", "#F16D68", "#C24544", "#9F2F2F", "#7D2021", "#5D1113", "#3D0508"] },
  { name: "Saffron", key: "saffron", star: 3, note: "Warnings and Files; text always 700 or darker", hex: ["#FFF5E7", "#FFEACA", "#FDD698", "#F4B544", "#E09E0B", "#BD871B", "#9A6C11", "#7A5404", "#5D4005", "#442C00", "#2B1B00"] },
  { name: "Iris", key: "iris", star: 5, note: "AI and automation, Tasks", hex: ["#F6F6FF", "#EBEAFF", "#DAD8FE", "#C3BFFE", "#A89EFD", "#8B7CE8", "#7363CA", "#5A4BA6", "#453783", "#312562", "#1D1442"] },
  { name: "Aqua", key: "aqua", star: 4, note: "Analytics and Chat", hex: ["#EBFAFC", "#D5F4F7", "#ACE9EF", "#78D9E3", "#16B8C5", "#1DA5B0", "#11858F", "#036971", "#055056", "#03393E", "#002327"] },
];

/** The surface levels, lowest first: each sits a step lighter in dark mode, a step whiter in light mode. */
export const ELEVATION: { label: string; token: string; note: string; shadow?: string }[] = [
  { label: "Workspace", token: "--background", note: "the page" },
  { label: "Sunken", token: "--surface-sunken", note: "table headers, wells, the clock" },
  { label: "Card", token: "--card", note: "lists, panels, the header", shadow: "var(--shadow-card)" },
  { label: "Overlay", token: "--popover", note: "menus, dialogs, popovers", shadow: "var(--shadow-pop)" },
];

/** Semantic tokens shown with their live value and contrast (the pair is [text token, background token]). */
export const SURFACES: { label: string; bg: string; fg: string; note: string }[] = [
  { label: "Workspace", bg: "--background", fg: "--foreground", note: "page background, body text" },
  { label: "Card", bg: "--card", fg: "--heading", note: "cards, tables, dialogs; headings" },
  { label: "Muted", bg: "--muted", fg: "--muted-foreground", note: "quiet fills, secondary text" },
  { label: "Selected row", bg: "--selected", fg: "--foreground", note: "checked or open rows" },
  { label: "Main action", bg: "--primary-solid", fg: "--primary-solid-foreground", note: "the one main button" },
  { label: "Main action hover", bg: "--primary-hover", fg: "--primary-solid-foreground", note: "pointer over it" },
  { label: "Brand accent", bg: "--card", fg: "--primary", note: "links, selected text, rings" },
  { label: "Sidebar", bg: "--sidebar", fg: "--sidebar-foreground", note: "app menu" },
  { label: "Sidebar active", bg: "--sidebar-accent", fg: "--sidebar-accent-foreground", note: "current page" },
  { label: "Table head", bg: "--table-head", fg: "--table-head-fg", note: "the top row of every list" },
  { label: "Marked in a list", bg: "--option-marked", fg: "--heading", note: "the row the arrow keys are on" },
  { label: "Soft button", bg: "--button-soft", fg: "--button-soft-fg", note: "a white button under the pointer" },
  { label: "Home band", bg: "--hero-to", fg: "--hero-fg", note: "the greeting on the home page" },
];

export const STATUSES: { key: string; label: string; use: string }[] = [
  { key: "success", label: "Success", use: "Paid, delivered, done, won" },
  { key: "warning", label: "Warning", use: "Needs a look soon: due in a few days, low stock" },
  { key: "danger", label: "Error", use: "Overdue, failed, blocked, lost" },
  { key: "info", label: "Information", use: "Sent, scheduled, neutral notices" },
  { key: "pending", label: "Pending", use: "Waiting on someone: draft, awaiting approval" },
  { key: "ai", label: "AI and automation", use: "Suggestions and automatic actions" },
  { key: "analytics", label: "Analytics", use: "Reports and insight call-outs" },
];

/** Made-up deals for the CRM preview. */
export const DEALS = [
  { title: "Computer lab expansion", company: "Palm Grove Private School", stage: "Negotiation", tone: "pending", value: 56300, owners: ["Sara Khan", "Aisha Rahman"], next: "Today", temp: "Hot" },
  { title: "IP phones for the new floor", company: "Falcon Engineering Consultants", stage: "Quote sent", tone: "info", value: 11590, owners: ["Omar Haddad"], next: "Tomorrow", temp: "Warm" },
  { title: "Store back-office PCs", company: "Oasis Retail Group", stage: "Quote sent", tone: "info", value: 28250, owners: ["Aisha Rahman"], next: "2 Dec", temp: "Warm" },
  { title: "Warehouse Wi-Fi coverage", company: "Summit Freight FZE", stage: "Negotiation", tone: "pending", value: 8100, owners: ["Sara Khan"], next: "Overdue 2 days", temp: "Hot", overdue: true },
  { title: "Office move IT setup", company: "Coral Bay Real Estate", stage: "Qualified", tone: "neutral", value: 18000, owners: ["Omar Haddad", "Sara Khan"], next: "4 Dec", temp: "Warm" },
  { title: "Editing workstation upgrades", company: "Northstar Media Studio", stage: "Contacted", tone: "neutral", value: 26000, owners: ["Aisha Rahman"], next: "5 Dec", temp: "Cold" },
  { title: "POS printers for three branches", company: "Green Leaf Restaurants", stage: "New", tone: "neutral", value: 9500, owners: ["Sara Khan"], next: "Today", temp: "Cold" },
  { title: "Head office CCTV, 32 cameras", company: "Falcon Engineering Consultants", stage: "Qualified", tone: "neutral", value: 68000, owners: ["Sara Khan"], next: "3 Dec", temp: "Hot" },
  { title: "Laptop refresh for the warehouse office", company: "Al Noor Logistics LLC", stage: "Won", tone: "success", value: 36720, owners: ["Aisha Rahman"], next: "None", temp: "" },
  { title: "Pharmacy network cabinet", company: "Prime Care Pharmacy", stage: "Lost", tone: "danger", value: 7200, owners: ["Omar Haddad"], next: "None", temp: "" },
] as const;

/** Made-up invoices for the Accounts preview. */
export const INVOICES = [
  { number: "INV-00006", date: "25 Nov 2026", customer: "Crescent Law Associates", due: "25 Dec 2026", total: 22554, owed: 22554, status: "Due in 26 days", tone: "info" },
  { number: "INV-00005", date: "12 Nov 2026", customer: "Bluewave Marine Services", due: "12 Nov 2026", total: 5386.5, owed: 5386.5, status: "Overdue 17 days", tone: "danger" },
  { number: "INV-00004", date: "4 Nov 2026", customer: "Desert Rose Hospitality", due: "4 Dec 2026", total: 18601.5, owed: 0, status: "Paid", tone: "success" },
  { number: "INV-00003", date: "20 Oct 2026", customer: "Marina Dental Clinic", due: "19 Nov 2026", total: 9040.5, owed: 9040.5, status: "Overdue 10 days", tone: "danger" },
  { number: "INV-00002", date: "12 Oct 2026", customer: "Gulf Horizon Contracting", due: "11 Nov 2026", total: 9607.5, owed: 5764.5, status: "Part paid, overdue", tone: "warning" },
  { number: "INV-00001", date: "5 Oct 2026", customer: "Al Noor Logistics LLC", due: "5 Oct 2026", total: 36720, owed: 0, status: "Paid", tone: "success" },
] as const;

export const REVENUE = [
  { label: "Jun", sales: 82000, collected: 61000 },
  { label: "Jul", sales: 94000, collected: 80500 },
  { label: "Aug", sales: 88500, collected: 90100 },
  { label: "Sep", sales: 101200, collected: 84300 },
  { label: "Oct", sales: 118400, collected: 97800 },
  { label: "Nov", sales: 132900, collected: 104600 },
];

export const PIPELINE = [
  { label: "New", value: 9500, note: "1 deal" },
  { label: "Contacted", value: 26000, note: "1 deal" },
  { label: "Qualified", value: 86000, note: "2 deals" },
  { label: "Quote sent", value: 39840, note: "2 deals" },
  { label: "Negotiation", value: 64400, note: "2 deals" },
];

export const aed = (n: number) => `AED ${n.toLocaleString("en-US", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
