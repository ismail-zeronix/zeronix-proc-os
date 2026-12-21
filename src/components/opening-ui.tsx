"use client";

import { DateField } from "@/components/date-field";
import { History, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { createOpeningInvoice } from "@/app/(app)/invoices/actions";
import { ContactPicker, type PickedContact } from "@/components/contacts/contact-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { dubaiToday } from "@/lib/dates";
import { errorText } from "@/lib/user-error";
import { termsWith, useLists } from "@/components/app/company-context";

/**
 * Go-live: enter each customer invoice still unpaid in Zoho (its number, date and what is still owed), one after the
 * other. The dialog stays open for the next one; `company` fixes the customer (on a customer page).
 */
export function OpeningInvoiceDialog({ company }: { company?: PickedContact }) {
  const router = useRouter();
  const lists = useLists();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const blank = { number: "", issueDate: "", termsDays: 30, total: "", customerRef: "" };
  const [f, setF] = useState(blank);
  const [co, setCo] = useState<PickedContact | null>(company ?? null);
  const total = Number(f.total.replace(/,/g, ""));
  const can = !!co && !!f.number.trim() && /^\d{4}-\d{2}-\d{2}$/.test(f.issueDate) && total > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setF(blank);
          setCo(company ?? null);
        }
      }}
    >
      <DialogTrigger
        render={
          <Button variant="outline" size="sm" title="Customer invoices still unpaid in your old system when you started here">
            <History /> Opening balance
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Unpaid invoice from your old system</DialogTitle>
          <DialogDescription>Enter what is still owed on it. Payments are then recorded here as usual. Not counted in sales or VAT.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="op-co">Customer</Label>
          <ContactPicker id="op-co" role="customer" value={co} onChange={setCo} locked={!!company} autoFocus />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="op-no">Old invoice no.</Label>
            <Input id="op-no" value={f.number} onChange={(e) => setF({ ...f, number: e.target.value })} maxLength={40} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="op-date">Invoice date</Label>
            <DateField id="op-date" max={dubaiToday()} value={f.issueDate} onChange={(e) => setF({ ...f, issueDate: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="op-terms">Credit terms</Label>
            <NativeSelect id="op-terms" value={String(f.termsDays)} onChange={(e) => setF({ ...f, termsDays: Number(e.target.value) })}>
              {termsWith(lists.terms, f.termsDays).map((t) => (
                <NativeSelectOption key={t} value={String(t)}>
                  {t === 0 ? "Cash" : `${t} days`}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="op-total">Still owed</Label>
            <Input id="op-total" inputMode="decimal" value={f.total} onChange={(e) => setF({ ...f, total: e.target.value })} />
          </div>
          <div className="col-span-2 grid gap-1.5">
            <Label htmlFor="op-ref">Their PO (optional)</Label>
            <Input id="op-ref" value={f.customerRef} onChange={(e) => setF({ ...f, customerRef: e.target.value })} maxLength={60} />
          </div>
        </div>
        <DialogFooter>
          <Button
            pending={pending}
            disabled={!can}
            onClick={() =>
              start(async () => {
                try {
                  await createOpeningInvoice({ companyId: co!.id, number: f.number.trim(), issueDate: f.issueDate, termsDays: f.termsDays, total, customerRef: f.customerRef });
                  toast.success(`${f.number} added. Enter the next one, or close.`);
                  // stay open for the next invoice of the same customer
                  setF({ ...blank, termsDays: f.termsDays });
                  router.refresh();
                } catch (e) {
                  toast.error(errorText(e));
                }
              })
            }
          >
            <Save /> Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
