"use client";

import { useState } from "react";
import { twinOf } from "@/app/(app)/accounts/twin-actions";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";

/**
 * Before a new invoice or receipt is saved: looks for one that seems to be the same and asks. `clear(...)` answers true
 * when the form may go on (nothing alike, or the person says it is another one); render `dialog` in the form.
 */
export function useTwinCheck(kind: "invoice" | "receipt") {
  const [ask, setAsk] = useState<{ text: string; done: (go: boolean) => void } | null>(null);
  const clear = async (p: { companyId: number; amount: number; date: string }): Promise<boolean> => {
    // a warning only: if the look-up itself fails, saving goes on and says what is wrong
    const text = await twinOf({ kind, ...p }).catch(() => null);
    if (!text) return true;
    return new Promise<boolean>((done) => setAsk({ text, done }));
  };
  const answer = (go: boolean) => {
    ask?.done(go);
    setAsk(null);
  };
  const dialog = (
    <AlertDialog open={!!ask} onOpenChange={(o) => !o && answer(false)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{kind === "invoice" ? "Is this invoice already made?" : "Is this payment already entered?"}</AlertDialogTitle>
          <AlertDialogDescription>{ask?.text} Save this one only if it is a different {kind === "invoice" ? "sale" : "payment"}.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Go back</AlertDialogCancel>
          <AlertDialogAction onClick={() => answer(true)}>Save it, it is different</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { clear, dialog };
}
