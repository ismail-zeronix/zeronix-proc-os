"use client";

import { LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { endSessionsAction } from "./actions";

/** Ends one device's sign-in (icon), or every device's when `sessionId` is null. */
export function SignOutButton({ customerId, sessionId, who }: { customerId: number; sessionId: number | null; who: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = () => {
    if (sessionId === null && !confirm(`Sign ${who} out of every device? Their cart is kept; they sign in again with a new code.`)) return;
    start(async () => {
      const res = await endSessionsAction(customerId, sessionId);
      if (res.error !== undefined) return void toast.error(res.error);
      toast.success(res.value ? "Signed out. Pages they have open reload within a minute." : "They were already signed out.");
      router.refresh();
    });
  };
  return sessionId === null ? (
    <Button size="sm" variant="outline" onClick={go} pending={pending}>
      <LogOut /> Sign out everywhere
    </Button>
  ) : (
    <Button size="icon-sm" variant="ghost" onClick={go} pending={pending} aria-label="Sign out this device" title="Sign out this device">
      <LogOut />
    </Button>
  );
}
