import { redirect } from "next/navigation";
import { platformCodeRequired } from "@/lib/auth/platform-code";
import { loadPlatformAdmin } from "@/platform/session";
import { PlatformLoginForm } from "./login-form";
import { PRODUCT } from "@/lib/product";

export const dynamic = "force-dynamic";
export const metadata = { title: "Platform sign-in" };

export default async function PlatformLogin() {
  if (await loadPlatformAdmin()) redirect("/platform");
  return (
    <main className="flex min-h-svh items-center justify-center bg-muted/40 p-4">
      <PlatformLoginForm productName={PRODUCT.name} needCode={platformCodeRequired()} />
    </main>
  );
}
