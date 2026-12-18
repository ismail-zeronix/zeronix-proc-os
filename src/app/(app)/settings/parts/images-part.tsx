"use client";

import { ImageUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { saveBrandImage, type BrandImage } from "@/app/(app)/settings/actions";
import { useSave } from "@/components/app/use-save";
import { Button } from "@/components/ui/button";

const SLOTS: { kind: BrandImage; label: string; hint: string; dark?: boolean }[] = [
  { kind: "logo", label: "Logo", hint: "About 400 px wide" },
  { kind: "logoDark", label: "White logo", hint: "For dark covers", dark: true },
  { kind: "signature", label: "Signature", hint: "Transparent background" },
  { kind: "stamp", label: "Company stamp", hint: "Transparent background" },
];

/** The pictures on papers and emails. Choosing one saves it. */
export function ImagesPart({ src, edit }: { src: Record<BrandImage, string | null>; edit: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3 p-3">
      {SLOTS.map((s) => (
        <Slot key={s.kind} {...s} src={src[s.kind]} edit={edit} />
      ))}
      <p className="col-span-2 text-xs text-muted-foreground">PNG, JPG or WebP, up to 400 KB each.</p>
    </div>
  );
}

function Slot({ kind, label, hint, dark, src, edit }: (typeof SLOTS)[number] & { src: string | null; edit: boolean }) {
  const [pending, save] = useSave();
  const pick = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 400 * 1024) return void toast.error(`${label}: that picture is over 400 KB. Use a smaller one.`);
    const r = new FileReader();
    r.onload = () => save(() => saveBrandImage(kind, String(r.result)), `${label} saved`);
    r.readAsDataURL(file);
  };
  return (
    <div className="min-w-0">
      <div className={`grid h-20 place-items-center rounded-lg border ${dark ? "bg-[#0f1b26]" : "bg-[repeating-conic-gradient(#f4f4f5_0_25%,#fff_0_50%)] bg-[length:16px_16px]"} ${pending ? "opacity-60" : ""}`}>
        {src ? (
          // eslint-disable-next-line @next/next/no-img-element -- an uploaded picture from our own route
          <img src={src} alt={label} className="max-h-16 max-w-[85%] object-contain" />
        ) : (
          <span className={`text-xs ${dark ? "text-white/60" : "text-muted-foreground"}`}>None yet</span>
        )}
      </div>
      <div className="mt-1 flex items-center gap-1">
        <div className="min-w-0 flex-1 text-xs">
          <p className="truncate font-medium text-heading">{label}</p>
          <p className="truncate text-muted-foreground">{hint}</p>
        </div>
        {edit && (
          <>
            <label className="grid size-7 cursor-pointer place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground has-focus-visible:ring-3 has-focus-visible:ring-ring/50" title={src ? "Replace" : "Choose a picture"}>
              <ImageUp className="size-4" />
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                aria-label={`Choose a picture: ${label}`}
                className="sr-only"
                onChange={(e) => {
                  pick(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
            {src && (
              <Button variant="ghost" size="icon-sm" pending={pending} aria-label={`Remove: ${label}`} title="Remove" onClick={() => save(() => saveBrandImage(kind, null), `${label} removed`)}>
                <Trash2 />
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
