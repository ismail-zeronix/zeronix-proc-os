import { AppShell } from "@/components/app-shell";
import { requireStrategy } from "@/lib/strategy/access";

/** Strategy: the founders' workspace. Admins of Zeronix's own install only; anyone else gets "page does not exist". */
export default async function StrategyLayout({ children }: LayoutProps<"/strategy">) {
  await requireStrategy();
  return <AppShell app="strategy">{children}</AppShell>;
}
