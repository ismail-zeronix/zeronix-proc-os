import { FileText } from "lucide-react";
import { sizeLabel } from "@/lib/file-folders";
import type { EventRow, FileRow } from "@/lib/strategy/data";
import { CommentBox, DeleteFileButton, UploadButton } from "./item-forms";
import { Section } from "./strategy-ui";

/** Shared parts of the plan and task pages. Server components. */

const when = (d: Date) => d.toLocaleString("en-GB", { timeZone: "Asia/Dubai", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/** Label / value pairs in two columns on a wide screen. */
export function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[auto_1fr_auto_1fr]">
      {rows.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="min-w-0 break-words">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function FileList({ files }: { files: FileRow[] }) {
  return (
    <ul className="divide-y text-sm">
      {files.map((f) => (
        <li key={f.id} className="flex items-center gap-2 py-1">
          <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <a href={`/api/strategy/files/${f.id}`} target="_blank" rel="noopener" className="min-w-0 flex-1 truncate hover:underline">
            {f.name}
          </a>
          <span className="hidden text-xs text-muted-foreground sm:inline">
            {sizeLabel(f.size)} · {f.uploadedBy ?? "Former user"}
          </span>
          <DeleteFileButton id={f.id} name={f.name} />
        </li>
      ))}
    </ul>
  );
}

/** Attachments, and (for tasks) the completion evidence. */
export function FilesSection({ itemId, files, evidence }: { itemId: number; files: FileRow[]; evidence: boolean }) {
  const proof = files.filter((f) => f.kind === "evidence");
  const other = files.filter((f) => f.kind !== "evidence");
  return (
    <>
      {evidence && (
        <Section title="Completion evidence" hint="Proof the work is done: a signed document, a screenshot, a report" action={<UploadButton itemId={itemId} kind="evidence" label="Add evidence" />}>
          {proof.length ? <FileList files={proof} /> : <p className="text-sm text-muted-foreground">None yet.</p>}
        </Section>
      )}
      <Section title="Attachments" action={<UploadButton itemId={itemId} kind="file" label="Attach" />}>
        {other.length ? <FileList files={other} /> : <p className="text-sm text-muted-foreground">No files.</p>}
      </Section>
    </>
  );
}

/** Comments first, with the box to add one; the full history (assignments, status changes) folded below. */
export function Activity({ itemId, events }: { itemId: number; events: EventRow[] }) {
  const comments = events.filter((e) => e.kind === "comment");
  const rest = events.filter((e) => e.kind !== "comment");
  return (
    <Section title="Comments" hint={comments.length ? String(comments.length) : undefined}>
      <CommentBox id={itemId} />
      {comments.length > 0 && (
        <ul className="grid gap-2 text-sm">
          {comments.map((c) => (
            <li key={c.id} className="grid gap-0.5 rounded-lg bg-muted/50 px-3 py-2">
              <span className="text-xs text-muted-foreground">
                {c.userName ?? "Former user"} · {when(c.at)}
              </span>
              <span className="whitespace-pre-wrap">{c.body}</span>
            </li>
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">History ({rest.length})</summary>
          <ul className="mt-2 grid gap-1">
            {rest.map((e) => (
              <li key={e.id} className="flex flex-wrap gap-x-2 text-xs">
                <span className="text-muted-foreground tabular-nums">{when(e.at)}</span>
                <span className="font-medium">{e.userName ?? "Former user"}</span>
                <span className="min-w-0 break-words">{e.body}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}

/** Multi-line notes as written. */
export function Notes({ text }: { text: string }) {
  if (!text.trim()) return null;
  return <p className="text-sm whitespace-pre-wrap">{text}</p>;
}
