"use client";

import { FolderPlus, Save } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CustomerPicker, type PickedCustomer } from "@/components/party-pickers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { errorText } from "@/lib/user-error";
import { createProjectFromAccounts } from "../project-actions";

/** "+ New project" in Accounts: customer, name, type and agreed value. The BOQ, if wanted, is added in the Projects app. */
export function NewProjectDialog({ types, defaultOpen = false }: { types: { key: string; label: string }[]; defaultOpen?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [pending, start] = useTransition();
  const [company, setCompany] = useState<PickedCustomer | null>(null);
  const [title, setTitle] = useState("");
  const [typeKey, setTypeKey] = useState(types[0]?.key ?? "");
  const [value, setValue] = useState("");
  const reset = () => {
    setCompany(null);
    setTitle("");
    setTypeKey(types[0]?.key ?? "");
    setValue("");
  };
  const amount = Number(value.replace(/,/g, ""));
  const can = !!company && title.trim().length >= 3 && !!typeKey && (!value.trim() || (Number.isFinite(amount) && amount >= 0));
  const save = () =>
    start(async () => {
      try {
        const r = await createProjectFromAccounts({ companyId: company!.id, title, typeKey, valueAed: value.trim() ? amount : null });
        toast.success(`Project ${r.number} opened`);
        setOpen(false);
        router.push(`/accounts/projects/${r.dealId}`);
      } catch (e) {
        toast.error(errorText(e));
      }
    });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) reset();
      }}
    >
      <DialogTrigger
        render={
          <Button size="sm">
            <FolderPlus /> New project
          </Button>
        }
      />
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription>For agreed work: it gets a ZPJ number and shows in Projects and CRM. Book its bills, expenses and invoices to it.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="np-co">Customer</Label>
            <CustomerPicker id="np-co" value={company} onChange={setCompany} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="np-title">Project name</Label>
            <Input id="np-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={160} placeholder="e.g. CCTV for the Al Quoz warehouse" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="np-type">Type</Label>
              <NativeSelect id="np-type" value={typeKey} onChange={(e) => setTypeKey(e.target.value)}>
                {types.map((t) => (
                  <NativeSelectOption key={t.key} value={t.key}>
                    {t.label}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="np-value">Agreed value (AED)</Label>
              <Input id="np-value" inputMode="decimal" className="text-right" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Before VAT" />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button data-dialog-save pending={pending} disabled={!can} onClick={save} title={can ? undefined : "Pick the customer, name the project and pick its type"}>
            <Save /> Open project
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
