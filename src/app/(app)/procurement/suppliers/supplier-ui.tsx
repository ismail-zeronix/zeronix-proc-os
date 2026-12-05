"use client";

import { Pencil, Plus } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SupplierTypeBadge } from "@/components/supplier-type-badge";
import { ago } from "@/lib/format";
import { SupplierDialog as SharedSupplierDialog } from "@/components/supplier-form";

interface SupplierRow {
  id: number;
  name: string;
  contactName: string;
  phone: string;
  location: string;
  type: string;
  defaultCurrency: string;
  notes: string;
  supplies: string;
  isActive: boolean;
  lists: number;
  lastList: string | null;
  products: number;
}

/** Add or edit a supplier: the shared supplier form (components/supplier-form.tsx). */
export function SupplierDialog({ supplier }: { supplier?: Pick<SupplierRow, "id"> }) {
  return (
    <SharedSupplierDialog
      mode="procurement"
      supplierId={supplier?.id}
      trigger={supplier ? <Button variant="ghost" size="icon-sm" aria-label="Edit supplier" title="Edit supplier"><Pencil /></Button> : <Button variant="outline" size="icon-sm" aria-label="Add a supplier" title="Add a supplier"><Plus /></Button>}
    />
  );
}

export function SupplierTable({ rows }: { rows: SupplierRow[] }) {
  return (
    <Table cards>
      <TableHeader>
        <TableRow className="text-xs">
          <TableHead>Name</TableHead>
          <TableHead>Category</TableHead>
          <TableHead>Contact</TableHead>
          <TableHead>Location</TableHead>
          <TableHead className="text-right">Price lists</TableHead>
          <TableHead className="text-right">Products</TableHead>
          <TableHead className="text-right">Last list</TableHead>
          <TableHead className="w-10" />
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((s) => (
          <TableRow key={s.id} className={s.isActive ? "" : "opacity-50"}>
            <TableCell className="py-1.5 font-medium">
              <Link href={`/procurement/suppliers/${s.id}`} className="hover:underline">
                {s.name}
              </Link>
              {!s.isActive && <Badge variant="outline" className="ml-2">inactive</Badge>}
              {(s.supplies || s.notes) && (
                <p className="max-w-xs truncate text-xs font-normal text-muted-foreground" title={s.supplies || s.notes}>
                  {s.supplies || s.notes}
                </p>
              )}
            </TableCell>
            <TableCell className="py-1.5">
              <SupplierTypeBadge type={s.type} />
            </TableCell>
            <TableCell className="py-1.5 text-sm">{[s.contactName, s.phone].filter(Boolean).join(" · ")}</TableCell>
            <TableCell className="py-1.5 text-sm">{s.location}</TableCell>
            <TableCell className="py-1.5 text-right tabular-nums">{s.lists}</TableCell>
            <TableCell className="py-1.5 text-right tabular-nums">{s.products}</TableCell>
            <TableCell className="py-1.5 text-right text-xs">{s.lastList ? ago(s.lastList) : "—"}</TableCell>
            <TableCell className="py-1.5">
              <SupplierDialog supplier={s} />
            </TableCell>
          </TableRow>
        ))}
        {!rows.length && (
          <TableRow>
            <TableCell colSpan={8} className="py-10 text-center text-sm text-muted-foreground">
              No suppliers in this category.
            </TableCell>
          </TableRow>
        )}
      </TableBody>
    </Table>
  );
}
