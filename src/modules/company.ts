import { Building2 } from "lucide-react";
import { defineModule } from "./types";

/** What is about the company itself, not about one app. Always there. */
export const company = defineModule({
  key: "company",
  label: "Company",
  icon: Building2,
  areas: [
    { key: "settings", label: "Settings", verbs: ["see", "edit"] },
    { key: "people", label: "People and roles", verbs: ["see", "edit"] },
  ],
  rights: [
    { key: "history.see", label: "See the history", hint: "Who changed what, and errors" },
    { key: "plan.manage", label: "Plan and data", hint: "The package, download everything, hand over, close the account" },
  ],
});
