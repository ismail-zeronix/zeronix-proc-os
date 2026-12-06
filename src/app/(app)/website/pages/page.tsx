import { requireApp } from "@/lib/auth/session";
import { getHome } from "@/lib/website/settings";
import { HomeForm } from "./home-form";

export const metadata = { title: "Home page · Zeronix Website" };

/** Website › Home page: the words on the home page and in the header and footer (the address stays /website/pages). */
export default async function WebsitePagesPage() {
  const { user } = await requireApp("website");
  const home = await getHome();

  return (
    <div className="grid max-w-4xl gap-3">
      <div>
        <h1 className="text-sm font-semibold">Home page</h1>
        <p className="text-xs text-muted-foreground">
          The words on zeronixtech.com&apos;s home page and in its header and footer. The five banners are part of the site&apos;s design; categories and products come from the catalog.
          {user.role !== "admin" && " Only an admin can change them."}
        </p>
      </div>
      <HomeForm home={home} siteUrl={process.env.SITE_PUBLIC_URL ?? "https://zeronixtech.com"} canEdit={user.role === "admin"} />
    </div>
  );
}
