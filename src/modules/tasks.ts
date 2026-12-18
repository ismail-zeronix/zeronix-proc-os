import { SquareCheckBig } from "lucide-react";
import { defineModule } from "./types";

export const tasks = defineModule({
  key: "tasks",
  label: "Tasks",
  icon: SquareCheckBig,
  features: [{ key: "tasks", label: "Tasks", adds: "To-dos for the team, with due dates." }],
  areas: [{ key: "tasks", label: "Tasks", verbs: ["see", "make"], feature: "tasks" }],
  pages: [{ href: "/tasks", label: "Tasks", group: "tasks", pos: 10, right: "tasks.see", feature: "tasks", words: "to do" }],
  create: [{ key: "task", label: "Task", href: "/tasks?new=1", right: "tasks.make", feature: "tasks", pos: 95 }],
});
