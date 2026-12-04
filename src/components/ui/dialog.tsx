"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { cn } from "cn"

import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { XIcon } from "lucide-react"

/**
 * Unsaved changes: a click outside a dialog whose fields were changed does not close it straight away. A small
 * "Save the changes?" dialog asks first: Yes presses the dialog's own save button, No closes it without saving.
 * Dialogs with nothing to save (no form, no main button in the footer) close as before. Mark a save button with
 * data-dialog-save when the footer guess is wrong, and a field with data-no-dirty when typing in it saves nothing
 * (a search box).
 */
type CloseGuard = { shouldAsk: () => boolean; ask: () => void }
const GuardContext = React.createContext<{
  guard: React.RefObject<CloseGuard | null>
  actions: React.RefObject<DialogPrimitive.Root.Actions | null>
} | null>(null)

function Dialog({ onOpenChange, actionsRef, ...props }: DialogPrimitive.Root.Props) {
  const guard = React.useRef<CloseGuard | null>(null)
  const ownActions = React.useRef<DialogPrimitive.Root.Actions | null>(null)
  const actions = actionsRef ?? ownActions
  const ctx = React.useMemo(() => ({ guard, actions }), [actions])
  return (
    <GuardContext.Provider value={ctx}>
      <DialogPrimitive.Root
        data-slot="dialog"
        actionsRef={actions}
        onOpenChange={(open, details) => {
          if (!open && details.reason === "outside-press" && guard.current?.shouldAsk()) {
            details.cancel()
            guard.current.ask()
            return
          }
          onOpenChange?.(open, details)
        }}
        {...props}
      />
    </GuardContext.Provider>
  )
}

/** The button that saves this dialog: one marked data-dialog-save, else the main button of its footer, else its form's submit button. */
function findSaveButton(popup: HTMLElement | null): HTMLButtonElement | null {
  if (!popup) return null
  const marked = popup.querySelector<HTMLButtonElement>("[data-dialog-save]")
  if (marked) return marked
  const footers = popup.querySelectorAll<HTMLElement>("[data-slot=dialog-footer]")
  const footer = footers[footers.length - 1]
  if (footer) {
    const main = footer.querySelectorAll<HTMLButtonElement>("button[data-variant=default], button[type=submit]")
    if (main.length) return main[main.length - 1]
  }
  return popup.querySelector<HTMLButtonElement>("form button[type=submit]")
}

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
const fieldSelector = "input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=hidden]), textarea, select"

/** What every text field and list in the dialog held when it opened. */
function snapshot(popup: HTMLElement): Map<Field, string> {
  return new Map([...popup.querySelectorAll<Field>(fieldSelector)].map((el) => [el, el.value]))
}

/**
 * "No": puts each field back to what it held when the dialog opened, through the same input event typing sends, so a
 * dialog that keeps its fields between openings does not show the discarded text next time.
 */
function restore(saved: Map<Field, string>) {
  for (const [el, value] of saved) {
    if (!el.isConnected || el.value === value) continue
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(el, value)
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }))
  }
}

/** A change the user made in a field (typed, picked, ticked), not in a search box. */
function isEdit(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  if (target.closest("[data-no-dirty]")) return false
  if (target instanceof HTMLInputElement && (target.type === "search" || target.type === "hidden")) return false
  return true
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
}) {
  const ctx = React.useContext(GuardContext)
  const popup = React.useRef<HTMLElement | null>(null)
  const dirty = React.useRef(false)
  const opened = React.useRef<Map<Field, string>>(new Map())
  const [asking, setAsking] = React.useState(false)
  // a dialog opens clean every time: the popup element is new on each open
  const setPopup = React.useCallback((el: HTMLElement | null) => {
    popup.current = el
    if (!el) return
    dirty.current = false
    opened.current = new Map()
    requestAnimationFrame(() => {
      if (popup.current === el) opened.current = snapshot(el)
    })
  }, [])
  React.useEffect(() => {
    if (!ctx) return
    ctx.guard.current = {
      shouldAsk: () => dirty.current && !!findSaveButton(popup.current),
      ask: () => setAsking(true),
    }
    return () => {
      ctx.guard.current = null
    }
  }, [ctx])
  const markDirty = (e: React.SyntheticEvent) => {
    if (isEdit(e.target)) dirty.current = true
  }
  const markPick = (e: React.MouseEvent) => {
    const t = e.target instanceof HTMLElement ? e.target.closest("[role=checkbox],[role=switch],[role=radio],[role=option],[role=menuitemradio]") : null
    if (t && isEdit(t)) dirty.current = true
  }
  const saveNow = () => {
    setAsking(false)
    const btn = findSaveButton(popup.current)
    if (btn && !btn.disabled) btn.click()
    else btn?.focus()
  }
  const discard = () => {
    setAsking(false)
    restore(opened.current)
    dirty.current = false
    ctx?.actions.current?.close()
  }
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        ref={setPopup}
        onInputCapture={markDirty}
        onChangeCapture={markDirty}
        onClickCapture={markPick}
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid max-h-[calc(100dvh-2rem)] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 overflow-y-auto overscroll-contain -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-sm text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none sm:max-w-sm data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          className
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                className="absolute top-2 right-2"
                size="icon-sm"
              />
            }
          >
            <XIcon
            />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
      <AlertDialog open={asking} onOpenChange={(open) => !open && setAsking(false)}>
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Save the changes?</AlertDialogTitle>
            <AlertDialogDescription>You changed this form without saving it.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button variant="outline" onClick={discard}>No</Button>
            <Button onClick={saveNow}>Yes</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          Close
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "font-heading text-base leading-none font-medium",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
