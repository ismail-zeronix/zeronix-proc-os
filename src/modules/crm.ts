import { Target } from "lucide-react";
import { defineModule } from "./types";

export const crm = defineModule({
  key: "crm",
  label: "Leads and deals",
  icon: Target,
  features: [{ key: "crm", label: "Leads and deals", adds: "Follow up enquiries until they become a quote." }],
  areas: [{ key: "leads", label: "Leads and deals", verbs: ["see", "make", "edit", "cancel", "export"], feature: "crm" }],
  pages: [{ href: "/crm", label: "Leads and deals", group: "deals", pos: 10, right: "leads.see", feature: "crm", words: "crm enquiries pipeline contacts" }],
  create: [{ key: "lead", label: "Lead", href: "/crm/new", right: "leads.make", feature: "crm", pos: 65 }],
});
