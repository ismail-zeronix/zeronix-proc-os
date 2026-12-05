"use client";

import { Keyboard } from "lucide-react";
import { useEffect, useState } from "react";
import { Kbd } from "@/components/item-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** The keyboard shortcuts of a document form, in a small window. */
export function ShortcutsButton({ list }: { list: [string[], string][] }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === "?" && !(t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName)))) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)" onClick={() => setOpen(true)}>
        <Keyboard />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription>Work through a document without the mouse.</DialogDescription>
          </DialogHeader>
          <ul className="grid gap-1.5 text-sm">
            {list.map(([keys, what]) => (
              <li key={what} className="flex items-center justify-between gap-3">
                <span>{what}</span>
                <span className="flex shrink-0 items-center gap-1">
                  {keys.map((k, i) => (
                    <span key={k} className="flex items-center gap-1">
                      {i > 0 && <span className="text-xs text-muted-foreground">+</span>}
                      <Kbd>{k}</Kbd>
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">In the item list: ↑ ↓ to move, Enter to pick, Shift+Enter to pick and add another, Alt+N for a new item.</p>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Is a window (dialog) open over the page? Page shortcuts wait while one is. */
export const dialogOpen = () => !!document.querySelector('[data-slot="dialog-content"], [role="alertdialog"]');

