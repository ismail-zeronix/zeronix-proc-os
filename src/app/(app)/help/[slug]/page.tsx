import Link from "next/link";
import { notFound } from "next/navigation";
import { Page, PageHead } from "@/components/app/page";
import { HelpBody } from "@/components/help/help-body";
import { myHelp } from "../data";

const find = async (slug: string) => {
  const all = await myHelp();
  const article = all.find((a) => a.slug === slug);
  return article && { article, more: all.filter((a) => a.group === article.group && a.slug !== slug) };
};

export async function generateMetadata({ params }: PageProps<"/help/[slug]">) {
  return { title: (await find((await params).slug))?.article.title ?? "Help" };
}

export default async function HelpArticlePage({ params }: PageProps<"/help/[slug]">) {
  const f = await find((await params).slug);
  if (!f) notFound();
  return (
    <div data-punch-allow>
      <Page>
        <PageHead title={f.article.title} hint={f.article.about} back={{ href: "/help", label: "Help" }} />
        <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,44rem)_minmax(0,20rem)]">
          <article className="rounded-lg border bg-card p-4">
            <HelpBody body={f.article.body} />
          </article>
          {f.more.length > 0 && (
            <nav aria-label="More help" className="rounded-lg border bg-card p-1">
              {f.more.map((a) => (
                <Link key={a.slug} href={`/help/${a.slug}`} className="block rounded-md px-2 py-1.5 text-sm text-heading outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
                  {a.title}
                </Link>
              ))}
            </nav>
          )}
        </div>
      </Page>
    </div>
  );
}
