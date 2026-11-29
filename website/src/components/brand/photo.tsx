import { ImagePlaceholder, SafeImage } from "./safe-image";
import { cn } from "@/lib/utils";

const RATIO = { "16:9": "aspect-video", "4:5": "aspect-[4/5]", "4:3": "aspect-[4/3]", "3:2": "aspect-[3/2]", "1:1": "aspect-square", "21:9": "aspect-[21/9]" } as const;
export type PhotoRatio = keyof typeof RATIO;

/**
 * A rounded photo. With no picture, or one that fails to load, it shows the brand placeholder (logo mark and the
 * subject on a soft violet tint), which looks finished to visitors while still telling the owner what belongs there. `fill` lets the parent decide the size instead.
 */
export function Photo({
  src,
  subject,
  ratio = "4:3",
  fill = false,
  priority = false,
  sizes = "(min-width: 1024px) 33vw, 100vw",
  tone = "light",
  slotAt = "center",
  className,
}: {
  src?: string;
  subject: string;
  ratio?: PhotoRatio;
  fill?: boolean;
  priority?: boolean;
  sizes?: string;
  tone?: "light" | "dark";
  /** Where the slot label sits; "end" keeps it clear of text laid over the photo. */
  slotAt?: "center" | "end";
  className?: string;
}) {
  const box = cn("relative overflow-hidden rounded-inner", !fill && RATIO[ratio], fill && "h-full w-full", className);
  // a missing picture and one that fails to load look the same: the brand placeholder (safe-image.tsx)
  return (
    <div className={box}>
      {src ? (
        <SafeImage src={src} alt={subject} fill sizes={sizes} preload={priority} quality={60} tone={tone} className="object-cover" />
      ) : (
        <ImagePlaceholder label={subject} tone={tone} className={slotAt === "end" ? "place-items-end" : undefined} />
      )}
    </div>
  );
}
