import { TermPage, pageOf, termMetadata } from "@/components/blog/term-page";

/** One blog category (comparisons, setup advice, wholesale): see components/blog/term-page.tsx. */
export async function generateMetadata({ params, searchParams }: PageProps<"/blog/category/[cat]">) {
  return termMetadata("category", (await params).cat, pageOf(await searchParams));
}

export default async function BlogCategoryPage({ params, searchParams }: PageProps<"/blog/category/[cat]">) {
  return <TermPage kind="category" slug={(await params).cat} page={pageOf(await searchParams)} />;
}
