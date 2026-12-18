import { CalendarClock } from "lucide-react";
import { defineModule } from "./types";

export const attendance = defineModule({
  key: "attendance",
  label: "Attendance",
  icon: CalendarClock,
  features: [{ key: "attendance", label: "Attendance", adds: "Clock in and out, days off and a monthly report." }],
  areas: [{ key: "attendance", label: "Own attendance", verbs: ["see"], feature: "attendance" }],
  rights: [{ key: "attendance.team", label: "See everyone's attendance", feature: "attendance" }],
  pages: [{ href: "/attendance", label: "Attendance", group: "attendance", pos: 10, right: "attendance.see", feature: "attendance", words: "punch clock leave absent" }],
});
