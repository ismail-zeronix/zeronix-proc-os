"use client";

import { Check, Copy, KeyRound } from "lucide-react";
import { useState, useSyncExternalStore, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createHelperKeyAction } from "../../catalog-actions";

/** Create the browser helper's key: shown once here, with the portal address to paste next to it. */
export function HelperKey({ createdAt }: { createdAt: string | null }) {
  const [key, setKey] = useState("");
  const [copied, setCopied] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );

  const create = () => {
    if ((createdAt || key) && !confirming) return setConfirming(true);
    setConfirming(false);
    start(async () => {
      const res = await createHelperKeyAction();
      if (res.error !== undefined) return void toast.error(res.error);
      setKey(res.value.key);
    });
  };
  const copy = (what: string, text: string) =>
    navigator.clipboard.writeText(text).then(
      () => setCopied(what),
      () => toast.error("Could not copy. Select the text and copy it by hand."),
    );

  return (
    <div className="grid gap-2 rounded-md bg-muted/40 p-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <KeyRound className="size-3.5 text-muted-foreground" />
        <span className="font-medium">Your helper key</span>
        <span className="text-muted-foreground">{createdAt ? `made ${createdAt.slice(0, 10)}` : "none yet"}</span>
        <span className="ml-auto" />
        {confirming && <span className="text-amber-700 dark:text-amber-500">The old key stops working until you paste the new one into the helper.</span>}
        {confirming && (
          <Button size="xs" variant="ghost" onClick={() => setConfirming(false)}>
            Cancel
          </Button>
        )}
        <Button size="xs" variant={confirming ? "default" : "outline"} onClick={create} disabled={pending}>
          {confirming ? "Replace my key" : createdAt || key ? "Create a new key" : "Create my helper key"}
        </Button>
      </div>
      {key && (
        <div className="grid gap-1.5">
          <p className="text-amber-700 dark:text-amber-500">Copy it now: it is shown only once. Anyone with this key can add pictures to products in your name, so keep it to yourself.</p>
          {[
            ["key", "Key", key],
            ["origin", "Portal address", origin],
          ].map(([id, label, value]) => (
            <div key={id} className="flex items-center gap-2">
              <span className="w-24 shrink-0 text-muted-foreground">{label}</span>
              <code className="min-w-0 flex-1 truncate rounded border bg-background px-2 py-1">{value}</code>
              <Button size="icon-xs" variant="outline" onClick={() => copy(id, value)} aria-label={`Copy ${label}`}>
                {copied === id ? <Check /> : <Copy />}
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
