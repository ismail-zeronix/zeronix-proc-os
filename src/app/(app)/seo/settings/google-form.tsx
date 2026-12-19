"use client";

import { PlugZap } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveGoogleAction, testGoogleAction } from "../project-actions";

/** The shared Google login: its email to add to each property, the key (write-only), and which project reads which property. */
export function GoogleForm({ clientEmail, projects }: { clientEmail: string; projects: { domain: string; property: string }[] }) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [properties, setProperties] = useState<string[] | null>(null);
  const [saving, startSave] = useTransition();
  const [testing, startTest] = useTransition();
  return (
    <div className="grid gap-4 text-sm">
      {clientEmail && (
        <div className="grid gap-1.5">
          <Label>Email of the login</Label>
          <p className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 rounded-md bg-muted px-2 py-1 text-xs break-all">{clientEmail}</code>
            <CopyButton text={clientEmail} />
          </p>
          <p className="text-xs text-muted-foreground">
            To read another website, add this email in its Search Console › Settings › Users and permissions (Restricted is enough). Then choose the property in the project&apos;s settings here.
          </p>
        </div>
      )}
      <div className="grid gap-1.5">
        <Label>Projects</Label>
        <ul className="divide-y rounded-md border">
          {projects.map((p) => (
            <li key={p.domain} className="flex flex-wrap items-center gap-x-3 px-3 py-1.5">
              <Link href={`/seo/${p.domain}/settings`} className="font-medium hover:underline">
                {p.domain}
              </Link>
              <span className={p.property ? "text-xs text-muted-foreground" : "text-xs text-amber-700 dark:text-amber-400"}>{p.property || "No property chosen"}</span>
            </li>
          ))}
        </ul>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="google-key">Service account key (JSON)</Label>
        <Textarea
          id="google-key"
          rows={4}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          placeholder={clientEmail ? "Saved. Paste a new key only to replace it." : '{ "type": "service_account", "client_email": "…", "private_key": "…" }'}
          className="font-mono text-xs"
        />
        <p className="text-xs text-muted-foreground">Google Cloud › IAM › Service accounts › Keys › Add key (JSON). The key is stored encrypted and never shown again.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          pending={saving}
          disabled={!key.trim()}
          onClick={() =>
            startSave(async () => {
              const res = await saveGoogleAction(key);
              if (res.error !== undefined) return void toast.error(res.error);
              setKey("");
              toast.success(`Saved for ${res.value.clientEmail}`);
              router.refresh();
            })
          }
        >
          Save
        </Button>
        <Button
          size="sm"
          variant="outline"
          pending={testing}
          disabled={!clientEmail}
          onClick={() =>
            startTest(async () => {
              const res = await testGoogleAction();
              if (res.error !== undefined) return void toast.error(res.error);
              setProperties(res.value.properties);
            })
          }
        >
          <PlugZap /> Test
        </Button>
      </div>
      {properties && (
        <div className="grid gap-1 rounded-md bg-muted/50 px-3 py-2 text-xs">
          <p className="font-medium">{properties.length ? `The login opens ${properties.length} ${properties.length === 1 ? "property" : "properties"}:` : "The login works, but opens no property yet."}</p>
          {properties.map((p) => (
            <code key={p}>{p}</code>
          ))}
        </div>
      )}
    </div>
  );
}
