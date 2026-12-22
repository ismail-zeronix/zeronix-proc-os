"use client";

import { Power, PowerOff } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { useSelection } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { errorText } from "@/lib/user-error";
import { setItemsActive } from "./actions";

/** The Items list's bulk bar: switch the ticked items off (no longer offered on new lines) or back on. */
export function ItemBulkActions() {
  const { ids, clear } = useSelection();
  const [pending, start] = useTransition();
  const run = (active: boolean) =>
    start(async () => {
      try {
        const { done } = await setItemsActive(ids, active);
        toast.success(done ? `${done} ${done === 1 ? "item" : "items"} switched ${active ? "on" : "off"}` : `They were already ${active ? "on" : "off"}`);
        clear();
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return (
    <>
      <Button variant="outline" size="sm" disabled={pending} onClick={() => run(false)} title="They stay on old documents but are no longer offered on new lines">
        <PowerOff /> Switch off
      </Button>
      <Button variant="outline" size="sm" disabled={pending} onClick={() => run(true)}>
        <Power /> Switch on
      </Button>
    </>
  );
}
