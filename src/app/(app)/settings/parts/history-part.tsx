import { count, desc, eq, or, sql, and, type SQL } from "drizzle-orm";
import { Block, DENSE } from "@/components/app/page";
import { PhoneList, PhoneRow } from "@/components/app/phone-list";
import { ListSearch } from "@/components/list-search";
import { PAGE_SIZE, Pager, pageParam } from "@/components/pager";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { db, schema } from "@/db";
import { likeOf, param } from "@/lib/list-params";

const A = schema.auditLog;
const U = schema.users;
const at = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });

/** Who changed what, newest first: documents, money, people and settings. Nobody can change or remove a line. */
export async function HistoryPart({ query }: { query: Record<string, string | string[] | undefined> }) {
  const q = param(query.q)?.trim() ?? "";
  const page = pageParam(query.page);
  const like = likeOf(q);
  const where: SQL | undefined = and(sql`${A.summary} <> ''`, q ? or(sql`${A.summary} ILIKE ${like}`, sql`${U.name} ILIKE ${like}`) : undefined);
  const [rows, [{ n }]] = await Promise.all([
    db
      .select({ id: A.id, at: A.at, summary: A.summary, who: U.name })
      .from(A)
      .leftJoin(U, eq(U.id, A.userId))
      .where(where)
      .orderBy(desc(A.at), desc(A.id))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(A).leftJoin(U, eq(U.id, A.userId)).where(where),
  ]);
  return (
    <div className="grid gap-3">
      <ListSearch placeholder="Find a person, a number, a word" />
      <Block flush>
        {rows.length ? (
          <>
            <PhoneList>
              {rows.map((r) => (
                <PhoneRow key={r.id} title={<span className="whitespace-normal">{r.summary}</span>} hint={r.who ?? "The app"} side={at(r.at)} />
              ))}
            </PhoneList>
            <Table className={`max-md:hidden ${DENSE}`}>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-40">When</TableHead>
                  <TableHead className="w-44">Who</TableHead>
                  <TableHead>What</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="text-muted-foreground tabular-nums">{at(r.at)}</TableCell>
                    <TableCell>{r.who ?? "The app"}</TableCell>
                    <TableCell className="whitespace-normal text-heading">{r.summary}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </>
        ) : (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">{q ? `Nothing found for “${q}”.` : "Nothing has been changed yet."}</p>
        )}
      </Block>
      <Pager path="/settings/history" params={query} page={page} total={n} />
    </div>
  );
}
