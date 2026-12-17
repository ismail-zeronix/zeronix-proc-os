import { platformMailReady } from "@/lib/platform-mail";
import { LoginForm } from "./login-form";
import { AuthFrame } from "@/components/auth-frame";
import { PRODUCT } from "@/lib/product";

// Never prerender: whether the mailbox is set up is only known when the server runs.
export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; reset?: string }> }) {
  const { next, reset } = await searchParams;
  return (
    <AuthFrame>
      <LoginForm next={next} showLegal forgot={platformMailReady()} reset={reset === "1"} productName={PRODUCT.name} />
    </AuthFrame>
  );
}
