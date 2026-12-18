import { loadPlatformAdmin } from "@/platform/session";
import { PRODUCT } from "@/lib/product";
import { ConsoleFrame } from "./console-frame";

export const dynamic = "force-dynamic";
export const metadata = { title: { default: "Platform", template: "%s · Platform" } };

/**
 * The platform console: every company on this install, the packages and what the platform team did. Its own sign-in
 * (password and authenticator code) and its own database role; nothing here is part of any company's screens.
 */
export default async function PlatformLayout({ children }: { children: React.ReactNode }) {
  const admin = await loadPlatformAdmin();
  if (!admin) return <>{children}</>;
  return (
    <ConsoleFrame product={PRODUCT.name} admin={admin.name}>
      {children}
    </ConsoleFrame>
  );
}
