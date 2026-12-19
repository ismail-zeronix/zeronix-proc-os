"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { addCompanyNote, addPerson, deleteCompany, deletePerson, updatePerson } from "@/app/(app)/crm/actions";
import { MentionTextarea, useMentionPeople, useMentions } from "@/components/mention-textarea";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { errorText } from "@/lib/user-error";

/** What hangs on a contact besides its documents: the people there, the notes, and deleting it. */

function useRun() {
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<unknown>, ok: string, after?: () => void) =>
    start(async () => {
      try {
        await fn();
        toast.success(ok);
        after?.();
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return [pending, run] as const;
}

interface PersonData {
  id?: number;
  name: string;
  jobTitle: string;
  email: string;
  phone: string;
  whatsapp: string;
  isDecisionMaker: boolean;
}

const blank: PersonData = { name: "", jobTitle: "", email: "", phone: "", whatsapp: "", isDecisionMaker: false };

/** Adds a person at this contact, or edits one when `person` is given. */
export function PersonDialog({ contactId, person, trigger }: { contactId: number; person?: PersonData; trigger: React.ReactElement }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState<PersonData>(person ?? blank);
  const [pending, run] = useRun();
  const field = (k: "name" | "jobTitle" | "email" | "phone" | "whatsapp", label: string, type?: string) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`ct-${k}`}>{label}</Label>
      <Input id={`ct-${k}`} type={type} autoFocus={k === "name"} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </div>
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setF(person ?? blank);
      }}
    >
      <DialogTrigger render={trigger} />
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{person ? "Edit person" : "Add person"}</DialogTitle>
          <DialogDescription>Someone there we talk to.</DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const d = { name: f.name, jobTitle: f.jobTitle, email: f.email, phone: f.phone, whatsapp: f.whatsapp, isDecisionMaker: f.isDecisionMaker };
            run(() => (person?.id ? updatePerson(person.id, d) : addPerson(contactId, d)), person ? "Person updated" : "Person added", () => setOpen(false));
          }}
        >
          {field("name", "Name")}
          <div className="grid gap-3 sm:grid-cols-2">
            {field("jobTitle", "Job title")}
            {field("email", "Email", "email")}
            {field("phone", "Phone", "tel")}
            {field("whatsapp", "WhatsApp (if different)", "tel")}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={f.isDecisionMaker} onCheckedChange={(v) => setF({ ...f, isDecisionMaker: !!v })} /> Decision maker
          </label>
          <Button type="submit" pending={pending} disabled={!f.name.trim()}>
            {person ? "Save" : "Add person"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeletePersonButton({ id, name }: { id: number; name: string }) {
  const [pending, run] = useRun();
  return (
    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${name}`} title="Remove" pending={pending} onClick={() => confirm(`Remove ${name}?`) && run(() => deletePerson(id), "Person removed")}>
      <Trash2 />
    </Button>
  );
}

export function DeleteContactButton({ id, name, deals, back }: { id: number; name: string; deals: number; /** The list it was opened from. */ back: string }) {
  const router = useRouter();
  const [pending, run] = useRun();
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      className="text-destructive"
      aria-label={`Delete ${name}`}
      title="Delete this contact"
      pending={pending}
      onClick={() => confirm(`Delete ${name}${deals ? ` and its ${deals} deal(s)` : ""}, with all people and notes? This cannot be undone.`) && run(() => deleteCompany(id), "Contact deleted", () => router.replace(back))}
    >
      <Trash2 />
    </Button>
  );
}

/** A note about the contact; "@" mentions a teammate, who gets a card for it in their chat Activity. */
export function ContactNoteForm({ contactId }: { contactId: number }) {
  const [text, setText] = useState("");
  const [pending, run] = useRun();
  const mentions = useMentions(`company:${contactId}`);
  const team = useMentionPeople(undefined);
  return (
    <form
      className="grid gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addCompanyNote(contactId, mentions.toTokens(text)), "Note added", () => {
          setText("");
          mentions.reset();
        });
      }}
    >
      <MentionTextarea
        mentions={mentions}
        people={team.people}
        placement="below"
        rows={2}
        value={text}
        onChange={setText}
        placeholder="Write a note… (@ to mention a teammate)"
        aria-label="Note"
        className="field-sizing-content min-h-16 w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30"
      />
      <Button type="submit" size="sm" className="w-fit" pending={pending} disabled={!text.trim()}>
        Add note
      </Button>
    </form>
  );
}
