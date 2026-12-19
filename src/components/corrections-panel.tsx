import { listCorrections, type CorrectedDoc } from "@/lib/corrections";

const at = (d: Date) => d.toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });

/** Every time a saved document (or a payment on it) was corrected: who, when, why, and what it said before. Nothing to show, no box. */
export async function CorrectionsPanel({ docs }: { docs: { docType: CorrectedDoc; docId: number; /** Named when it is not the document of the page. */ number?: string }[] }) {
  const rows = (await Promise.all(docs.map(async (d) => (await listCorrections(d.docType, d.docId)).map((r) => ({ ...r, number: d.number }))))).flat().sort((a, b) => b.at.getTime() - a.at.getTime());
  if (!rows.length) return null;
  return (
    <section className="overflow-hidden rounded-xl border bg-card">
      <h2 className="border-b px-3 py-1.5 text-sm font-medium">Corrections</h2>
      <ul className="divide-y text-xs">
        {rows.map((r) => (
          <li key={r.id} className="grid gap-1 px-3 py-2">
            <div className="font-medium">
              {r.number ? `${r.number}: ` : ""}
              {r.reason}
            </div>
            <ul className="grid gap-0.5 text-muted-foreground">
              {r.changes.map((c, i) => (
                <li key={i} className="break-words">
                  {c}
                </li>
              ))}
            </ul>
            <div className="text-muted-foreground">
              {at(r.at)}
              {r.by ? ` · ${r.by}` : ""}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
