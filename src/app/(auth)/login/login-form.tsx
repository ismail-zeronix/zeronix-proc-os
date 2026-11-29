"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { login } from "./actions";

export function LoginForm({
  next,
  showLegal = false,
  forgot = false,
  reset = false,
  productName,
}: {
  /** lib/product.ts, read on the server (the browser bundle does not know which install it is) */
  productName: string;
  next?: string;
  /** the SaaS install links its terms and privacy notice */
  showLegal?: boolean;
  /** the platform mailbox is set up: "Forgot password?" emails a link */
  forgot?: boolean;
  /** just back from setting a new password */
  reset?: boolean;
}) {
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <Card className="w-full max-w-sm">
      {showLegal ? (
        // the SaaS install: the brand panel beside it carries the mark and the name (components/auth-frame.tsx)
        <CardHeader>
          <CardTitle className="brand-heading text-2xl">Sign in</CardTitle>
          <CardDescription>to your company&apos;s workspace</CardDescription>
        </CardHeader>
      ) : (
        <CardHeader>
          {/* eslint-disable-next-line @next/next/no-img-element -- a tiny static SVG, nothing to optimise */}
          <img src="/icons/zeronix-mark.svg" alt="" width={40} height={40} className="mb-2 size-10 rounded-lg" />
          <CardTitle className="text-xl">{productName}</CardTitle>
          <CardDescription>Sign in to continue.</CardDescription>
        </CardHeader>
      )}
      <CardContent>
        <form action={action} className="grid gap-4">
          <input type="hidden" name="next" value={next ?? ""} />
          {reset && !state?.error && (
            <p className="rounded-md bg-success-subtle px-3 py-2 text-sm text-success-fg">Password changed. Sign in with your new password.</p>
          )}
          <div className="grid gap-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" name="email" type="email" autoComplete="username" required autoFocus />
          </div>
          <div className="grid gap-2">
            <div className="flex items-baseline justify-between">
              <Label htmlFor="password">Password</Label>
              {forgot && (
                <a href="/forgot-password" className="text-xs text-muted-foreground hover:underline">
                  Forgot password?
                </a>
              )}
            </div>
            <Input id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
          <Button type="submit" pending={pending} className="w-full">
            {pending ? "Signing in…" : "Sign in"}
          </Button>
        </form>
        {showLegal && (
          <>
            {/* the SaaS install: new companies ask for a trial (the platform console approves it) */}
            <p className="mt-4 text-sm">
              New to {productName}?{" "}
              <a href="/request-trial" className="font-medium text-primary hover:underline">
                Request a free trial
              </a>
            </p>
            <p className="mt-3 flex gap-3 text-xs text-muted-foreground">
              <a href="/legal/terms" className="hover:underline">
                Terms
              </a>
              <a href="/legal/privacy" className="hover:underline">
                Privacy
              </a>
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
