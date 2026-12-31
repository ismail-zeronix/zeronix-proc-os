"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { deleteSequence, saveSequence } from "../outreach-actions";
import { useRun } from "../prospect-ui";
import { SequenceSteps, type SeqStep } from "./sequence-steps";

export function SequenceEditor({ sequence, segments }: { sequence?: { id: number; name: string; segmentKey: string; steps: SeqStep[] }; segments: { key: string; label: string }[] }) {
  const router = useRouter();
  const [name, setName] = useState(sequence?.name ?? "");
  const [segmentKey, setSegmentKey] = useState(sequence?.segmentKey ?? "");
  const [steps, setSteps] = useState<SeqStep[]>(sequence?.steps ?? [{ subject: "", body: "Hi {first_name},\n\n{personal_line}\n\n", delayDays: 0 }]);
  const [active, setActive] = useState(0);
  const [pending, run] = useRun();

  return (
    <div className="grid gap-3">
      <section className="grid gap-3 rounded-xl border bg-card p-3 sm:grid-cols-[1fr_16rem]">
        <div className="grid gap-1.5">
          <Label htmlFor="sq-name">Name</Label>
          <Input id="sq-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="New office IT (4 emails)" />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="sq-seg">Written for</Label>
          <NativeSelect className="w-full" id="sq-seg" value={segmentKey} onChange={(e) => setSegmentKey(e.target.value)}>
            <NativeSelectOption value="">Any segment</NativeSelectOption>
            {segments.map((s) => (
              <NativeSelectOption key={s.key} value={s.key}>
                {s.label}
              </NativeSelectOption>
            ))}
          </NativeSelect>
        </div>
      </section>

      <SequenceSteps steps={steps} onChange={setSteps} active={active} onActive={setActive} />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          pending={pending}
          disabled={name.trim().length < 2}
          onClick={() =>
            run(
              async () => {
                const res = await saveSequence(sequence?.id ?? null, { name, segmentKey, steps });
                if (res.value && !sequence) router.replace(`/prospecting/sequences/${res.value}`);
                return res;
              },
              "Sequence saved",
            )
          }
        >
          Save sequence
        </Button>
        {sequence && (
          <Button
            variant="ghost"
            className="text-destructive"
            disabled={pending}
            onClick={() =>
              confirm(`Delete "${sequence.name}"?`) &&
              run(
                async () => {
                  const res = await deleteSequence(sequence.id);
                  if (!res.error) router.replace("/prospecting/sequences");
                  return res;
                },
                "Sequence deleted",
              )
            }
          >
            <Trash2 /> Delete
          </Button>
        )}
      </div>
    </div>
  );
}
