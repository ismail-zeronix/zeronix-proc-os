"use client";

import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { pageCss } from "@/components/print-page";
import { Button } from "@/components/ui/button";

/**
 * Prints `paper` straight from the page it is on: the browser's print window opens over it, with no print page in
 * between. `name` is the file name when the person saves it as a PDF there.
 */
export function PrintButton({ name, paper, ...props }: { name: string; paper: ReactNode } & Omit<ComponentProps<typeof Button>, "onClick" | "name">) {
  // each press is a new job; the copy for the printer is drawn on the first one
  const [job, setJob] = useState<{ name: string } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!job) return;
    let on = true;
    // the logo and the typeface must be in first
    void Promise.all([document.fonts.ready, ...[...(box.current?.querySelectorAll("img") ?? [])].map((i) => i.decode().catch(() => {}))]).then(() => {
      if (!on) return;
      const was = document.title;
      document.title = job.name;
      window.addEventListener("afterprint", () => void (document.title = was), { once: true });
      window.print();
    });
    return () => {
      on = false;
    };
  }, [job]);
  return (
    <>
      <Button type="button" title="Print, or save as PDF in the print window" {...props} onClick={() => setJob({ name })} />
      {job &&
        createPortal(
          <div ref={box} className="zx-print hidden bg-white print:block">
            <style>{pageCss(false)}</style>
            {paper}
          </div>,
          document.body,
        )}
    </>
  );
}
