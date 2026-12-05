"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { errorText } from "@/lib/user-error";
import { setInvoiceItemsOnly, setNegativeStock } from "../actions";

const OPTIONS = [
  { key: "allow", label: "Allow", hint: "The invoice goes out and stock goes below zero; its cost is posted when the supplier bill comes in (good for back-to-back sales)." },
  { key: "block", label: "Block", hint: "The invoice cannot be issued until enough stock has come in on a bill or the opening count." },
] as const;

/** Allow or block an invoice that sells more than is in stock. Only an accountant changes it. */
export function StockPolicy({ value, canChange }: { value: "allow" | "block"; canChange: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="grid gap-2" role="radiogroup" aria-label="Selling more than is in stock">
      {OPTIONS.map((o) => (
        <label key={o.key} className="flex items-start gap-2 text-sm aria-disabled:opacity-60" aria-disabled={!canChange || pending}>
          <input
            type="radio"
            name="negative-stock"
            className="mt-1"
            checked={value === o.key}
            disabled={!canChange || pending}
            onChange={() =>
              start(async () => {
                try {
                  await setNegativeStock(o.key);
                  toast.success("Saved");
                  router.refresh();
                } catch (e) {
                  toast.error(errorText(e));
                }
              })
            }
          />
          <span className="grid leading-tight">
            {o.label}
            <span className="text-xs text-muted-foreground">{o.hint}</span>
          </span>
        </label>
      ))}
      {!canChange && <p className="text-xs text-muted-foreground">Only an accountant can change this.</p>}
    </div>
  );
}

/** Invoice lines from Items only (on) or typed lines allowed too (off). Only an accountant changes it. */
export function ItemsOnlySwitch({ value, canChange }: { value: boolean; canChange: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className="flex items-start gap-2 text-sm aria-disabled:opacity-60" aria-disabled={!canChange || pending}>
      <input
        type="checkbox"
        className="mt-1"
        checked={value}
        disabled={!canChange || pending}
        onChange={(e) => {
          const on = e.target.checked;
          start(async () => {
            try {
              await setInvoiceItemsOnly(on);
              toast.success("Saved");
              router.refresh();
            } catch (err) {
              toast.error(errorText(err));
            }
          });
        }}
      />
      <span className="grid leading-tight">
        Invoice lines from Items only
        <span className="text-xs text-muted-foreground">A product sale&apos;s lines are picked from Items, never typed, so stock and sales by item stay complete. A project&apos;s invoice may still add typed service lines (installation, labour). &ldquo;+ New item&rdquo; is offered on an invoice only when selling more than is in stock is allowed.</span>
      </span>
    </label>
  );
}
