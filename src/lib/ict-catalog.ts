/**
 * The ICT category tree and brand list (Items › Categories / Brands: "Add the ICT list"). Plain data, no database: the
 * action adds only the names a company does not have yet, so pressing it twice changes nothing.
 *
 * Flags: "S" = goods with stock and serial numbers, "T" = goods with stock only, "-" = goods without stock (licences),
 * "service" = a service (no stock, unit job). A sub-category without its own flag takes its parent's.
 */
import type { StarterCategory } from "@/lib/items";

type Flag = "S" | "T" | "-" | "service";
type Sub = string | [name: string, flag: Flag];
interface Parent {
  name: string;
  flag: Flag;
  subs: Sub[];
}

export const ICT_CATEGORIES: readonly Parent[] = [
  { name: "Laptops", flag: "S", subs: ["Consumer laptops", "Business laptops", "Gaming laptops", "Mobile workstations", "2-in-1 and convertibles", "Chromebooks"] },
  { name: "Desktops", flag: "S", subs: ["Business desktops", "Consumer desktops", "Gaming desktops", "All-in-one PCs", "Mini PCs", "Tower workstations", "Thin clients"] },
  { name: "Servers", flag: "S", subs: ["Rack servers", "Tower servers", "Blade servers", ["Server options and parts", "T"]] },
  {
    name: "Storage",
    flag: "T",
    subs: [["NAS", "S"], ["SAN and storage arrays", "S"], "Internal SSDs", "Internal hard drives", "External drives", "USB flash drives", "Memory cards", "Tape and backup"],
  },
  { name: "Components", flag: "T", subs: ["Processors", "Memory (RAM)", "Graphics cards", "Motherboards", "Power supplies", "PC cases", "Cooling"] },
  { name: "Monitors and displays", flag: "S", subs: ["Office monitors", "Gaming monitors", "Professional monitors", "Interactive displays", "Digital signage", "Projectors"] },
  {
    name: "Networking",
    flag: "S",
    subs: [
      "Switches",
      "Routers",
      "Wireless access points",
      "Firewalls and security appliances",
      "Outdoor and point-to-point wireless",
      ["Network adapters", "T"],
      ["SFP modules and transceivers", "T"],
      ["Cables and patch panels", "T"],
      ["Racks and cabinets", "T"],
    ],
  },
  {
    name: "Printers and scanners",
    flag: "S",
    subs: ["Laser printers", "Inkjet printers", "Multifunction printers", "Large format printers", "Label and receipt printers", "Scanners", ["Toner and ink", "T"], ["Drums and maintenance kits", "T"]],
  },
  { name: "Tablets and phones", flag: "S", subs: ["Tablets", "Smartphones", ["Mobile accessories", "T"]] },
  { name: "Accessories", flag: "T", subs: ["Keyboards and mice", "Headsets and speakers", "Webcams", "Docking stations", "Bags and cases", "Chargers and power adapters", "Cables and adapters", "Gaming peripherals"] },
  { name: "Power and UPS", flag: "T", subs: [["UPS", "S"], "Surge protectors and PDUs", "UPS batteries"] },
  { name: "Video conferencing", flag: "S", subs: ["Conference cameras", "Video bars", "Speakerphones", "Room systems", "Meeting room controllers"] },
  { name: "Security and surveillance", flag: "T", subs: [["IP cameras", "S"], ["NVR and DVR", "S"], "Access control", "Intercoms"] },
  { name: "Point of sale", flag: "S", subs: ["POS terminals", "Barcode scanners", "Receipt printers", ["Cash drawers", "T"]] },
  {
    name: "Software and licences",
    flag: "-",
    subs: ["Operating systems", "Office and productivity", "Microsoft 365 and cloud subscriptions", "Antivirus and security", "Server software and CALs", "Backup software", "Design and engineering"],
  },
  { name: "Services", flag: "service", subs: ["Installation and setup", "Configuration and imaging", "Repairs", "AMC and support contracts", "Network cabling work", "Extended warranty", "Delivery"] },
];

export const ICT_BRANDS: readonly string[] = [
  // computers
  "HP", "HPE", "Dell", "Lenovo", "Apple", "ASUS", "Acer", "MSI", "Microsoft", "Samsung", "Gigabyte", "Supermicro",
  // components and storage
  "Intel", "AMD", "NVIDIA", "Kingston", "Crucial", "Corsair", "Seagate", "Western Digital", "SanDisk", "Synology", "QNAP",
  // displays
  "LG", "ViewSonic", "BenQ", "AOC", "Philips", "Epson", "Optoma",
  // networking
  "Cisco", "Aruba", "Ubiquiti", "MikroTik", "TP-Link", "Fortinet", "Sophos", "Juniper", "Ruckus", "D-Link", "Netgear", "Huawei", "Cambium",
  // printing
  "Canon", "Brother", "Xerox", "Kyocera", "Ricoh", "Zebra", "Honeywell",
  // power
  "APC", "Eaton", "Vertiv",
  // accessories and AV
  "Logitech", "Poly", "Jabra", "Yealink", "Targus", "Belkin", "Razer", "HyperX", "SteelSeries",
  // security
  "Hikvision", "Dahua", "Axis",
  // software
  "Adobe", "Autodesk", "Kaspersky", "ESET", "Veeam", "VMware",
];

/** A flag as the category's defaults. */
export function flagDefaults(flag: Flag): Omit<StarterCategory, "name"> {
  if (flag === "service") return { kind: "service", unit: "job" };
  return { kind: "goods", trackStock: flag !== "-", trackSerials: flag === "S" };
}

/** The tree as rows: each parent with its sub-categories and the defaults each one starts with. */
export function ictTree(): { parent: StarterCategory; subs: StarterCategory[] }[] {
  return ICT_CATEGORIES.map((p) => ({
    parent: { name: p.name, ...flagDefaults(p.flag) },
    subs: p.subs.map((s) => (typeof s === "string" ? { name: s, ...flagDefaults(p.flag) } : { name: s[0], ...flagDefaults(s[1]) })),
  }));
}

/** "Laptops › Business laptops" (or just the name of a top category). */
export const categoryPath = (name: string, parentName?: string | null) => (parentName ? `${parentName} › ${name}` : name);
