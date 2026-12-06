import { Download, ExternalLink } from "lucide-react";
import Link from "next/link";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireApp } from "@/lib/auth/session";
import { helperKeyCreatedAt, helperWaitingList } from "@/lib/website/picture-helper";
import { HELPER_SHOP_HOST } from "@/lib/website/picture-helper-core";
import { HelperKey } from "./helper-key";

export const metadata = { title: "Picture helper · Zeronix Website" };

/**
 * Picture helper: when the shop refuses our server, the owner's own browser sends each product's pictures from the
 * page they open (browser-helper/, api/website/picture-drop). One click per product, never automatic.
 */
export default async function PictureHelperPage() {
  const { user } = await requireApp("website");
  const [createdAt, waiting] = await Promise.all([helperKeyCreatedAt(user.id), helperWaitingList()]);

  return (
    <div className="grid max-w-5xl gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <BackButton fallback="/website/products" />
        <h1 className="text-sm font-semibold">Picture helper</h1>
        <span className="text-xs text-muted-foreground">Send a product&apos;s pictures from the shop page you open in your own browser</span>
      </div>

      <section className="grid gap-3 rounded-md border p-4 text-sm">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Set up once (Chrome or Edge)</h2>
        <ol className="grid list-decimal gap-2 pl-5">
          <li>
            Download the helper and unzip it into a folder you keep.{" "}
            <Button size="xs" variant="outline" nativeButton={false} render={<a href="/downloads/zeronix-picture-helper.zip" download />}>
              <Download /> Download helper
            </Button>
          </li>
          <li>
            Open <code className="rounded bg-muted px-1 text-xs">chrome://extensions</code> (Edge: <code className="rounded bg-muted px-1 text-xs">edge://extensions</code>), switch on <b>Developer mode</b>, click <b>Load unpacked</b> and choose that folder.
          </li>
          <li>
            Create your key below, click the helper&apos;s icon › <b>Options</b>, and paste the key and the portal address there.
          </li>
        </ol>
        <HelperKey createdAt={createdAt} />
        <p className="text-xs text-muted-foreground">
          Then open a product below. On the {HELPER_SHOP_HOST} page, click <b>Send pictures to Zeronix</b>: its first 4 pictures go to that product, and <b>Open next</b> takes you to the next one. The helper only works on the page you
          opened and only when you click; you must be punched in. A product that already has pictures keeps them.
        </p>
      </section>

      <section className="grid gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold">Waiting for pictures</h2>
          <span className="text-xs tabular-nums text-muted-foreground">{waiting.length}</span>
        </div>
        {waiting.length ? (
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Product</TableHead>
                  <TableHead>Part number</TableHead>
                  <TableHead>Queue</TableHead>
                  <TableHead className="text-right">Shop page</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {waiting.map((w) => (
                  <TableRow key={w.productId}>
                    <TableCell className="max-w-[28rem] truncate">
                      <Link href={`/website/products/${w.productId}`} className="font-medium hover:underline">
                        {w.name}
                      </Link>
                    </TableCell>
                    <TableCell className="text-muted-foreground">{w.mpn}</TableCell>
                    <TableCell>
                      {w.status === "failed" ? (
                        <span className="text-red-700 dark:text-red-400" title={w.error}>
                          Failed
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{w.status === "fetching" ? "Fetching…" : "Queued"}</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="xs" variant="outline" nativeButton={false} render={<a href={w.pageUrl} target="_blank" rel="noopener noreferrer" />}>
                        Open on shop <ExternalLink />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : (
          <p className="rounded-md border px-3 py-6 text-center text-sm text-muted-foreground">Every imported product has its pictures.</p>
        )}
      </section>
    </div>
  );
}
