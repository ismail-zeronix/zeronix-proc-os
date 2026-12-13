"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { ORDER_LABEL, type OrderStatus } from "@/lib/website/store-core";
import { updateOrderAction } from "./actions";

const NEXT: Record<OrderStatus, OrderStatus | null> = { new: "confirmed", confirmed: "paid", paid: "shipped", shipped: "delivered", delivered: null, cancelled: null };

type Tracking = { courier?: string; number?: string };

/** Status (one click to the next step, or pick any), courier tracking when it ships, and the team note, for one web order. */
export function OrderActions({ id, status, note, tracking, pickup }: { id: number; status: OrderStatus; note: string; tracking: Tracking; pickup: boolean }) {
  const router = useRouter();
  const [s, setS] = useState(status);
  const [n, setN] = useState(note);
  const [courier, setCourier] = useState(tracking.courier ?? "");
  const [number, setNumber] = useState(tracking.number ?? "");
  const [pending, start] = useTransition();
  const next = NEXT[status];
  // asked when it is about to ship (the "on its way" email shows it); a pickup order has no courier
  const askTracking = !pickup && (next === "shipped" || s === "shipped" || status === "shipped");
  const save = (to: OrderStatus) =>
    start(async () => {
      const res = await updateOrderAction(id, to, n, askTracking ? { courier, number } : undefined);
      if (res.error !== undefined) return void toast.error(res.error);
      toast.success(`Order is ${ORDER_LABEL[to].toLowerCase()}`);
      router.refresh();
    });
  return (
    <div className="grid content-start gap-2">
      {askTracking && (
        <div className="grid grid-cols-2 gap-1.5">
          <Input aria-label="Courier" value={courier} onChange={(e) => setCourier(e.target.value)} placeholder="Courier (Aramex…)" className="h-8 text-xs" />
          <Input aria-label="Tracking number" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="Tracking number" className="h-8 text-xs" />
        </div>
      )}
      {next && (
        <Button size="sm" pending={pending} onClick={() => save(next)}>
          Mark {ORDER_LABEL[next].toLowerCase()}
        </Button>
      )}
      <div className="flex gap-1.5">
        <NativeSelect aria-label="Status" value={s} onChange={(e) => setS(e.target.value as OrderStatus)} className="flex-1">
          {Object.entries(ORDER_LABEL).map(([k, v]) => (
            <NativeSelectOption key={k} value={k}>
              {v}
            </NativeSelectOption>
          ))}
        </NativeSelect>
        <Button size="sm" variant="outline" pending={pending} onClick={() => save(s)}>
          Save
        </Button>
      </div>
      <Textarea aria-label="Team note" rows={2} value={n} onChange={(e) => setN(e.target.value)} placeholder="Team note (payment link sent, delivery booked…)" className="text-xs" />
    </div>
  );
}
