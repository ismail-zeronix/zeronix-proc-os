import Link from "next/link";
import { Block, DENSE, Page, PageHead } from "@/components/app/page";
import { EmptyState } from "@/components/empty-state";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { recentErrors } from "@/platform/errors";
import { requirePlatform } from "@/platform/session";

export const metadata = { title: "Errors" };

const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });

/** Server errors of every company, newest first. The full text opens under each one. */
export default async function ErrorsPage() {
  await requirePlatform();
  const rows = await recentErrors();
  return (
    <Page>
      <PageHead title="Errors" hint="What went wrong on the server, in the last 60 days. Values typed by people are left out." />
      {rows.length ? (
        <Block flush>
          <Table className={DENSE}>
            <TableHeader>
              <TableRow>
                <TableHead className="w-32">When</TableHead>
                <TableHead className="w-44">Company</TableHead>
                <TableHead>What</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((e) => (
                <TableRow key={e.id} className="align-top">
                  <TableCell className="text-muted-foreground tabular-nums">{when(e.at)}</TableCell>
                  <TableCell>
                    {e.orgId ? (
                      <Link href={`/platform/tenants/${e.orgId}`} className="font-medium text-heading hover:underline">
                        {e.orgName ?? `#${e.orgId}`}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">None</span>
                    )}
                    {e.userName && <span className="block text-xs text-muted-foreground">{e.userName}</span>}
                  </TableCell>
                  <TableCell className="min-w-0 whitespace-normal">
                    <details>
                      <summary className="cursor-pointer">
                        <span className="font-mono text-xs text-muted-foreground">
                          {e.method} {e.path}
                        </span>{" "}
                        <span className="break-words">{e.message.split("\n")[0].slice(0, 220)}</span>
                      </summary>
                      <pre className="mt-1.5 max-h-80 overflow-auto rounded-md bg-muted p-2 text-xs whitespace-pre-wrap">{[e.message, e.digest && `digest: ${e.digest}`, e.stack].filter(Boolean).join("\n\n")}</pre>
                    </details>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Block>
      ) : (
        <EmptyState title="No errors" hint="Nothing went wrong on the server in the last 60 days." />
      )}
    </Page>
  );
}
