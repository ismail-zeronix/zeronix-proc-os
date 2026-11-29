/**
 * The sales team and direct contacts (owner, 2026-11-29), shown on /wholesale, /about and /contact. One place to change
 * a person, a number or what they handle.
 */

export type SalesPerson = {
  name: string;
  /** Used for "WhatsApp Nabeel" and the "Hi Nabeel" message. */
  short: string;
  role: string;
  handles: string[];
  email: string;
  /** As people read it, with country code. */
  phone: string;
};

export const SALES_TEAM: SalesPerson[] = [
  {
    name: "Mohammed Nabeel",
    short: "Nabeel",
    role: "Senior Sales Manager, Bulk & Regional Accounts",
    handles: ["Bulk quantity orders", "UAE", "Middle East & Africa"],
    email: "nabeel@zeronix.ae",
    phone: "+971 55 824 6066",
  },
  {
    name: "Ismail Thasreef",
    short: "Ismail",
    role: "Senior Sales, IT Networking & Technical Solutions",
    handles: ["Ubiquiti", "MikroTik", "Grandstream", "Ruijie", "Technical sales"],
    email: "ismail@zeronix.ae",
    phone: "+971 56 785 0662",
  },
  {
    name: "Mohammed Abbas",
    short: "Abbas",
    role: "Sales Executive, Corporate B2B",
    handles: ["Corporate accounts", "Repeat orders", "Customer relations"],
    email: "abbas@zeronix.ae",
    phone: "+971 50 981 1669",
  },
  {
    name: "Eisa Khan",
    short: "Eisa",
    role: "Sales Executive, Export & Overseas",
    handles: ["Regional sales", "Africa", "Overseas buyers"],
    email: "eisakhan@zeronix.ae",
    phone: "+971 50 354 1669",
  },
];

/** The company WhatsApp Channel; Website › Settings can replace it (brand.whatsappChannel). */
export const WHATSAPP_CHANNEL = "https://whatsapp.com/channel/0029Vb5QaPLKAwEiQHKehh1y";

/** Software (EazyTime, attendance systems) and general questions. */
export const SOFTWARE_EMAILS = ["info@zeronix.ae", "sales@zeronix.ae"];

export const digits = (phone: string) => phone.replace(/\D/g, "");
