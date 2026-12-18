import { ChartGantt } from "lucide-react";
import { defineModule } from "./types";

export const projects = defineModule({
  key: "projects",
  label: "Projects",
  icon: ChartGantt,
  features: [{ key: "projects", label: "Projects", adds: "Jobs with stages, proposals and stage invoices." }],
  areas: [{ key: "projects", label: "Projects", verbs: ["see", "make", "edit", "cancel"], feature: "projects" }],
  pages: [{ href: "/projects", label: "Projects", group: "projects", pos: 10, right: "projects.see", feature: "projects", badge: "projOverdue", words: "jobs site proposals" }],
  create: [{ key: "project", label: "Project", href: "/projects/list?new=1", right: "projects.make", feature: "projects", pos: 85 }],
  numbers: [{ key: "project", label: "Project", prefix: "PRJ", year: "yyyy", digits: 4, yearly: true, feature: "projects" }],
});
