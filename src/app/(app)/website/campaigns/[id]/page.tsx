import { ChartColumn } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackButton } from "@/components/back-button";
import { requireApp } from "@/lib/auth/session";
import { listBrands, listCategories } from "@/lib/website/catalog";
import { draftChecks, getCampaign } from "@/lib/website/campaigns";
import { listCollections, productTags } from "@/lib/website/collections";
import { CampaignBuilder } from "./campaign-builder";

export const metadata = { title: "Campaign · Zeronix Website" };

export default async function CampaignPage({ params }: PageProps<"/website/campaigns/[id]">) {
  const { user } = await requireApp("website");
  const { id } = await params;
  const row = /^\d+$/.test(id) ? await getCampaign(Number(id)) : null;
  if (!row) notFound();
  const [categories, brands, tags, collections, checks] = await Promise.all([listCategories(), listBrands(), productTags(), listCollections(), draftChecks(row.name, row.slug, row.draft)]);
  const parentName = new Map(categories.map((c) => [c.id, c.name]));
  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-2">
        <BackButton fallback="/website/campaigns" />
        <span className="text-xs text-muted-foreground">Campaigns</span>
        <Link href={`/website/campaigns/${row.id}/results`} className="ml-auto inline-flex items-center gap-1 text-xs text-primary hover:underline">
          <ChartColumn className="size-3.5" aria-hidden />
          Results
        </Link>
      </div>
      <CampaignBuilder
        id={row.id}
        status={row.status}
        publishedOnce={row.publishedAt !== null}
        promoteHome={row.promoteHome}
        isAdmin={user.role === "admin"}
        initial={{ name: row.name, slug: row.slug, content: row.draft }}
        initialChecks={checks}
        liveSame={row.content !== null && JSON.stringify(row.content) === JSON.stringify(row.draft)}
        lists={{
          categories: categories.map((c) => ({ slug: c.slug, name: c.parentId ? `${parentName.get(c.parentId) ?? ""} › ${c.name}` : c.name })),
          brands: brands.map((b) => ({ slug: b.slug, name: b.name })),
          tags,
          collections: collections.filter((c) => c.status === "published").map((c) => ({ slug: c.slug, name: c.name })),
          folder: row.mediaFolderId,
        }}
      />
    </div>
  );
}
