import Link from "next/link";
import { Block, DENSE, Page, PageHead } from "@/components/app/page";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { platformHistory } from "@/platform/errors";
import { requirePlatform } from "@/platform/session";

export const metadata = { title: "History" };

const when = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });

/** Everything the platform team did, for all companies. A company sees its own lines in Settings › Plan and data. */
export default async function HistoryPage() {
  await requirePlatform();
  const rows = await platformHistory();
  return (
    <Page>
      <PageHead title="History" hint="What the platform team did, newest first." />
      <Block flush>
        <Table className={DENSE}>
          <TableHeader>
            <TableRow>
              <TableHead className="w-40">When</TableHead>
              <TableHead className="w-32">Who</TableHead>
              <TableHead className="w-44">Company</TableHead>
              <TableHead>What</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id} className="align-top">
                <TableCell className="text-muted-foreground tabular-nums">{when(r.at)}</TableCell>
                <TableCell>{r.adminName}</TableCell>
                <TableCell>
                  {r.orgId ? (
                    <Link href={`/platform/tenants/${r.orgId}?tab=history`} className="hover:underline">
                      {r.orgName ?? `#${r.orgId}`}
                    </Link>
                  ) : (
                    <span className="text-muted-foreground">Platform</span>
                  )}
                </TableCell>
                <TableCell className="whitespace-normal">
                  {r.summary}
                  {r.reason && <span className="block text-xs text-muted-foreground">Why: {r.reason}</span>}
                </TableCell>
              </TableRow>
            ))}
            {!rows.length && (
              <TableRow>
                <TableCell colSpan={4} className="text-muted-foreground">
                  Nothing yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Block>
    </Page>
  );
}
