"use client";

import { useRouter } from "next/navigation";
import { SidePanel } from "@/components/app/side-panel";

/**
 * The item sheet beside a list (`?item=` in the address): the list stays usable, a click on another row moves the sheet
 * to that item, and closing it takes the item out of the address again.
 */
export function ItemSheetPanel({ title, hint, closeHref, footer, children }: { title: React.ReactNode; hint?: React.ReactNode; closeHref: string; footer?: React.ReactNode; children: React.ReactNode }) {
  const router = useRouter();
  return (
    <SidePanel browse open onClose={() => router.replace(closeHref, { scroll: false })} title={title} hint={hint} footer={footer}>
      {children}
    </SidePanel>
  );
}
