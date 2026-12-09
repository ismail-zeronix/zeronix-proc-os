"use client";

import { Save } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Asked when a changed document is saved: the reason, kept in its History. `quick`: usual reasons, one click each. */
export function WhyDialog({ open, onOpenChange, title, text, first = "", quick, pending, onSave }: { open: boolean; onOpenChange: (o: boolean) => void; title: string; text: string; /** What the box starts with. */ first?: string; quick?: readonly string[]; pending: boolean; onSave: (why: string) => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <WhyBody title={title} text={text} first={first} quick={quick} pending={pending} onSave={onSave} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function WhyBody({ title, text, first, quick = [], pending, onSave, onCancel }: { title: string; text: string; first: string; quick?: readonly string[]; pending: boolean; onSave: (why: string) => void; onCancel: () => void }) {
  const [why, setWhy] = useState(first);
  const ok = why.trim().length >= 3;
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        // the page under the dialog may be a form too
        e.stopPropagation();
        if (ok && !pending) onSave(why.trim());
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{text}</DialogDescription>
      </DialogHeader>
      <div className="grid gap-1.5">
        <Label htmlFor="why">Why is it changed?</Label>
        <Input id="why" autoFocus data-no-dirty value={why} onChange={(e) => setWhy(e.target.value)} maxLength={300} placeholder="e.g. Wrong unit price on line 2" autoComplete="off" />
        {quick.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {quick.map((q) => (
              <Button key={q} type="button" size="xs" variant="outline" aria-pressed={why === q} disabled={pending} onClick={() => setWhy(q)}>
                {q}
              </Button>
            ))}
          </div>
        )}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" disabled={pending} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" pending={pending} disabled={!ok}>
          <Save /> Save changes
        </Button>
      </DialogFooter>
    </form>
  );
}
