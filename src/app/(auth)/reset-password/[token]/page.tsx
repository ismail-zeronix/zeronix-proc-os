import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { lookupReset } from "@/lib/auth/password-reset";
import { ResetForm } from "./reset-form";
import { AuthFrame } from "@/components/auth-frame";
import { PRODUCT } from "@/lib/product";

export const dynamic = "force-dynamic";
export const metadata = { title: `New password · ${PRODUCT.shortName}` };

/** A "forgot password" link: choose a new password, or why the link no longer works. */
export default async function ResetPasswordPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const info = await lookupReset(token);
  return (
    <AuthFrame>
      <Card className="w-full max-w-sm">
        <CardHeader>
          <CardTitle className="brand-heading text-xl">Choose a new password</CardTitle>
          <CardDescription>{info && !info.problem ? `for ${info.email}` : PRODUCT.name}</CardDescription>
        </CardHeader>
        <CardContent>
          {info && !info.problem ? (
            <ResetForm token={token} />
          ) : (
            <div className="grid gap-3 text-sm">
              <p className="text-muted-foreground">{info?.problem ?? "This link is not valid. Ask for a new one."}</p>
              <Link href="/forgot-password" className="font-medium hover:underline">
                Ask for a new link
              </Link>
            </div>
          )}
        </CardContent>
      </Card>
    </AuthFrame>
  );
}
