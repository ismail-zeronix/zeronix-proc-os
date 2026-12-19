import { logout } from "@/app/(auth)/login/actions";
import { BrandLogo } from "@/components/brand/graphics";
import { Button } from "@/components/ui/button";

/** What the team sees until the owner has finished the set-up: numbers, VAT and features are not decided yet. */
export function SetupWait({ company }: { company: string }) {
  return (
    <main className="mx-auto grid min-h-svh max-w-md content-center gap-4 p-4">
      <BrandLogo className="h-7 w-auto justify-self-start" />
      <div className="grid gap-2 rounded-lg border bg-card p-4">
        <h1 className="text-lg font-semibold text-heading">{company} is being set up</h1>
        <p className="text-sm text-muted-foreground">The owner is still filling in the company&apos;s details. You can start as soon as that is finished: open this page again later.</p>
        <form action={logout}>
          <Button type="submit" variant="outline" size="sm">
            Sign out
          </Button>
        </form>
      </div>
    </main>
  );
}
