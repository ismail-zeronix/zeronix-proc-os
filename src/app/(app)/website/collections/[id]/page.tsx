import { ChartColumn } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { requireApp } from "@/lib/auth/session";
import { listBrands, listCategories, mpnsOf } from "@/lib/website/catalog";
import { getCollection, productTags } from "@/lib/website/collections";
import { BLANK_RULE } from "@/lib/website/collections-core";
import { StatusBadge } from "../../status-badge";
import { CollectionForm } from "./collection-form";

export const metadata = { title: "Collection · Zeronix Website" };

export default async function CollectionPage({ params }: PageProps<"/website/collections/[id]">) {
  const { user } = await requireApp("website");
  const { id } = await params;
  const isNew = id === "new";
  const row = isNew ? null : await getCollection(Number(id));
  if (!isNew && !row) notFound();
  const [categories, brands, tags, pickMpns] = await Promise.all([listCategories(), listBrands(), productTags(), mpnsOf(row?.rule.pick ?? [])]);
  const parentName = new Map(categories.map((c) => [c.id, c.name]));
  return (
    <div className="grid gap-3">
      <div className="flex items-center gap-2">
        <BackButton fallback="/website/collections" />
        <h1 className="text-sm font-semibold">{row?.name ?? "New collection"}</h1>
        {row && <StatusBadge status={row.status} />}
        {row && (
          <Link href={`/website/collections/${row.id}/results`} className="ml-auto inline-flex items-center gap-1 text-xs text-primary hover:underline">
            <ChartColumn className="size-3.5" aria-hidden />
            Results
          </Link>
        )}
      </div>
      <CollectionForm
        id={row?.id}
        status={row?.status ?? "draft"}
        isAdmin={user.role === "admin"}
        categories={categories.map((c) => ({ slug: c.slug, name: c.parentId ? `${parentName.get(c.parentId) ?? ""} › ${c.name}` : c.name }))}
        tags={tags}
        brands={brands.map((b) => ({ slug: b.slug, name: b.name }))}
        initial={
          row
            ? { slug: row.slug, name: row.name, heading: row.heading, summary: row.summary, criteria: row.criteria, intro: row.intro, rule: { ...BLANK_RULE, ...row.rule }, pickMpns, faq: row.faq, seo: row.seo, image: row.image, sort: row.sort }
            : undefined
        }
      />
    </div>
  );
}
