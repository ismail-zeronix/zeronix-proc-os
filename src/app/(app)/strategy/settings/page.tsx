import { Pencil, Plus, Upload } from "lucide-react";
import Link from "next/link";
import { PageToolbar } from "@/components/page-toolbar";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { currentOrgId } from "@/lib/org";
import { getSetting } from "@/lib/settings";
import { requireStrategy } from "@/lib/strategy/access";
import { founders, listMetrics, listTemplates } from "@/lib/strategy/data";
import { DeleteMetric, MetricDialog, PulseSettingsForm, TemplateDialog } from "../setup-forms";
import { Section } from "../strategy-ui";

export const metadata = { title: "Settings · Zeronix Strategy" };

const n = (v: number | null, unit: string) => (v == null ? "-" : `${v.toLocaleString("en-US")}${unit ? ` ${unit}` : ""}`);

/** Strategy › Settings: the sales target, the plan file, the template library and the KPIs. */
export default async function StrategySettingsPage() {
  await requireStrategy();
  const orgId = await currentOrgId();
  const [templates, target, eazy, metrics, people] = await Promise.all([listTemplates(orgId), getSetting("strategy_sales_target"), getSetting("strategy_eazytime_match"), listMetrics(orgId), founders(orgId)]);
  return (
    <div className="grid max-w-5xl gap-3">
      <PageToolbar title="Strategy settings" />

      <Section title="Sales target" hint="Pulse turns the gap to this target into how many more quotes and calls">
        <PulseSettingsForm target={target} eazytime={eazy} />
      </Section>

      <Section
        title="Plan file"
        hint="Bring in or refresh Vision 2027 from its file"
        action={
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/strategy/import" />}>
            <Upload /> Import a plan file
          </Button>
        }
      >
        <p className="text-sm text-muted-foreground">The import checks everything first and saves nothing until you apply. Running it again updates what nobody changed in the app and keeps what was.</p>
      </Section>

      <Section
        title="Templates"
        hint="Categories with their usual steps, offered when adding a plan or task"
        action={
          <TemplateDialog
            trigger={
              <Button size="sm" variant="outline">
                <Plus /> Template
              </Button>
            }
          />
        }
      >
        {(() => {
          const row = (t: (typeof templates)[number]) => (
            <li key={t.id} className="flex items-center gap-2 py-1.5">
              <div className="grid min-w-0 flex-1">
                <span className={`truncate font-medium ${t.enabled ? "" : "text-muted-foreground"}`}>{t.label}</span>
                <span className="truncate text-xs text-muted-foreground">{t.steps.length ? t.steps.join(" → ") : "No steps"}</span>
              </div>
              <TemplateDialog
                template={t}
                trigger={
                  <Button size="icon-sm" variant="ghost" aria-label={`Edit ${t.label}`}>
                    <Pencil />
                  </Button>
                }
              />
            </li>
          );
          const off = templates.filter((t) => !t.enabled);
          return (
            <>
              <ul className="grid grid-cols-1 text-sm md:grid-cols-2 md:gap-x-6 [&>li]:border-b">{templates.filter((t) => t.enabled).map(row)}</ul>
              {off.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Switched off ({off.length})</summary>
                  <ul className="grid grid-cols-1 text-sm md:grid-cols-2 md:gap-x-6 [&>li]:border-b">{off.map(row)}</ul>
                </details>
              )}
            </>
          );
        })()}
      </Section>

      <Section
        title="Goals & KPIs"
        hint="Live values show on Pulse where the portal has the data"
        action={
          <MetricDialog
            people={people}
            trigger={
              <Button size="sm" variant="outline">
                <Plus /> KPI
              </Button>
            }
          />
        }
      >
        {metrics.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>KPI</TableHead>
                <TableHead className="hidden md:table-cell">Owner</TableHead>
                <TableHead className="text-right">Target</TableHead>
                <TableHead className="w-16" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {metrics.map((m) => (
                <TableRow key={m.id}>
                  <TableCell className="max-w-[12rem] sm:max-w-96">
                    <div className="truncate font-medium">{m.name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      per {m.period} · {m.source}
                    </div>
                  </TableCell>
                  <TableCell className={`hidden md:table-cell ${m.ownerName ? "" : "text-muted-foreground italic"}`}>{m.ownerName ?? "No owner"}</TableCell>
                  <TableCell className="text-right tabular-nums">{n(m.target, m.unit)}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <MetricDialog
                      metric={m}
                      people={people}
                      trigger={
                        <Button size="icon-sm" variant="ghost" aria-label={`Edit ${m.name}`}>
                          <Pencil />
                        </Button>
                      }
                    />
                    <DeleteMetric id={m.id} name={m.name} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">No KPIs yet.</p>
        )}
      </Section>
    </div>
  );
}
