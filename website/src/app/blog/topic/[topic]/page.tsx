import { TermPage, pageOf, termMetadata } from "@/components/blog/term-page";

/** One blog topic (business laptops, desktops, video conferencing): see components/blog/term-page.tsx. */
export async function generateMetadata({ params, searchParams }: PageProps<"/blog/topic/[topic]">) {
  return termMetadata("topic", (await params).topic, pageOf(await searchParams));
}

export default async function BlogTopicPage({ params, searchParams }: PageProps<"/blog/topic/[topic]">) {
  return <TermPage kind="topic" slug={(await params).topic} page={pageOf(await searchParams)} />;
}
