import { LayoutGrid, List } from "lucide-react";
import { ListSearch } from "@/components/list-search";
import { PageToolbar } from "@/components/page-toolbar";
import { Pager, pageParam } from "@/components/pager";
import { Segmented } from "@/components/segmented";
import { requireApp } from "@/lib/auth/session";
import { bytesLabel } from "@/lib/image-compress";
import { folderTrail, listFolders, listMedia, mediaLibraryReady, mediaTotals, type MediaView } from "@/lib/website/media-library";
import { MediaBrowser, MediaFolders, MediaUploadButton } from "@/components/media-library";

export const metadata = { title: "Media library · Admin · Zeronix" };

const PAGE_SIZE = 60;

/** Every picture uploaded for the public site: browse, search, describe, upload (made smaller in the browser), delete unused. */
export default async function MediaLibraryPage({ searchParams }: PageProps<"/admin/media">) {
  await requireApp("admin");
  if (!mediaLibraryReady()) {
    return (
      <div className="grid gap-3">
        <PageToolbar title="Media library" />
        <p className="text-sm text-muted-foreground">The website database is not connected on this server, so there are no site pictures to show.</p>
      </div>
    );
  }
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  const view: MediaView = sp.view === "unused" ? "unused" : "all";
  const layout = sp.layout === "list" ? "list" : "grid";
  const page = pageParam(sp.page);
  // the open folder (Campaigns › Christmas…); none = the top of the library. A search looks in every folder.
  const folderAsked = typeof sp.folder === "string" && /^\d+$/.test(sp.folder) ? Number(sp.folder) : null;
  const trail = await folderTrail(folderAsked);
  const folder = trail.length ? folderAsked : null;
  const [{ rows, total }, totals, folders] = await Promise.all([listMedia({ q, view, page, pageSize: PAGE_SIZE, folder }), mediaTotals(), q ? Promise.resolve([]) : listFolders(folder)]);

  const href = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    const merged = { q: q || undefined, view: view === "all" ? undefined : view, layout: layout === "grid" ? undefined : layout, folder: folder ? String(folder) : undefined, ...patch };
    for (const [k, v] of Object.entries(merged)) if (v) next.set(k, v);
    const s = next.toString();
    return s ? `/admin/media?${s}` : "/admin/media";
  };

  return (
    <div className="grid gap-3">
      <PageToolbar title="Media library" meta={`${totals.count.toLocaleString("en-US")} pictures · ${bytesLabel(totals.bytes)} · ${totals.unused.toLocaleString("en-US")} not used`}>
        <ListSearch placeholder="Search name, description or id" />
        <Segmented
          items={[
            { href: href({ view: undefined }), label: "All", title: "Every picture", active: view === "all" },
            { href: href({ view: "unused" }), label: "Not used", title: "Pictures no page of the site shows", active: view === "unused" },
          ]}
        />
        <Segmented
          items={[
            { href: href({ layout: undefined }), icon: <LayoutGrid />, title: "Grid", active: layout === "grid" },
            { href: href({ layout: "list" }), icon: <List />, title: "List", active: layout === "list" },
          ]}
        />
        <MediaUploadButton folder={folder} folderName={trail.at(-1)?.name} />
      </PageToolbar>
      {!q && <MediaFolders folder={folder} trail={trail} folders={folders} base={href({ folder: undefined, page: undefined, q: undefined })} />}
      <MediaBrowser key={`${q}|${view}|${page}|${folder}`} rows={rows} layout={layout} />
      <Pager path="/admin/media" params={sp} page={page} total={total} pageSize={PAGE_SIZE} />
    </div>
  );
}
