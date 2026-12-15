import { ArrowRight, Check, Minus } from "lucide-react";
import Link from "next/link";
import { Action, SectionHeading, Tag } from "@/components/brand/action";
import { Photo } from "@/components/brand/photo";
import { ImagePlaceholder, SafeImage } from "@/components/brand/safe-image";
import { CollectionCard } from "@/components/catalog/collection-card";
import { CompareTable } from "@/components/catalog/compare-table";
import { Breadcrumbs, CtaStrip, Faq, JsonLd, ProductTile, quoteLink, type Crumb } from "@/components/catalog/page-parts";
import type { SiteBrand, SitePostPage } from "@/lib/contract";
import { SITE_URL } from "@/lib/defaults";
import { cn } from "@/lib/utils";
import { BlogAside } from "@/components/blog/blog-sidebar";
import type { SiteTrending } from "@/lib/contract";
import { AuthorAvatar, Byline, coverSrc, postDate, PostGrid, TYPE_LABEL } from "./post-card";

const PROSE = "article-prose prose max-w-none prose-headings:scroll-mt-28 prose-headings:font-heading prose-headings:font-semibold prose-a:text-brand-700 prose-strong:text-ink prose-img:rounded-card prose-th:text-left";

/** Ranked picks: rank, label, the product card, and why it is on the list. */
function Picks({ post }: { post: SitePostPage }) {
  return (
    <section id="picks" className="scroll-mt-28">
      <h2 className="font-heading text-h2 font-semibold">Our picks</h2>
      <ol className="mt-8 grid gap-5">
        {post.picks.map((p, i) => (
          <li key={p.slug} className="grid grid-cols-[minmax(0,1fr)] gap-5 rounded-card bg-panel p-3 md:grid-cols-[18rem_minmax(0,1fr)]">
            <ProductTile p={p} />
            <div className="grid content-start gap-4 p-2 md:p-4">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-full bg-brand-900 font-heading font-semibold text-on-brand">{i + 1}</span>
                {p.label && <Tag>{p.label}</Tag>}
              </div>
              <h3 className="text-h3 font-semibold">{p.name}</h3>
              {p.verdict && <p className="text-muted-ink">{p.verdict}</p>}
              <div className="grid gap-4 sm:grid-cols-2">
                {p.pros.length > 0 && (
                  <ul className="grid gap-2 text-sm">
                    {p.pros.map((x) => (
                      <li key={x} className="flex gap-2">
                        <Check className="mt-0.5 size-4 shrink-0 text-brand-700" /> {x}
                      </li>
                    ))}
                  </ul>
                )}
                {p.cons.length > 0 && (
                  <ul className="grid gap-2 text-sm">
                    {p.cons.map((x) => (
                      <li key={x} className="flex gap-2">
                        <Minus className="mt-0.5 size-4 shrink-0 text-muted-ink" /> {x}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** A category, or a brand within one, that a guide's picks come from: a card to the shop page. */
export interface ShopLink {
  href: string;
  title: string;
  sub: string;
  image?: string;
  kind: "category" | "brand";
}

/** "Shop the range": the guide's categories and brands as picture cards to the shop, instead of single models. */
function ShopRange({ links, compact = false }: { links: ShopLink[]; compact?: boolean }) {
  return (
    <section id="shop" className={cn("not-prose scroll-mt-28", compact ? "my-8" : "")}>
      {compact ? (
        <h3 className="font-heading text-lg font-semibold text-ink">Shop the range</h3>
      ) : (
        <>
          <h2 className="font-heading text-h2 font-semibold">Shop the range</h2>
          <p className="mt-1 text-sm text-muted-ink">The categories and brands this guide recommends, with every model we can supply today.</p>
        </>
      )}
      <ul className={cn("grid grid-cols-2 gap-2 sm:gap-3", compact ? "mt-3 sm:grid-cols-3" : "mt-4 sm:mt-6 sm:grid-cols-3 lg:grid-cols-4")}>
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} data-track="guide-shop" className="group flex h-full flex-col overflow-hidden rounded-card border border-line bg-panel transition-shadow hover:shadow-lift">
              <span className="relative block aspect-4/3 bg-white">
                {l.image ? (
                  <SafeImage src={l.image} alt={l.title} fill sizes="(min-width: 1024px) 220px, 45vw" quality={60} className="object-contain p-3 transition-transform duration-300 group-hover:scale-[1.03]" />
                ) : (
                  <ImagePlaceholder />
                )}
              </span>
              <span className="flex flex-1 items-end justify-between gap-2 border-t border-line p-3">
                <span className="grid min-w-0">
                  <span className={cn("text-[0.625rem] font-semibold tracking-wide uppercase", l.kind === "category" ? "text-brand-700" : "text-muted-ink")}>{l.kind === "category" ? "Category" : "Brand"}</span>
                  <span className="line-clamp-2 text-sm leading-snug font-semibold text-ink">{l.title}</span>
                  <span className="text-xs text-muted-ink">{l.sub}</span>
                </span>
                <ArrowRight aria-hidden className="size-4 shrink-0 text-brand-900 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function InlineCta({ text, href, label }: { text: string; href: string; label: string }) {
  return (
    <div className="mark-corner not-prose my-10 flex flex-col gap-5 rounded-card bg-band p-6 text-white sm:flex-row sm:items-center sm:justify-between">
      <p className="font-heading text-base font-semibold sm:text-xl">{text || "Want B2B pricing on these models?"}</p>
      <Action href={href} variant="light">
        {label}
      </Action>
    </div>
  );
}

/** A guide or blog post (BRAND.md): surface header with the byline, cover, contents + body, picks, comparison, FAQ, author. */
/** A product panel near the top of a page and its own main action (a service page that should sell hardware). */
export interface ArticleProducts {
  title: string;
  text: string;
  links: { href: string; label: string }[];
  cta: { label: string; href: string };
}

/** A real edit, not a typo fix on publish day: "Updated" shows when the post changed a week or more after it went out. */
const updatedLater = (post: SitePostPage) => new Date(post.updatedAt).getTime() - new Date(post.publishedAt).getTime() > 7 * 86_400_000;

export function Article({ post, brand, crumbs, products, shop = [], trending = [] }: { post: SitePostPage; brand: SiteBrand; crumbs: Crumb[]; products?: ArticleProducts; shop?: ShopLink[]; trending?: SiteTrending[] }) {
  // blog posts and guides get the blog's side column (trending, contact form); service pages keep their own layout
  const onBlog = post.type !== "service" && post.type !== "page";
  const terms = [...(post.blogCategory ? [post.blogCategory] : []), ...(post.topics ?? []), ...(post.brands ?? [])];
  // a guide with picks shows its categories and brands to shop (ShopRange), not single models
  const byRange = shop.length > 0;
  const quote = products?.cta.href ?? quoteLink({ industry: post.industry?.slug, product: post.picks[0]?.slug });
  const ctaLabel = products?.cta.label ?? brand.ctaLabel;
  const compareInline = post.blocks.some((b) => b.kind === "compare");
  const url = `${SITE_URL}${post.path}`;
  const cover = coverSrc(post);
  const toc = [...post.toc, ...(post.picks.length ? [{ id: "picks", text: "Our picks" }] : []), ...(post.faq.length ? [{ id: "faq", text: "FAQ" }] : [])];

  return (
    <>
      <section className="frame mt-2 bg-surface">
        <div className="container-site grid gap-2.5 py-4 sm:gap-6 sm:py-8">
          <Breadcrumbs items={crumbs} />
          <div className="flex flex-wrap gap-1.5 sm:gap-2">
            {terms.length ? (
              terms.map((t) => (
                <Link key={t.href} href={t.href}>
                  <Tag className="hover:border-brand-700/40">{t.name}</Tag>
                </Link>
              ))
            ) : (
              <Tag>{TYPE_LABEL[post.type]}</Tag>
            )}
            {post.industry && (
              <Link href={`/industries/${post.industry.slug}`}>
                <Tag className="hover:border-brand-700/40">{post.industry.name}</Tag>
              </Link>
            )}
          </div>
          <h1 className="max-w-4xl text-h1 text-ink">{post.title}</h1>
          {post.excerpt && <p className="max-w-3xl text-lead text-muted-ink">{post.excerpt}</p>}
          <Byline author={post.author} date={post.publishedAt} minutes={post.readingMinutes} views={post.views} />
          {updatedLater(post) && (
            <p className="text-xs text-muted-ink">
              Updated <time dateTime={post.updatedAt}>{postDate(post.updatedAt)}</time>
            </p>
          )}
          {products && (
            <div>
              <Action href={products.cta.href} size="lg" track="service-product-pricing">
                {products.cta.label}
              </Action>
            </div>
          )}
        </div>
      </section>

      {products && (
        <nav aria-label={products.title} className="container-site pt-4 sm:pt-8">
          <div className="grid gap-3 rounded-card border border-line/70 bg-panel p-4 sm:p-6">
            <h2 className="text-h2">{products.title}</h2>
            <p className="max-w-3xl text-sm text-muted-ink">{products.text}</p>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {products.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="flex h-full items-center justify-between gap-2 rounded-lg border border-line px-4 py-3 text-sm font-semibold text-ink hover:border-brand-700/40">
                    {l.label} <span aria-hidden>→</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </nav>
      )}

      {cover && (
        <div className="container-site pt-4 sm:pt-8">
          {post.type === "service" ? (
            <div className="tint-brand">
              <Photo src={cover} subject={post.cover?.alt ?? post.title} ratio="21:9" priority sizes="(min-width: 1280px) 1240px, 95vw" className="rounded-frame" />
            </div>
          ) : (
            // uploaded covers are made 16:9 (the post cards' shape): show the whole picture, not a 21:9 crop of it
            <figure className="mx-auto grid max-w-5xl gap-1.5">
              <Photo src={cover} subject={post.cover?.alt ?? post.title} ratio="16:9" priority sizes="(min-width: 1100px) 1024px, 95vw" className="rounded-frame" />
              {post.coverSource && <figcaption className="text-right text-xs text-muted-ink">Image: {post.coverSource}</figcaption>}
            </figure>
          )}
        </div>
      )}

      <div className={cn("container-site grid grid-cols-[minmax(0,1fr)] gap-4 py-4 sm:gap-6 sm:py-8 lg:grid-cols-[15rem_minmax(0,1fr)]", onBlog && "xl:grid-cols-[13rem_minmax(0,1fr)_18rem]")}>
        {toc.length > 2 ? (
          <aside className="hidden lg:block">
            <nav aria-label="On this page" className="sticky top-16 grid gap-1 border-l border-line pl-4 text-sm">
              <p className="mb-2 text-xs font-semibold tracking-[0.12em] text-muted-ink uppercase">On this page</p>
              {toc.map((t) => (
                <a key={t.id} href={`#${t.id}`} className="py-1 text-muted-ink hover:text-brand-700">
                  {t.text}
                </a>
              ))}
            </nav>
          </aside>
        ) : (
          <div className="hidden lg:block" />
        )}

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-4 sm:gap-6">
          {post.takeaways && post.takeaways.length > 0 && (
            <section aria-labelledby="takeaways" className="rounded-card border border-line/70 bg-surface-soft p-4 sm:p-5">
              <h2 id="takeaways" className="font-heading text-base font-semibold text-ink">
                Key takeaways
              </h2>
              <ul className="mt-2 grid gap-1.5 text-sm text-ink">
                {post.takeaways.map((t) => (
                  <li key={t} className="flex gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-brand-700" aria-hidden />
                    {t}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <div className={PROSE}>
            {post.blocks.map((b, i) =>
              b.kind === "html" ? (
                <div key={i} dangerouslySetInnerHTML={{ __html: b.html }} />
              ) : b.kind === "product" ? (
                byRange ? null : (
                  <div key={i} className="not-prose my-8 max-w-sm">
                    <ProductTile p={b.product} />
                  </div>
                )
              ) : b.kind === "compare" && byRange ? (
                <ShopRange key={i} links={shop} compact />
              ) : b.kind === "compare" && post.picks.length >= 2 ? (
                <div key={i} className="not-prose my-10">
                  <CompareTable products={post.picks} groups={post.compare} />
                </div>
              ) : b.kind === "collection" ? (
                <div key={i} className="not-prose my-8 max-w-md">
                  <CollectionCard c={b.collection} />
                </div>
              ) : b.kind === "cta" ? (
                <InlineCta key={i} text={b.text || post.ctaText} href={quote} label={ctaLabel} />
              ) : null,
            )}
          </div>

          {byRange ? !compareInline && <ShopRange links={shop} /> : post.picks.length > 0 && <Picks post={post} />}

          {!byRange && post.picks.length >= 2 && !compareInline && (
            <section>
              <h2 className="font-heading text-h2 font-semibold">Side by side</h2>
              <div className="mt-8">
                <CompareTable products={post.picks} groups={post.compare} />
              </div>
            </section>
          )}

          {post.author && (
            <section className="flex items-center gap-4 rounded-card bg-panel p-6">
              <AuthorAvatar name={post.author.name} className="size-14 text-lg" />
              <div>
                <p className="text-xs font-semibold tracking-[0.12em] text-muted-ink uppercase">Written by</p>
                <Link href={`/blog/author/${post.author.slug}`} className="text-lg font-semibold hover:underline">
                  {post.author.name}
                </Link>
                {post.author.jobTitle && <p className="text-sm text-muted-ink">{post.author.jobTitle}, {brand.name}</p>}
              </div>
            </section>
          )}
        </div>

        {onBlog && <BlogAside trending={trending} topic={`Article · ${post.title}`} className="lg:col-start-2 xl:col-start-3 xl:row-start-1" />}
      </div>

      <div id="faq" className="scroll-mt-28">
        <Faq items={post.faq} />
      </div>

      {post.related.length > 0 && (
        <section className="container-site pb-12">
          <SectionHeading tag="Keep reading" title="Related" />
          <div className="mt-5">
            <PostGrid posts={post.related} />
          </div>
        </section>
      )}

      <CtaStrip title={post.ctaText || "Equipping a team? Get B2B pricing."} text="Tell us how many people and which roles. We reply with a shortlist and pricing, usually within a working day." quoteHref={quote} label={ctaLabel} />

      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": post.type === "article" ? "BlogPosting" : "Article",
          headline: post.title,
          description: post.seo.description || post.excerpt,
          image: cover ? [post.coverSource ? { "@type": "ImageObject", url: `${SITE_URL}${cover}`, creditText: post.coverSource } : `${SITE_URL}${cover}`] : undefined,
          datePublished: post.publishedAt,
          dateModified: post.updatedAt,
          mainEntityOfPage: url,
          keywords: post.keywords.join(", ") || undefined,
          author: post.author ? { "@type": "Person", name: post.author.name, jobTitle: post.author.jobTitle || undefined, url: `${SITE_URL}/blog/author/${post.author.slug}` } : { "@id": `${SITE_URL}/#organization` },
          publisher: { "@id": `${SITE_URL}/#organization` },
          isPartOf: onBlog ? { "@type": "Blog", "@id": `${SITE_URL}/blog#blog`, name: `${brand.name} blog`, url: `${SITE_URL}/blog` } : undefined,
          about: post.topics?.length ? post.topics.map((t) => ({ "@type": "Thing", name: t.name })) : undefined,
          mentions: post.brands?.length ? post.brands.map((b) => ({ "@type": "Brand", name: b.name })) : undefined,
          ...(post.schema ?? {}),
        }}
      />
      {post.picks.length > 0 && (
        <JsonLd
          data={{
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: post.title,
            itemListElement: post.picks.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_URL}/products/${p.categorySlug}/${p.slug}`, name: p.name })),
          }}
        />
      )}
    </>
  );
}
