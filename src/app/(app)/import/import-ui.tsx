"use client";

import { FileUp, Send, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useSave } from "@/components/app/use-save";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { KINDS, type ImportKind } from "@/lib/import-center/kinds";
import { UserError } from "@/lib/user-error";
import { postOpeningEntry, takeBackImport } from "./actions";

/** Picks a file and opens its check. A workbook with several lists asks which one. */
export function Upload({ kind, again }: { kind: ImportKind; /** Another file was started already. */ again?: boolean }) {
  const router = useRouter();
  const [pending, save] = useSave();
  const input = useRef<HTMLInputElement>(null);
  const [choice, setChoice] = useState<{ file: File; sheets: string[] } | null>(null);

  const send = (file: File, sheet = "") =>
    save(
      async () => {
        const form = new FormData();
        form.set("kind", kind);
        form.set("file", file);
        form.set("sheet", sheet);
        const res = await fetch("/api/import", { method: "POST", body: form });
        const r = (await res.json().catch(() => ({}))) as { id?: number; sheets?: string[]; error?: string };
        if (!res.ok) throw new UserError(r.error ?? "The file could not be read. Try again.");
        return r;
      },
      undefined,
      {
        after: (r) => {
          if (r.sheets) setChoice({ file, sheets: r.sheets });
          else if (r.id) {
            setChoice(null);
            router.push(`/import/${r.id}`);
          }
        },
      },
    );

  return (
    <>
      <input
        ref={input}
        type="file"
        accept=".xlsx,.csv,.txt,text/csv"
        className="sr-only"
        tabIndex={-1}
        aria-label={`File with ${KINDS[kind].label.toLowerCase()}`}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) send(file);
        }}
      />
      <Button variant="outline" size="sm" pending={pending} onClick={() => input.current?.click()}>
        <FileUp /> {again ? "Another file" : "Choose file"}
      </Button>
      <Dialog open={!!choice} onOpenChange={(o) => !o && setChoice(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Which sheet?</DialogTitle>
            <DialogDescription>{choice?.file.name} has more than one list.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            {choice?.sheets.map((s) => (
              <Button key={s} variant="outline" className="justify-start" pending={pending} onClick={() => send(choice.file, s)}>
                {s}
              </Button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function TakeBack({ id, label }: { id: number; label: string }) {
  const [pending, save] = useSave();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="ghost" size="xs" onClick={() => setOpen(true)}>
        <Undo2 /> Take back
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Take this import back?</AlertDialogTitle>
            <AlertDialogDescription>
              {label}: everything this file brought in goes again, and what it changed goes back to what it was. If something uses a part of it, nothing changes and you are told what.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction disabled={pending} onClick={() => save(() => takeBackImport(id), "Taken back", { after: () => setOpen(false) })}>
              Take back
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Books the opening balances: at once when all agrees, else after the differences are accepted. */
export function PostOpening({ off }: { off: number }) {
  const [pending, save] = useSave();
  const [accept, setAccept] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-3 border-t px-3 py-2">
      {off > 0 ? (
        <label className="flex min-w-0 flex-1 basis-72 items-start gap-2 text-sm">
          <Checkbox checked={accept} onCheckedChange={(v) => setAccept(v === true)} className="mt-0.5" />
          <span>
            Book it with {off === 1 ? "this difference" : `these ${off} differences`}. {off === 1 ? "It waits" : "They wait"} on Opening balance equity until somebody finds {off === 1 ? "it" : "them"}.
          </span>
        </label>
      ) : (
        <span className="flex-1 text-sm text-success-fg">Everything agrees.</span>
      )}
      <Button size="sm" pending={pending} disabled={off > 0 && !accept} onClick={() => save(() => postOpeningEntry(accept), (r) => `Opening balances booked in ${r.number}`)}>
        <Send /> Book opening balances
      </Button>
    </div>
  );
}
