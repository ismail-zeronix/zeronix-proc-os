import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

/**
 * A banner inside a page or a dialog: a tinted box in one of the status tones (globals.css tokens), with an optional
 * icon first. The text says what happened; the colour only supports it.
 */
const alertVariants = cva(
  "flex items-start gap-2.5 rounded-lg border px-3 py-2.5 text-sm [&>svg]:mt-0.5 [&>svg]:size-4 [&>svg]:shrink-0",
  {
    variants: {
      tone: {
        neutral: "border-border bg-muted text-foreground [&>svg]:text-muted-foreground",
        info: "border-info/25 bg-info-subtle text-info-fg",
        success: "border-success/25 bg-success-subtle text-success-fg",
        warning: "border-warning/35 bg-warning-subtle text-warning-fg",
        danger: "border-danger/25 bg-danger-subtle text-danger-fg",
        ai: "border-ai/25 bg-ai-subtle text-ai-fg",
      },
    },
    defaultVariants: { tone: "neutral" },
  }
)

function Alert({ className, tone, role, ...props }: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return <div data-slot="alert" role={role ?? (tone === "danger" || tone === "warning" ? "alert" : "status")} className={cn(alertVariants({ tone }), className)} {...props} />
}

function AlertTitle({ className, ...props }: React.ComponentProps<"p">) {
  return <p data-slot="alert-title" className={cn("font-medium", className)} {...props} />
}

function AlertDescription({ className, ...props }: React.ComponentProps<"p">) {
  return <p data-slot="alert-description" className={cn("text-[0.8125rem] opacity-90", className)} {...props} />
}

export { Alert, AlertTitle, AlertDescription, alertVariants }
