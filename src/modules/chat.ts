import { MessagesSquare } from "lucide-react";
import { defineModule } from "./types";

export const chat = defineModule({
  key: "chat",
  label: "Team chat",
  icon: MessagesSquare,
  features: [{ key: "chat", label: "Team chat", adds: "Messages between your people." }],
  areas: [{ key: "chat", label: "Team chat", verbs: ["see"], feature: "chat" }],
  pages: [{ href: "/chat", label: "Team chat", group: "chat", pos: 10, right: "chat.see", feature: "chat", badge: "chatUnread", words: "messages" }],
});
