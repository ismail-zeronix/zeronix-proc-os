"use client";

import { FileText, ListChecks, MonitorCog, PanelRight, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { saveTransactionSettings, type TransactionSettings } from "@/app/(app)/accounts/settings-actions";
import { SettingsButtons, SettingsCard, SettingsHead } from "@/components/settings-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { DOC_EDITOR_DEFAULTS, type DocEditorSettings } from "@/lib/doc-editor-settings";
import { DEFAULT_INVOICE_NOTES, DEFAULT_INVOICE_TERMS, termLines } from "@/lib/invoicing";
import { errorText } from "@/lib/user-error";

function Toggle({ label, hint, value, onChange }: { label: string; hint: string; value: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className="flex items-start gap-3">
      <Switch id={id} className="mt-0.5" checked={value} onCheckedChange={onChange} aria-describedby={`${id}-hint`} />
      <div className="grid gap-0.5">
        <Label htmlFor={id}>{label}</Label>
        <span id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </span>
      </div>
    </div>
  );
}

/**
 * Accounts › Settings › Transactions: how the one screen for quotes, sales orders, invoices and bills works, and what a
 * new invoice prints. Nothing is saved until Save changes. `trader`: the company sells goods from Items. `salesLinks`:
 * the person may open the Sales settings.
 */
export function TransactionsForm({ initial, trader, salesLinks }: { initial: TransactionSettings; trader: boolean; salesLinks: boolean }) {
  const router = useRouter();
  const [f, setF] = useState(initial);
  const [pending, start] = useTransition();
  const e = f.editor;
  const set = (p: Partial<DocEditorSettings>) => setF({ ...f, editor: { ...e, ...p } });
  const changed = JSON.stringify(f) !== JSON.stringify(initial);
  const terms = termLines(f.invoice_terms).length;
  return (
    <form
      className="grid gap-3"
      onSubmit={(ev) => {
        ev.preventDefault();
        start(async () => {
          try {
            await saveTransactionSettings(f);
            toast.success("Saved");
            router.refresh();
          } catch (err) {
            toast.error(errorText(err));
          }
        });
      }}
    >
      <SettingsHead title="Transactions" hint="How quotes, sales orders, invoices and bills are typed, for everyone.">
        <SettingsButtons pending={pending} changed={changed} onReset={() => setF({ editor: DOC_EDITOR_DEFAULTS, itemsOnly: false, invoice_notes: DEFAULT_INVOICE_NOTES, invoice_terms: DEFAULT_INVOICE_TERMS })} />
      </SettingsHead>

      <SettingsCard icon={MonitorCog} title="While typing" columns>
        <Toggle label="Auto save" hint="Keeps what is typed as a draft. A draft has no number and posts nothing." value={e.autoSave} onChange={(autoSave) => set({ autoSave })} />
        <Toggle label="Ask before leaving" hint="Yes or No when someone changes tab, goes back or opens another page." value={e.askLeave} onChange={(askLeave) => set({ askLeave })} />
      </SettingsCard>

      <SettingsCard icon={ListChecks} title="Item lines" columns>
        <Toggle label="Discount column" hint="Shows Disc %. The price after the discount is what is saved and posted." value={e.discount} onChange={(discount) => set({ discount })} />
        <Toggle label="Cost under each line" hint="Stock and estimated cost, for people who may see costs." value={e.costs} onChange={(costs) => set({ costs })} />
        {trader && <Toggle label="Invoice lines from Items only" hint="No typed products on an invoice. Project invoices may still add typed services." value={f.itemsOnly} onChange={(itemsOnly) => setF({ ...f, itemsOnly })} />}
        <p className="text-xs text-muted-foreground md:col-span-2">Each person can still choose their own columns on the screen itself.</p>
      </SettingsCard>

      <SettingsCard icon={PanelRight} title="Boxes on the screen" columns>
        <Toggle label="Customer balance" hint="What the customer owes, their credit limit and advances." value={e.balance} onChange={(balance) => set({ balance })} />
        <Toggle label="Profit" hint="Profit and margin, for people who may see costs. Never printed." value={e.profit} onChange={(profit) => set({ profit })} />
        <Toggle label="Document checks" hint="The list of what is missing or looks wrong." value={e.checks} onChange={(checks) => set({ checks })} />
      </SettingsCard>

      <SettingsCard icon={SlidersHorizontal} title="Defaults" columns>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="tx-kind">New invoice is for</Label>
          <NativeSelect id="tx-kind" className="w-full" value={e.invoiceKind} onChange={(ev) => set({ invoiceKind: ev.target.value === "project" ? "project" : "product" })}>
            <NativeSelectOption value="product">Product sale</NativeSelectOption>
            <NativeSelectOption value="project">Project</NativeSelectOption>
          </NativeSelect>
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="tx-margin">Warn when the margin is under (%)</Label>
          <Input id="tx-margin" type="number" min={0} max={90} step="0.5" required value={Number.isNaN(e.targetMargin) ? "" : e.targetMargin} onChange={(ev) => set({ targetMargin: ev.target.valueAsNumber })} />
          <span className="text-xs text-muted-foreground">0 = no warning. It never stops a sale.</span>
        </div>
        {salesLinks && (
          <p className="text-xs text-muted-foreground md:col-span-2">
            Payment terms are in{" "}
            <Link href="/sales/settings/terms" className="underline">
              Sales › Credit terms
            </Link>
            . Quote validity, VAT, margin and terms are in{" "}
            <Link href="/sales/settings/quotes" className="underline">
              Sales › Quote defaults
            </Link>
            .
          </p>
        )}
      </SettingsCard>

      <SettingsCard icon={FileText} title="Invoice note and terms" columns>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="inv-notes">Note to the customer</Label>
          <Textarea id="inv-notes" rows={3} maxLength={1000} value={f.invoice_notes} onChange={(ev) => setF({ ...f, invoice_notes: ev.target.value })} placeholder="e.g. Thank you for your business." />
          <span className="text-xs text-muted-foreground">New invoices start with this text. Issued invoices keep what they printed.</span>
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor="inv-terms">Terms and conditions, one per line</Label>
          <Textarea id="inv-terms" rows={6} maxLength={4000} value={f.invoice_terms} onChange={(ev) => setF({ ...f, invoice_terms: ev.target.value })} />
          <span className="text-xs text-muted-foreground">
            {terms} term{terms === 1 ? "" : "s"}, printed numbered under the totals.
          </span>
        </div>
      </SettingsCard>
    </form>
  );
}
