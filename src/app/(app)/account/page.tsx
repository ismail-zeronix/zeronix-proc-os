import { eq } from "drizzle-orm";
import { KeyRound, PenLine } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { UrlTabs } from "@/components/url-tabs";
import { UserAvatar } from "@/components/user-avatar";
import { db, schema } from "@/db";
import { requireAccess } from "@/lib/auth/session";
import { getBrand } from "@/lib/brand";
import { PasswordForm, SignOutEverywhere } from "./password-form";
import { SignatureCard } from "./signature-card";

export const metadata = { title: "My account" };

export default async function AccountPage({ searchParams }: PageProps<"/account">) {
  const { user, role } = await requireAccess();
  const { tab } = await searchParams;
  const [{ version, ...brand }, [profile]] = await Promise.all([
    getBrand(),
    db
      .select({ jobTitle: schema.users.jobTitle, phone: schema.users.phone, mobile: schema.users.mobile })
      .from(schema.users)
      .where(eq(schema.users.id, user.id)),
  ]);

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <UserAvatar name={user.name} size={32} />
        <div className="grid min-w-0 leading-tight">
          <h1 className="truncate text-base font-semibold">My account</h1>
          <span className="truncate text-xs text-muted-foreground">
            {user.name} · {user.email}
          </span>
        </div>
        <Badge variant="outline">{role.label}</Badge>
      </div>
      <UrlTabs
        initial={tab}
        tabs={[
          {
            key: "signature",
            label: "Email signature",
            icon: <PenLine />,
            content: (
              <Card>
                <CardHeader>
                  <CardTitle>My email signature</CardTitle>
                  <CardDescription>Added to every paper you email from here.</CardDescription>
                </CardHeader>
                <CardContent>
                  <SignatureCard
                    brand={brand}
                    version={version}
                    name={user.name}
                    email={user.email}
                    initial={profile ?? { jobTitle: "", phone: "", mobile: "" }}
                  />
                </CardContent>
              </Card>
            ),
          },
          {
            key: "security",
            label: "Password",
            icon: <KeyRound />,
            content: (
              <Card>
                <CardHeader>
                  <CardTitle>Change your password</CardTitle>
                  <CardDescription>
                    Use at least 8 characters. After 5 wrong passwords in a row, signing in is blocked for 15 minutes.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid gap-6">
                    <PasswordForm />
                    <SignOutEverywhere />
                  </div>
                </CardContent>
              </Card>
            ),
          },
        ]}
      />
    </div>
  );
}
