"use client";

import { ChevronDown, CircleHelp, Download, LogOut, Moon, Sparkles, Sun, UserCog } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { toast } from "sonner";
import { logout } from "@/app/(auth)/login/actions";
import { ChangelogDot } from "@/components/changelog/seen";
import { promptInstall, useInstallMode } from "@/components/pwa/install";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { UserAvatar } from "@/components/user-avatar";

/** The person at the right end of the top bar: who they are here, their own settings, the theme, and the way out. */
export function UserMenu({ user, product, help }: { user: { name: string; email: string; role: string }; product: string; /** Where Help writes to. */ help: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const install = useInstallMode();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger data-punch-allow title={`${user.name}, ${user.role}`} aria-label="Your account" className="ms-1 flex h-8 items-center gap-1.5 rounded-lg px-1 text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50">
        <span className="relative">
          <UserAvatar name={user.name} size={24} />
          <ChangelogDot className="absolute -end-0.5 -top-0.5 ring-2 ring-card" />
        </span>
        <span className="max-w-32 truncate max-md:hidden">{user.name.split(" ")[0]}</span>
        <ChevronDown className="size-3.5 text-muted-foreground max-md:hidden" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="grid gap-0.5 py-1.5">
            <span className="truncate text-sm font-medium text-foreground">{user.name}</span>
            <span className="truncate font-normal">{user.email}</span>
            <span className="font-normal">{user.role}</span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/account" />}>
          <UserCog /> My account
        </DropdownMenuItem>
        <DropdownMenuItem closeOnClick={false} onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
          <Sun className="hidden dark:block" />
          <Moon className="dark:hidden" />
          <span className="dark:hidden">Dark screen</span>
          <span className="hidden dark:inline">Light screen</span>
        </DropdownMenuItem>
        <DropdownMenuItem render={<Link href="/changelog" />}>
          <Sparkles /> What&apos;s new
          <ChangelogDot className="ms-auto" />
        </DropdownMenuItem>
        <DropdownMenuItem render={<a href={help} />}>
          <CircleHelp /> Help: write to us
        </DropdownMenuItem>
        {install && (
          <DropdownMenuItem
            onClick={() => {
              if (install === "prompt") void promptInstall();
              else toast.message(`Put ${product} on your phone`, { description: "In Safari, tap Share, then Add to Home Screen.", duration: 12_000 });
            }}
          >
            <Download /> Install on this device
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <form action={logout}>
          <DropdownMenuItem render={<button type="submit" className="w-full" />}>
            <LogOut /> Sign out
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
