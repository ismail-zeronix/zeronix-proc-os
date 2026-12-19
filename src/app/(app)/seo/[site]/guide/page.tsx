import Link from "next/link";
import { PageToolbar } from "@/components/page-toolbar";
import { cn } from "@/lib/utils";
import { renderMarkdown } from "@/lib/website/markdown";
import { seoPath } from "@/lib/website/seo-projects-core";
import { openProject } from "../../access";
import { ProjectTitle, type Params } from "../../_ui/parts";
import { GUIDE_PARTS } from "./parts";
import { TermList } from "./term-list";

export const metadata = { title: "Guide" };

const PARTS = [...GUIDE_PARTS, { key: "words", title: "Word list", hint: "Every SEO and AI search word, in plain English", md: null }];

/** Headings, lists, tables and quotes of the guide's finished HTML. */
const TEXT = cn(
  "max-w-3xl text-sm leading-relaxed [&_a]:text-primary [&_a:hover]:underline",
  "[&_h2]:mt-6 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h2:first-child]:mt-0",
  "[&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1",
  "[&_blockquote]:my-3 [&_blockquote]:rounded-r-md [&_blockquote]:border-l-2 [&_blockquote]:border-primary [&_blockquote]:bg-muted/50 [&_blockquote]:px-3 [&_blockquote]:py-1",
  "[&_table]:w-full [&_table]:min-w-[34rem] [&_th]:border-b [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground [&_td]:border-b [&_td]:px-2 [&_td]:py-1.5 [&_td]:align-top",
);

/** The guide's Markdown with its links filled in for this project, and tables that scroll by themselves on a phone. */
const toHtml = (md: string, site: string) =>
  renderMarkdown(md.replace(/\((seo|guide):([a-z-]*)\)/g, (_, kind: string, to: string) => `(${kind === "seo" ? seoPath(site, to) : seoPath(site, "guide", { part: to })})`))
    .replaceAll("<table>", '<div class="my-3 overflow-x-auto"><table>')
    .replaceAll("</table>", "</table></div>")
    .replace(/<a href="(https:[^"]+)">/g, '<a href="$1" target="_blank" rel="noreferrer">');

/** How SEO works, how to research with this app, and how to be found everywhere: for the whole team. */
export default async function SeoGuidePage({ params, searchParams }: { params: Promise<{ site: string }>; searchParams: Promise<Params> }) {
  const [{ project }, sp] = await Promise.all([openProject(params), searchParams]);
  const at = Math.max(
    0,
    PARTS.findIndex((p) => p.key === sp.part),
  );
  const part = PARTS[at];
  const next = PARTS.at(at + 1 < PARTS.length ? at + 1 : at);
  const href = (key: string) => seoPath(project.domain, "guide", { part: key === PARTS[0].key ? "" : key });
  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
      <PageToolbar title={<ProjectTitle site={project.domain} page="Guide" />} meta={part.hint} />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-3 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <nav aria-label="Parts of the guide" className="flex flex-wrap gap-1 lg:sticky lg:top-16 lg:grid lg:rounded-lg lg:border lg:bg-card lg:p-1.5">
          {PARTS.map((p) => (
            <Link
              key={p.key}
              href={href(p.key)}
              aria-current={p === part ? "page" : undefined}
              className={cn("rounded-full border px-2.5 py-0.5 text-xs lg:rounded-md lg:border-0 lg:py-1.5 lg:text-sm", p === part ? "border-primary bg-primary font-medium text-primary-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground")}
            >
              {p.title}
            </Link>
          ))}
        </nav>
        <article className="min-w-0 rounded-lg border bg-card p-4 sm:p-6">
          <h1 className="mb-4 text-lg font-semibold">{part.title}</h1>
          {part.md ? <div className={TEXT} dangerouslySetInnerHTML={{ __html: toHtml(part.md, project.domain) }} /> : <TermList site={project.domain} />}
          {next && next !== part && (
            <p className="mt-6 border-t pt-3 text-sm">
              Next:{" "}
              <Link href={href(next.key)} className="font-medium text-primary hover:underline">
                {next.title}
              </Link>
            </p>
          )}
        </article>
      </div>
    </div>
  );
}
