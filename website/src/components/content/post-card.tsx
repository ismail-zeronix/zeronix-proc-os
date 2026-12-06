import Link from "next/link";
import { ArrowCircle, Tag } from "@/components/brand/action";
import { Photo } from "@/components/brand/photo";
import type { SiteAuthor, SitePostSummary } from "@/lib/contract";
import { imageFor } from "@/lib/images";
import { cn } from "@/lib/utils";

export const TYPE_LABEL: Record<string, string> = { guide: "Buying guide", comparison: "Comparison", article: "Blog", industry_page: "Industry guide", page: "Page", service: "IT service" };

/** The uploaded cover, else a service's picture in public/images (service-<slug>.webp). */
export const coverSrc = (post: Pick<SitePostSummary, "cover" | "type" | "slug">) => post.cover?.src ?? (post.type === "service" ? imageFor(`service-${post.slug}`) : undefined);

/** "1,284 views" / "12.4k views"; nothing until a post has its first views. */
export const viewsLabel = (n?: number) => (!n ? "" : `${n >= 10_000 ? `${(n / 1000).toFixed(1).replace(/.0$/, "")}k` : n.toLocaleString("en-US")} view${n === 1 ? "" : "s"}`);

export const postDate =(iso: string) => new Date(iso).toLocaleDateString("en-AE", { day: "numeric", month: "short", year: "numeric" });

/** Initials in a navy circle: the byline until authors have photos. */
export function AuthorAvatar({ name, className }: { name: string; className?: string }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  return (
    <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-full bg-brand-900 font-heading text-sm font-semibold text-highlight", className)}>
      {initials}
    </span>
  );
}

export function Byline({ author, date, minutes, views }: { author: SiteAuthor | null; date: string; minutes: number; views?: number }) {
  return (
    <div className="flex items-center gap-3 text-sm text-muted-ink">
      {author && <AuthorAvatar name={author.name} className="size-8 text-xs" />}
      <span>
        {author && (
          <Link href={`/blog/author/${author.slug}`} className="font-semibold text-ink hover:underline">
            {author.name}
          </Link>
        )}
        {author && " · "}
        <time dateTime={date}>{postDate(date)}</time> · {minutes} min read
        {views ? <> · {viewsLabel(views)}</> : null}
      </span>
    </div>
  );
}

/** Phones: a compact row (picture left, words right); from `sm`: a card with the picture on top. */
export function PostCard({ post, className }: { post: SitePostSummary; className?: string }) {
  return (
    <article className={cn("group relative flex h-full gap-3 rounded-card bg-panel p-2 transition-shadow duration-200 hover:shadow-lift sm:flex-col sm:gap-0", className)}>
      <div className={cn("w-[40%] shrink-0 self-start sm:w-full", post.type === "service" && "tint-brand")}>
        <Photo src={coverSrc(post)} subject={post.title} ratio="16:9" sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 40vw" />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1 py-0.5 pr-1 sm:gap-3 sm:px-3 sm:pt-4 sm:pb-3">
        <div className="flex items-start justify-between gap-3">
          <Tag className="max-w-full truncate">{post.topics?.[0]?.name ?? post.industry?.name ?? (post.category || TYPE_LABEL[post.type])}</Tag>
          <ArrowCircle className="hidden sm:grid" />
        </div>
        <h3 className="line-clamp-2 text-[0.8125rem] leading-snug font-semibold sm:line-clamp-none sm:text-lg">
          <Link href={post.path} className="after:absolute after:inset-0">
            {post.title}
          </Link>
        </h3>
        {post.excerpt && <p className="hidden text-sm text-muted-ink sm:line-clamp-2">{post.excerpt}</p>}
        <div className="mt-auto pt-0.5 text-[0.6875rem] text-muted-ink sm:pt-2 sm:text-xs">
          {post.author ? `${post.author.name} · ` : ""}
          {postDate(post.publishedAt)} · {post.readingMinutes} min read
          {post.views ? ` · ${viewsLabel(post.views)}` : ""}
        </div>
      </div>
    </article>
  );
}

/** `narrow`: two columns at most, for a list beside side columns (the blog). */
export function PostGrid({ posts, narrow = false }: { posts: SitePostSummary[]; narrow?: boolean }) {
  return (
    <div className={cn("grid gap-2 sm:grid-cols-2 sm:gap-4", !narrow && "lg:grid-cols-3")}>
      {posts.map((p) => (
        <PostCard key={p.slug} post={p} className="reveal" />
      ))}
    </div>
  );
}
