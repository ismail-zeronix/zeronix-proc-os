import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { gameFaq, GamePageView } from "@/components/gaming/game-page";
import { getSettings } from "@/lib/api";
import { GAMES, gameBySlug } from "@/lib/gaming";
import { loadGamingPcs } from "@/lib/gaming-pcs";
import { fitTitle } from "@/lib/seo";

export const revalidate = 600;

export function generateStaticParams() {
  return GAMES.filter((g) => !g.path).map((g) => ({ game: g.slug }));
}

export async function generateMetadata({ params }: PageProps<"/gaming/games/[game]">): Promise<Metadata> {
  const g = gameBySlug((await params).game);
  if (!g) return {};
  return {
    title: fitTitle(`${g.title} PC Requirements & Gaming PCs in UAE`),
    description: `What ${g.title} needs from your processor, graphics card and RAM, and gaming PCs built for it in Dubai, delivered across the UAE.`,
    alternates: { canonical: `/gaming/games/${g.slug}` },
  };
}

export default async function GamePage({ params }: PageProps<"/gaming/games/[game]">) {
  const game = gameBySlug((await params).game);
  if (!game) notFound();
  if (game.path) permanentRedirect(game.path);
  const [{ brand }, { products }] = await Promise.all([getSettings(), loadGamingPcs()]);
  return <GamePageView game={game} pcs={products} ctaLabel={brand.ctaLabel} intro={`${game.note} Here is what it asks of each part, and our gaming PCs built for it.`} faq={gameFaq(game)} />;
}
