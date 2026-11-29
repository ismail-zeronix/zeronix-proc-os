import { redirect } from "next/navigation";
import { isSetupComplete } from "@/lib/auth/setup";
import { platformMailReady } from "@/lib/platform-mail";
import { LoginForm } from "./login-form";
import { AuthFrame } from "@/components/auth-frame";
import { PRODUCT } from "@/lib/product";

// Never prerender: the build has no database to check for the first admin.
export const dynamic = "force-dynamic";
export const metadata = { title: `Sign in · ${PRODUCT.shortName}` };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  // a multi-tenant install has no first-run setup (and, before sign-in, no organisation to count users in)
  if (process.env.MULTI_TENANT !== "true" && !(await isSetupComplete())) redirect("/setup");
  const { next, reset } = await searchParams;
  return (
    <AuthFrame>
      <LoginForm next={next} showLegal={process.env.MULTI_TENANT === "true"} forgot={platformMailReady()} reset={reset === "1"} productName={PRODUCT.name} />
    </AuthFrame>
  );
}
