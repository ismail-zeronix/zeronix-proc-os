"use client";

import { PackageMinus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { SettingsButtons, SettingsCard, SettingsHead } from "@/components/settings-card";
import { errorText } from "@/lib/user-error";
import { setNegativeStock } from "../../stock-actions";

const OPTIONS = [
  { key: "allow", label: "Allow", hint: "The invoice goes out and stock goes below zero. Its cost is posted when the supplier bill comes in (good when you sell before you buy)." },
  { key: "block", label: "Block", hint: "The invoice cannot be issued until enough stock has come in on a bill or the opening count." },
] as const;

/** The top of the Stock settings page, with the one choice it saves: whether an invoice may sell more than is in stock. */
export function StockPolicy({ value }: { value: "allow" | "block" }) {
  const router = useRouter();
  const [v, setV] = useState(value);
  const [pending, start] = useTransition();
  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          try {
            await setNegativeStock(v);
            toast.success("Saved");
            router.refresh();
          } catch (err) {
            toast.error(errorText(err));
          }
        });
      }}
    >
      <SettingsHead title="Stock" hint="When stock starts to count, and selling more than you have.">
        <SettingsButtons pending={pending} changed={v !== value} onReset={() => setV("allow")} />
      </SettingsHead>
      <SettingsCard icon={PackageMinus} title="Selling more than is in stock" columns>
        {OPTIONS.map((o) => (
          <label key={o.key} className="flex items-start gap-2 text-sm">
            <input type="radio" name="negative-stock" className="mt-1" checked={v === o.key} disabled={pending} onChange={() => setV(o.key)} />
            <span className="grid leading-tight">
              {o.label}
              <span className="text-xs text-muted-foreground">{o.hint}</span>
            </span>
          </label>
        ))}
      </SettingsCard>
    </form>
  );
}
