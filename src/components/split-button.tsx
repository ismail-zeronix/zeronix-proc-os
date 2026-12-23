"use client";

import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuShortcut, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

export interface SplitChoice {
  label: string;
  icon?: React.ReactNode;
  /** The keys that do the same, shown on the right (for example "Ctrl Enter"). */
  keys?: string;
  onSelect: () => void;
  disabled?: boolean;
}

/**
 * The main action with its close variants one click away: "Issue invoice" and, behind the arrow, "Issue and send",
 * "Issue and print". The two halves read as one button; the arrow has its own name for screen readers.
 */
export function SplitButton({ children, choices, pending, disabled, title, onClick, size = "sm" }: { children: React.ReactNode; choices: SplitChoice[]; pending?: boolean; disabled?: boolean; title?: string; onClick: () => void; size?: "sm" | "default" }) {
  return (
    <div role="group" className="inline-flex items-stretch">
      <Button data-main-action size={size} pending={pending} disabled={disabled} onClick={onClick} title={title} className="rounded-r-none">
        {children}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={disabled || pending}
          render={<Button size={size === "sm" ? "icon-sm" : "icon"} className="rounded-l-none border-l border-l-primary-solid-foreground/25" aria-label="More ways to finish" title="More ways to finish" />}
        >
          <ChevronDown />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-52">
          {choices.map((c) => (
            <DropdownMenuItem key={c.label} disabled={c.disabled} onClick={c.onSelect}>
              {c.icon}
              {c.label}
              {c.keys && <DropdownMenuShortcut>{c.keys}</DropdownMenuShortcut>}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
