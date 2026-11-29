import { ArrowUpDown, Flame, Kanban, List, Snowflake, Sun } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { PageToolbar } from "@/components/page-toolbar";
import { Segmented } from "@/components/segmented";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AvatarStack } from "@/components/user-avatar";
import { aed, DEALS } from "../../data";
import { DsNav } from "../../ds-nav";

const TEMP = { Hot: Flame, Warm: Sun, Cold: Snowflake } as const;
const total = DEALS.filter((d) => d.stage !== "Won" && d.stage !== "Lost").reduce((s, d) => s + d.value, 0);

export default function CrmPreview() {
  return (
    <AppShell app="crm" activeHref="/crm/deals">
      <div className="-mx-3 -mt-3 mb-3 md:-mx-4 md:-mt-4">
        <DsNav current="/design-system/previews/crm" />
      </div>
      <div className="grid gap-3">
        <PageToolbar title="Deals" meta={`8 open · ${aed(total)}`}>
          <Segmented
            items={[
              { href: "#", title: "Mine", label: "Mine", active: false },
              { href: "#", title: "Everyone", label: "Everyone", active: true },
            ]}
          />
          <Segmented
            items={[
              { href: "#", title: "List", icon: <List />, active: true },
              { href: "#", title: "Board", icon: <Kanban />, active: false },
            ]}
          />
        </PageToolbar>
        <div className="overflow-hidden rounded-xl border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">
                  <Checkbox aria-label="Select all" />
                </TableHead>
                <TableHead>
                  <span className="inline-flex items-center gap-1">
                    Deal <ArrowUpDown className="size-3 text-muted-foreground" />
                  </span>
                </TableHead>
                <TableHead>Stage</TableHead>
                <TableHead className="text-right">Value</TableHead>
                <TableHead>People</TableHead>
                <TableHead>Next step</TableHead>
                <TableHead>Lead</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {DEALS.map((d, i) => {
                const Temp = d.temp ? TEMP[d.temp] : null;
                return (
                  <TableRow key={d.title} data-state={i === 0 ? "selected" : undefined}>
                    <TableCell>
                      <Checkbox aria-label={`Select ${d.title}`} defaultChecked={i === 0} />
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-heading">{d.title}</div>
                      <div className="text-xs text-muted-foreground">{d.company}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={d.tone === "neutral" ? "secondary" : d.tone}>{d.stage}</Badge>
                    </TableCell>
                    <TableCell className="text-right">{aed(d.value)}</TableCell>
                    <TableCell>
                      <AvatarStack users={d.owners.map((n, j) => ({ id: j + 1, name: n }))} size={22} />
                    </TableCell>
                    <TableCell className={"overdue" in d && d.overdue ? "font-medium text-danger-fg" : "text-muted-foreground"}>{d.next}</TableCell>
                    <TableCell>
                      {Temp && (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <Temp className="size-3.5" /> {d.temp}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </div>
    </AppShell>
  );
}
