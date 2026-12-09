"use client";

import { Ban, Undo2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { requestChange } from "@/app/(app)/accounts/change-actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { voidNote, type DocType } from "@/lib/doc-edit-rules";
import { errorText } from "@/lib/user-error";

/** For someone who may not void: asks the admins to, with the reason (a change request). */
export function AskVoidButton({ docType, docId, number, compact = false }: { docType: DocType; docId: number; number: string; /** An icon button, for list rows. */ compact?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState("");
  const [pending, start] = useTransition();
  const verb = docType === "invoice" ? "cancel" : "void";
  const send = () =>
    start(async () => {
      try {
        await requestChange({ docType, docId, note: voidNote(docType, why) });
        toast.success("Sent to the admins");
        setOpen(false);
        router.refresh();
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) setWhy("");
        setOpen(o);
      }}
    >
      <DialogTrigger render={compact ? <Button variant="ghost" size="icon-sm" aria-label={`Ask to ${verb} ${number}`} title={`Ask an admin to ${verb} it`} /> : <Button variant="outline" size="sm" />}>
        {compact ? <Undo2 /> : <Ban />}
        {!compact && ` Ask to ${verb}`}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            Ask to {verb} {number}
          </DialogTitle>
          <DialogDescription>An admin has to approve it. Nothing changes until then, and you hear back either way.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="av-why">Why</Label>
          <Input id="av-why" value={why} onChange={(e) => setWhy(e.target.value)} maxLength={300} />
        </div>
        <DialogFooter>
          <Button data-dialog-save pending={pending} disabled={why.trim().length < 3} onClick={send}>
            Send request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
