"use client";

import { Dialog } from "@base-ui/react/dialog";
import { X } from "lucide-react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";

/**
 * Details or a form beside the page, so the list stays where it was. `browse` leaves the page usable (click the next row
 * and the panel follows): it stands under the top bar, and on wide screens the list gives way to it (app-frame.tsx).
 * Without it the panel holds the attention until it is saved or closed. Full screen on phones.
 */
export function SidePanel({ open, onClose, title, hint, footer, browse = false, children }: { open: boolean; onClose: () => void; title: React.ReactNode; hint?: React.ReactNode; footer?: React.ReactNode; browse?: boolean; children: React.ReactNode }) {
  const popup = useRef<HTMLDivElement>(null);
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && onClose()} modal={!browse} disablePointerDismissal={browse}>
      <Dialog.Portal>
        {!browse && <Dialog.Backdrop data-slot="sheet-overlay" className="fixed inset-0 z-50 transition-opacity duration-150 data-ending-style:opacity-0 data-starting-style:opacity-0" />}
        <Dialog.Popup
          ref={popup}
          data-browse-panel={browse || undefined}
          // straight to the first field, not to the Close button; on a touch screen that would open the keyboard
          initialFocus={browse ? false : (type) => (type === "touch" ? true : (popup.current?.querySelector<HTMLElement>("input:not([type=hidden],:disabled), select:not(:disabled), textarea:not(:disabled)") ?? true))}
          className="fixed inset-y-0 end-0 data-browse-panel:z-20 data-browse-panel:shadow-none max-md:data-browse-panel:z-50 md:data-browse-panel:top-[calc(var(--frame-top,0px)+3rem)] z-50 flex w-full flex-col border-s bg-popover text-popover-foreground shadow-(--shadow-pop) outline-none transition duration-200 ease-out data-ending-style:translate-x-10 data-ending-style:opacity-0 data-starting-style:translate-x-10 data-starting-style:opacity-0 sm:max-w-[26rem] rtl:data-ending-style:-translate-x-10 rtl:data-starting-style:-translate-x-10"
        >
          <div className="flex items-start justify-between gap-3 border-b px-4 py-2.5">
            <div className="min-w-0">
              <Dialog.Title className="flex flex-wrap items-center gap-2 text-base font-semibold text-heading">{title}</Dialog.Title>
              {hint && <Dialog.Description className="text-xs text-muted-foreground">{hint}</Dialog.Description>}
            </div>
            <Dialog.Close render={<Button variant="ghost" size="icon-sm" aria-label="Close" />}>
              <X />
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">{children}</div>
          {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t bg-card px-4 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]">{footer}</div>}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
