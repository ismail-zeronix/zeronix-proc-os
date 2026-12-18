import { FolderOpen } from "lucide-react";
import { defineModule } from "./types";

export const files = defineModule({
  key: "files",
  label: "Files",
  icon: FolderOpen,
  features: [{ key: "files", label: "Files", adds: "Company documents in one place." }],
  areas: [{ key: "files", label: "Files", verbs: ["see", "make", "edit", "cancel"], feature: "files" }],
  pages: [{ href: "/files", label: "Files", group: "files", pos: 10, right: "files.see", feature: "files", words: "documents folders" }],
});
