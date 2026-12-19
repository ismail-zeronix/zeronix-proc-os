"use client";

import { useCompany } from "@/components/app/company-context";
import { Segmented } from "@/components/segmented";
import type { Right } from "@/modules";

const LISTS: { key: "contacts" | "customers" | "suppliers"; label: string; title: string; rights: Right[] }[] = [
  { key: "contacts", label: "Everyone", title: "Customers, suppliers and prospects in one list", rights: ["customers.see", "leads.see", "suppliers.see"] },
  { key: "customers", label: "Customers", title: "Who we sell to, and what they owe", rights: ["customers.see"] },
  { key: "suppliers", label: "Suppliers", title: "Who we buy from, and what we owe", rights: ["suppliers.see"] },
];

/** From one list of contacts to another; left out when the person has only one of them. */
export function ContactsSwitch({ on }: { on: "contacts" | "customers" | "suppliers" }) {
  const { rights } = useCompany();
  const lists = LISTS.filter((l) => l.rights.some((r) => rights.includes(r)));
  if (lists.length < 2) return null;
  return <Segmented items={lists.map((l) => ({ href: `/${l.key}`, label: l.label, title: l.title, active: l.key === on }))} />;
}
