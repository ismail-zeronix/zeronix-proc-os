import { ArrowDown, ArrowUpDown, ChevronLeft, ChevronRight, Download, Filter, Search, Tag, Trash2, X } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PageToolbar } from "@/components/page-toolbar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { aed } from "../../data";
import { DsNav } from "../../ds-nav";

const ITEMS = [
  ["ITM-00001", "Dell Latitude 5450 laptop, Core i7, 16 GB", "Laptops", 6, 3, 4100],
  ["ITM-00002", "HP EliteBook 840 G11, Core Ultra 7", "Laptops", 5, 3, 4400],
  ["ITM-00003", "Lenovo ThinkPad T14 Gen 5, Core i5", "Laptops", 6, 3, 4200],
  ["ITM-00004", 'Dell P2425H 24" monitor', "Monitors", 19, 3, 610],
  ["ITM-00005", "Logitech MX Keys + MX Master 3S combo", "Accessories", 30, 3, 410],
  ["ITM-00006", "Cisco Catalyst 1000 24-port PoE switch", "Networking", 2, 3, 2400],
  ["ITM-00007", "Ubiquiti UniFi U6 Pro access point", "Networking", 26, 3, 520],
  ["ITM-00008", "Synology DS923+ 4-bay NAS", "Storage", 4, 3, 1950],
  ["ITM-00009", "Seagate IronWolf 8 TB NAS drive", "Storage", 12, 3, 720],
  ["ITM-00010", "APC Smart-UPS 1500 VA", "Power", 6, 3, 2150],
  ["ITM-00011", "Hikvision 4 MP dome camera", "CCTV", 52, 3, 220],
  ["ITM-00012", "Hikvision 16-channel NVR", "CCTV", 0, 3, 1100],
  ["ITM-00013", "Cat6 UTP cable, 305 m box", "Cabling", 11, 3, 390],
  ["ITM-00014", "HP LaserJet Pro M404dn printer", "Printers", 8, 3, 990],
] as const;

function stock(onHand: number, reorder: number) {
  if (onHand === 0) return { label: "Out of stock", tone: "danger" as const };
  if (onHand <= reorder) return { label: "Low", tone: "warning" as const };
  return { label: "In stock", tone: "success" as const };
}

export default function TablePreview() {
  const selected = new Set([5, 11]);
  return (
    <AppShell app="inventory" activeHref="/inventory/items">
      <div className="-mx-3 -mt-3 mb-3 md:-mx-4 md:-mt-4">
        <DsNav current="/design-system/previews/table" />
      </div>
      <div className="grid gap-3">
        <PageToolbar title="Items" meta="17 goods · stock value AED 141,690">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="h-8 w-52 pl-8" placeholder="Search name, SKU, part no." />
          </div>
          <NativeSelect size="sm" defaultValue="" aria-label="Category">
            <NativeSelectOption value="">All categories</NativeSelectOption>
            <NativeSelectOption value="n">Networking</NativeSelectOption>
          </NativeSelect>
          <Button variant="outline" size="sm">
            <Filter /> Filters
          </Button>
          <Button variant="outline" size="icon-sm" aria-label="Export">
            <Download />
          </Button>
        </PageToolbar>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex h-6 items-center gap-1 rounded-md border bg-card px-2 text-xs">
            Stock: <span className="font-medium text-heading">Low or out</span>
            <button aria-label="Remove filter" className="text-muted-foreground hover:text-foreground">
              <X className="size-3" />
            </button>
          </span>
          <span className="inline-flex h-6 items-center gap-1 rounded-md border bg-card px-2 text-xs">
            Tracked: <span className="font-medium text-heading">Yes</span>
            <button aria-label="Remove filter" className="text-muted-foreground hover:text-foreground">
              <X className="size-3" />
            </button>
          </span>
          <button className="text-xs text-primary hover:underline">Clear all</button>
        </div>

        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="flex items-center gap-2 border-b bg-selected px-3 py-1.5 text-xs">
            <span className="font-medium text-heading">2 selected</span>
            <Button variant="ghost" size="xs">
              <Tag /> Set category
            </Button>
            <Button variant="ghost" size="xs">
              <Download /> Export
            </Button>
            <Button variant="ghost" size="xs" className="text-destructive">
              <Trash2 /> Deactivate
            </Button>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">
                  <Checkbox aria-label="Select all" />
                </TableHead>
                <TableHead>SKU</TableHead>
                <TableHead>
                  <span className="inline-flex items-center gap-1 text-heading">
                    Name <ArrowDown className="size-3" />
                  </span>
                </TableHead>
                <TableHead>Category</TableHead>
                <TableHead className="text-right">
                  <span className="inline-flex items-center gap-1">
                    On hand <ArrowUpDown className="size-3 text-muted-foreground" />
                  </span>
                </TableHead>
                <TableHead className="text-right">Unit cost</TableHead>
                <TableHead className="text-right">Value</TableHead>
                <TableHead>Stock</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ITEMS.map(([sku, name, cat, onHand, reorder, cost], i) => {
                const s = stock(onHand, reorder);
                return (
                  <TableRow key={sku} data-state={selected.has(i) ? "selected" : undefined} className="[&>td]:py-1.5">
                    <TableCell>
                      <Checkbox aria-label={`Select ${name}`} defaultChecked={selected.has(i)} />
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">{sku}</TableCell>
                    <TableCell className="font-medium text-heading">{name}</TableCell>
                    <TableCell className="text-muted-foreground">{cat}</TableCell>
                    <TableCell className="text-right">{onHand}</TableCell>
                    <TableCell className="text-right">{aed(cost)}</TableCell>
                    <TableCell className="text-right">{aed(onHand * cost)}</TableCell>
                    <TableCell>
                      <Badge variant={s.tone}>{s.label}</Badge>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <div className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground">
            <span>1 to 14 of 17</span>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="icon-xs" aria-label="Previous page" disabled>
                <ChevronLeft />
              </Button>
              <span className="px-2 tabular">Page 1 of 2</span>
              <Button variant="outline" size="icon-xs" aria-label="Next page">
                <ChevronRight />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
