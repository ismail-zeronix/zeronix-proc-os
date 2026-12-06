import { TermPage, pageOf, termMetadata } from "@/components/blog/term-page";

/** One brand's posts (Lenovo, HP, Dell...): see components/blog/term-page.tsx. The shop page is /brands/x. */
export async function generateMetadata({ params, searchParams }: PageProps<"/blog/brand/[brand]">) {
  return termMetadata("brand", (await params).brand, pageOf(await searchParams));
}

export default async function BlogBrandPage({ params, searchParams }: PageProps<"/blog/brand/[brand]">) {
  return <TermPage kind="brand" slug={(await params).brand} page={pageOf(await searchParams)} />;
}
