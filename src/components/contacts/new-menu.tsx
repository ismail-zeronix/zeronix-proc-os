"use client";

import { ChevronDown, FilePlus2, Plus, Receipt, ReceiptText, Target, Wallet } from "lucide-react";
import Link from "next/link";
import { useCompany } from "@/components/app/company-context";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { Right } from "@/modules";

const DOCS: { label: string; href: string; right: Right; icon: typeof Plus; side: "sales" | "purchases" }[] = [
  { label: "Quote", href: "/quotes/new?company=", right: "quotes.make", icon: FilePlus2, side: "sales" },
  { label: "Invoice", href: "/invoices/new?company=", right: "invoices.make", icon: ReceiptText, side: "sales" },
  { label: "Payment received", href: "/payments-in/new?company=", right: "receipts.make", icon: Wallet, side: "sales" },
  { label: "Deal", href: "/crm/new?company=", right: "leads.make", icon: Target, side: "sales" },
  { label: "Bill", href: "/bills/new?supplier=", right: "bills.make", icon: Receipt, side: "purchases" },
  { label: "Payment made", href: "/payments-out/new?supplier=", right: "payouts.make", icon: Wallet, side: "purchases" },
];

/** Every document this person may make for the contact, behind one button. */
export function ContactNewMenu({ id, sales, purchases }: { id: number; sales: boolean; purchases: boolean }) {
  const { rights } = useCompany();
  const docs = DOCS.filter((d) => rights.includes(d.right) && (d.side === "sales" ? sales : purchases));
  if (!docs.length) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="sm" />}>
        <Plus /> New <ChevronDown />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        {docs.map((d) => (
          <DropdownMenuItem key={d.href} render={<Link href={`${d.href}${id}`} />}>
            <d.icon /> {d.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
