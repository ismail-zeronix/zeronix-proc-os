"use client";

import { ArrowDown, ArrowUp, Check, Ellipsis, MessageSquarePlus, Paperclip, Plus, Trash2, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { KIND_LABEL, NEEDS_REASON, PICK_STATUSES, PRIORITIES, PRIORITY_LABEL, STATUS_LABEL, type Kind, type Priority, type Status } from "@/lib/strategy/model";
import { errorText } from "@/lib/user-error";
import { addComment, createItem, deleteStrategyFile, moveItem, removeItem, reviewItem, setItemStatus, updateItem } from "./actions";
import { useRun } from "./use-run";

export type Person = { id: number; name: string };
export type TemplateOption = { key: string; label: string; steps: string[]; enabled: boolean };

/** What the edit dialog needs of an item. */
export interface ItemForm {
  id: number;
  kind: Kind;
  title: string;
  description: string;
  category: string;
  priority: Priority;
  acceptance: string;
  /** The row's own owner (a subtask's null = the task's). */
  ownerId: number | null;
  coOwners: number[];
  contributors: number[];
  reviewerId: number | null;
  startDate: string | null;
  dueDate: string | null;
  notes: string;
}

/** Founders as toggle chips, for "also responsible" and "contributors". */
function PeoplePick({ id, label, people, value, onChange, exclude }: { id: string; label: string; people: Person[]; value: number[]; onChange: (v: number[]) => void; exclude?: number | null }) {
  const list = people.filter((p) => p.id !== exclude);
  if (!list.length) return null;
  return (
    <div className="grid gap-1.5" role="group" aria-labelledby={id}>
      <span id={id} className="text-sm font-medium">
        {label}
      </span>
      <div className="flex flex-wrap gap-1.5">
        {list.map((p) => {
          const on = value.includes(p.id);
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((x) => x !== p.id) : [...value, p.id])}
              className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            >
              {on && <Check className="mr-1 inline size-3" aria-hidden />}
              {p.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Add a plan, a task (under a plan) or a subtask (under a task), or edit one. Only the fields of that level are shown,
 * so a subtask is a name, a person, a deadline and notes.
 */
export function ItemDialog({
  trigger,
  kind,
  parentId,
  item,
  people,
  templates,
  taskOwnerName,
  defaultOwner,
}: {
  trigger: React.ReactElement;
  kind: Kind;
  parentId?: number | null;
  item?: ItemForm;
  people: Person[];
  templates: TemplateOption[];
  /** For a subtask: the name its "same as the task" owner shows. */
  taskOwnerName?: string;
  defaultOwner?: number | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { pending, run } = useRun();
  const from = () => ({
    title: item?.title ?? "",
    description: item?.description ?? "",
    category: item?.category ?? "",
    priority: item?.priority ?? ("normal" as Priority),
    acceptance: item?.acceptance ?? "",
    ownerId: item ? item.ownerId : kind === "subtask" ? null : (defaultOwner ?? null),
    coOwners: item?.coOwners ?? [],
    contributors: item?.contributors ?? [],
    reviewerId: item?.reviewerId ?? null,
    startDate: item?.startDate ?? "",
    dueDate: item?.dueDate ?? "",
    notes: item?.notes ?? "",
    withSteps: true,
  });
  const [f, setF] = useState(from());
  const template = templates.find((t) => t.key === f.category);
  const k = KIND_LABEL[kind].toLowerCase();
  const sub = kind === "plan" ? "tasks" : "subtasks";

  const save = () => {
    const body = {
      title: f.title,
      description: f.description,
      category: f.category,
      priority: f.priority,
      acceptance: f.acceptance,
      ownerId: f.ownerId,
      coOwners: f.coOwners,
      contributors: f.contributors,
      reviewerId: f.reviewerId,
      startDate: f.startDate ?? "",
      dueDate: f.dueDate ?? "",
      notes: f.notes,
    };
    run(
      async () => {
        if (item) await updateItem(item.id, body);
        else {
          const r = await createItem({ ...body, kind, parentId: parentId ?? null, template: f.withSteps && kind !== "subtask" ? f.category : "" });
          if (kind === "plan") router.push(`/strategy/plans/${r.id}`);
          else if (kind === "task") router.push(`/strategy/tasks/${r.id}`);
        }
      },
      item ? "Saved" : `${KIND_LABEL[kind]} added`,
      () => setOpen(false),
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setF(from());
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{item ? `Edit ${k}` : `Add ${k}`}</DialogTitle>
          <DialogDescription>
            {kind === "plan" ? "A goal for the year, with one founder responsible for it." : kind === "task" ? "A piece of work with a person responsible and a deadline." : "One step of the task."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <div className="grid gap-1.5">
            <Label htmlFor="si-title">{kind === "plan" ? "Plan name" : kind === "task" ? "Task" : "Subtask"}</Label>
            <Input id="si-title" autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={300} />
          </div>

          {kind !== "subtask" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="si-cat">Category</Label>
                <NativeSelect id="si-cat" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
                  <NativeSelectOption value="">None</NativeSelectOption>
                  {templates
                    .filter((t) => t.enabled || t.key === f.category)
                    .map((t) => (
                      <NativeSelectOption key={t.key} value={t.key}>
                        {t.label}
                      </NativeSelectOption>
                    ))}
                </NativeSelect>
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="si-prio">Priority</Label>
                <NativeSelect id="si-prio" value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Priority })}>
                  {PRIORITIES.map((p) => (
                    <NativeSelectOption key={p} value={p}>
                      {PRIORITY_LABEL[p]}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
            </div>
          )}
          {!item && kind !== "subtask" && template && template.steps.length > 0 && (
            <label className="flex items-start gap-2 text-sm">
              <Checkbox checked={f.withSteps} onCheckedChange={(c) => setF({ ...f, withSteps: !!c })} className="mt-0.5" />
              <span>
                Add the usual steps as {sub}: <span className="text-muted-foreground">{template.steps.join(" → ")}</span>
              </span>
            </label>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="si-owner">{kind === "plan" ? "Main responsible founder" : "Responsible"}</Label>
              <NativeSelect id="si-owner" value={f.ownerId ?? ""} onChange={(e) => setF({ ...f, ownerId: e.target.value ? Number(e.target.value) : null })}>
                <NativeSelectOption value="">{kind === "subtask" ? `Same as the task${taskOwnerName ? ` (${taskOwnerName})` : ""}` : "Nobody yet"}</NativeSelectOption>
                {people.map((p) => (
                  <NativeSelectOption key={p.id} value={p.id}>
                    {p.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="si-due">{kind === "plan" ? "Target completion date" : "Deadline"}</Label>
              <Input id="si-due" type="date" value={f.dueDate ?? ""} onChange={(e) => setF({ ...f, dueDate: e.target.value })} />
            </div>
          </div>

          {kind === "task" && <PeoplePick id="si-co" label="Also responsible (optional)" people={people} value={f.coOwners} onChange={(coOwners) => setF({ ...f, coOwners })} exclude={f.ownerId} />}

          {kind !== "subtask" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="si-start">Start date (optional)</Label>
                <Input id="si-start" type="date" value={f.startDate ?? ""} onChange={(e) => setF({ ...f, startDate: e.target.value })} />
              </div>
              {kind === "task" && (
                <div className="grid gap-1.5">
                  <Label htmlFor="si-rev" title="When set, 'done' waits until this person confirms it">
                    Reviewer confirms done (optional)
                  </Label>
                  <NativeSelect id="si-rev" value={f.reviewerId ?? ""} onChange={(e) => setF({ ...f, reviewerId: e.target.value ? Number(e.target.value) : null })}>
                    <NativeSelectOption value="">No review needed</NativeSelectOption>
                    {people.map((p) => (
                      <NativeSelectOption key={p.id} value={p.id}>
                        {p.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </div>
              )}
            </div>
          )}

          {kind === "task" && <PeoplePick id="si-contrib" label="Contributors, who help (optional)" people={people} value={f.contributors} onChange={(contributors) => setF({ ...f, contributors })} exclude={f.ownerId} />}

          {kind !== "subtask" && (
            <div className="grid gap-1.5">
              <Label htmlFor="si-desc">Description (optional)</Label>
              <Textarea id="si-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} className="min-h-14" />
            </div>
          )}
          {kind === "task" && (
            <div className="grid gap-1.5">
              <Label htmlFor="si-acc">Done means (optional)</Label>
              <Input id="si-acc" value={f.acceptance} onChange={(e) => setF({ ...f, acceptance: e.target.value })} placeholder="How we will know it is finished" />
            </div>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="si-notes">Notes (optional)</Label>
            <Textarea id="si-notes" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} className="min-h-14" />
          </div>
          <Button type="submit" pending={pending} disabled={!f.title.trim()}>
            {item ? "Save" : `Add ${k}`}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** The status of an item, as a menu. Blocked, on hold and cancelled ask why; done may wait for the reviewer. */
export function StatusMenu({ id, status, trigger }: { id: number; status: Status; trigger: React.ReactElement }) {
  const { pending, run } = useRun();
  const [ask, setAsk] = useState<Status | null>(null);
  const [reason, setReason] = useState("");
  const pick = (s: Status) => {
    if (NEEDS_REASON.includes(s)) {
      setReason("");
      setAsk(s);
    } else run(() => setItemStatus(id, s), "Saved");
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger disabled={pending} render={trigger} />
        <DropdownMenuContent align="start" className="w-44">
          <DropdownMenuLabel>Set status</DropdownMenuLabel>
          {PICK_STATUSES.map((s) => (
            <DropdownMenuItem key={s} disabled={s === status} onClick={() => pick(s)}>
              {STATUS_LABEL[s]}
              {s === status ? " ✓" : ""}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={ask != null} onOpenChange={(o) => !o && setAsk(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{ask ? `${STATUS_LABEL[ask]}: why?` : ""}</DialogTitle>
            <DialogDescription>One line, so the other founders know.</DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (ask) run(() => setItemStatus(id, ask, reason), "Saved", () => setAsk(null));
            }}
          >
            <Textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-16" maxLength={1000} aria-label="Reason" />
            <Button type="submit" pending={pending} disabled={!reason.trim()}>
              Save
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Tick work done (or open again) straight from a list row. With a reviewer, ticking sends it for review. */
export function DoneBox({ id, status, label, reviewer }: { id: number; status: Status; label: string; reviewer?: boolean }) {
  const { pending, run } = useRun();
  const done = status === "done" || status === "review";
  return (
    <Checkbox
      checked={done}
      disabled={pending || status === "cancelled" || status === "deferred"}
      aria-label={done ? `Open ${label} again` : `Mark ${label} done`}
      title={status === "review" ? "Waiting for review" : undefined}
      onCheckedChange={(c) => run(() => setItemStatus(id, c ? "done" : "in_progress"), c ? (reviewer ? "Sent for review" : "Done") : "Opened again")}
    />
  );
}

/** For the reviewer: confirm the work is done, or send it back with what is missing. */
export function ReviewButtons({ id }: { id: number }) {
  const { pending, run } = useRun();
  const [back, setBack] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <span className="flex flex-wrap gap-2">
      <Button size="sm" pending={pending} onClick={() => run(() => reviewItem(id, true), "Confirmed done")}>
        <Check /> Confirm done
      </Button>
      <Button size="sm" variant="outline" onClick={() => (setReason(""), setBack(true))}>
        <Undo2 /> Send back
      </Button>
      <Dialog open={back} onOpenChange={setBack}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>What is missing?</DialogTitle>
            <DialogDescription>It goes back to in progress with this note.</DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => reviewItem(id, false, reason), "Sent back", () => setBack(false));
            }}
          >
            <Textarea autoFocus value={reason} onChange={(e) => setReason(e.target.value)} className="min-h-16" maxLength={1000} aria-label="What is missing" />
            <Button type="submit" pending={pending} disabled={!reason.trim()}>
              Send back
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </span>
  );
}

/** Add a subtask by typing its name and pressing Enter; details can be added after. */
export function QuickSubtask({ taskId }: { taskId: number }) {
  const { pending, run } = useRun();
  const [title, setTitle] = useState("");
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (title.trim()) run(() => createItem({ kind: "subtask", parentId: taskId, title }), undefined, () => setTitle(""));
      }}
    >
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a subtask and press Enter" aria-label="New subtask" maxLength={300} />
      <Button type="submit" variant="outline" pending={pending} disabled={!title.trim()}>
        <Plus /> Add
      </Button>
    </form>
  );
}

/** Move up / down among its siblings, and remove (archived with its history, never deleted). */
export function ItemMoreMenu({ id, title, kind, first, last, afterRemove }: { id: number; title: string; kind: Kind; first?: boolean; last?: boolean; afterRemove?: string }) {
  const router = useRouter();
  const { pending, run } = useRun();
  const [confirm, setConfirm] = useState(false);
  const below = kind === "plan" ? " and its tasks" : kind === "task" ? " and its subtasks" : "";
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`More for ${title}`} pending={pending} />}>
          <Ellipsis />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-44">
          {first !== undefined && (
            <>
              <DropdownMenuItem disabled={first} onClick={() => run(() => moveItem(id, "up"))}>
                <ArrowUp /> Move up
              </DropdownMenuItem>
              <DropdownMenuItem disabled={last} onClick={() => run(() => moveItem(id, "down"))}>
                <ArrowDown /> Move down
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem variant="destructive" onClick={() => setConfirm(true)}>
            <Trash2 /> Remove
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove “{title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              It{below} leave the pages and the counts. Nothing is deleted: the history stays. For work that was simply dropped, set it to Cancelled instead, so the reason is kept.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction variant="destructive" onClick={() => run(() => removeItem(id), "Removed", () => afterRemove && router.replace(afterRemove))}>
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** A comment or update on the item. */
export function CommentBox({ id }: { id: number }) {
  const { pending, run } = useRun();
  const [body, setBody] = useState("");
  return (
    <form
      className="flex items-start gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addComment(id, body), "Comment added", () => setBody(""));
      }}
    >
      <Textarea value={body} onChange={(e) => setBody(e.target.value)} placeholder="Add a comment or an update" className="min-h-9 flex-1" aria-label="Comment" maxLength={4000} />
      <Button type="submit" size="sm" variant="outline" pending={pending} disabled={!body.trim()}>
        <MessageSquarePlus /> Add
      </Button>
    </form>
  );
}

/** Upload attachments or completion evidence (PDF, images, Office files; 20 MB each). */
export function UploadButton({ itemId, kind, label }: { itemId: number; kind: "file" | "evidence"; label: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const send = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const body = new FormData();
      body.set("itemId", String(itemId));
      body.set("kind", kind);
      for (const f of Array.from(files)) body.append("file", f);
      const res = await fetch("/api/strategy/files", { method: "POST", body });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "The upload did not go through.");
      toast.success(files.length === 1 ? "Uploaded" : `${files.length} files uploaded`);
      router.refresh();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };
  return (
    <>
      <input ref={input} type="file" multiple hidden onChange={(e) => send(e.target.files)} />
      <Button size="sm" variant="outline" pending={busy} onClick={() => input.current?.click()}>
        <Paperclip /> {label}
      </Button>
    </>
  );
}

export function DeleteFileButton({ id, name }: { id: number; name: string }) {
  const { pending, run } = useRun();
  return (
    <Button size="icon-sm" variant="ghost" className="text-muted-foreground" aria-label={`Delete ${name}`} pending={pending} onClick={() => confirm(`Delete ${name}?`) && run(() => deleteStrategyFile(id), "Deleted")}>
      <Trash2 />
    </Button>
  );
}
