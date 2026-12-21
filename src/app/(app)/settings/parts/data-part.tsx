"use client";

import { SearchSelect } from "@/components/search-select";
import { Download } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { handOver } from "@/app/(app)/settings/people-actions";
import { Block } from "@/components/app/page";
import { SidePanel } from "@/components/app/side-panel";
import { useSave } from "@/components/app/use-save";
import { ExportButton } from "@/components/export-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelectOption } from "@/components/ui/native-select";

/** The owner's own matters: take all the data along, pass the company on, leave. */
export function DataPart({ title, people, support, company }: { title: string; /** Who could become the owner. */ people: { id: number; name: string }[]; support: string; company: string }) {
  const [over, setOver] = useState(false);
  const row = (label: string, hint: string, action: React.ReactNode) => (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2">
      <div className="min-w-48 flex-1">
        <p className="font-medium text-heading">{label}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      {action}
    </li>
  );
  return (
    <Block title={title} flush>
      <ul className="divide-y text-sm">
        {row(
          "Download everything",
          "One ZIP: every record as a spreadsheet, and every file. Passwords are never in it.",
          <ExportButton url="/api/data-export" label="All your data (ZIP)" size="sm" variant="outline">
            <Download /> Download
          </ExportButton>,
        )}
        {row(
          "Hand the company to someone else",
          "They become the owner, you become an admin.",
          <Button variant="outline" size="sm" disabled={!people.length} title={people.length ? undefined : "Add the person first"} onClick={() => setOver(true)}>
            Hand over
          </Button>,
        )}
        {row(
          "Close the account",
          "Download your data first. We pause the account, and delete everything 30 days later.",
          <a href={`mailto:${support}?subject=${encodeURIComponent(`Close the account of ${company}`)}`} className="text-sm font-medium text-danger-fg hover:underline">
            Write to us
          </a>,
        )}
      </ul>
      {over && <HandOver people={people} company={company} onClose={() => setOver(false)} />}
    </Block>
  );
}

function HandOver({ people, company, onClose }: { people: { id: number; name: string }[]; company: string; onClose: () => void }) {
  const [to, setTo] = useState("");
  const [password, setPassword] = useState("");
  const [pending, save] = useSave();
  const router = useRouter();
  const name = people.find((p) => String(p.id) === to)?.name;
  return (
    <SidePanel
      open
      onClose={onClose}
      title="Hand over the company"
      hint={`Only one person can own ${company}.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="destructive" pending={pending} disabled={!to || !password} onClick={() => save(() => handOver(Number(to), password), `${name} is the owner now`, { after: () => router.push("/settings/people") /* this page is the new owner's alone */ })}>
            {name ? `Make ${name} the owner` : "Hand over"}
          </Button>
        </>
      }
    >
      <div className="grid gap-3 text-sm">
        <div className="grid gap-1">
          <Label htmlFor="ho-to">New owner</Label>
          <SearchSelect id="ho-to" value={to} onChange={(e) => setTo(e.target.value)} className="w-full">
            <NativeSelectOption value="">Choose a person</NativeSelectOption>
            {people.map((p) => (
              <NativeSelectOption key={p.id} value={String(p.id)}>
                {p.name}
              </NativeSelectOption>
            ))}
          </SearchSelect>
        </div>
        <div className="grid gap-1">
          <Label htmlFor="ho-pw">Your password</Label>
          <Input id="ho-pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        <p className="rounded-lg bg-warning-subtle px-3 py-2 text-warning-fg">You stay as an admin. Only the new owner can give the ownership back, and only they see the plan and the download.</p>
      </div>
    </SidePanel>
  );
}
