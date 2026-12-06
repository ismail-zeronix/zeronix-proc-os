import { requireSettings } from "@/lib/settings/access";
import { getBlogSettings } from "@/lib/website/settings";
import { publicPosts } from "@/lib/website/site-posts";
import { SettingsCard, StatusPill } from "../card";
import { BlogForm } from "../blog-form";

export const metadata = { title: "Blog · Website settings" };

/** The blog's "Trending searches" box: what it shows now, plus the owner's pins and hidden searches. */
export default async function BlogSettingsPage() {
  await requireSettings("website-blog");
  const [settings, now] = await Promise.all([getBlogSettings(), publicPosts({ kind: "blog" })]);
  const live = now.trending ?? [];
  return (
    <SettingsCard section="website-blog" status={<StatusPill tone={live.length ? "ok" : "warn"}>{live.length ? `${live.length} searches shown` : "Nothing to show yet"}</StatusPill>}>
      <BlogForm canEdit site={(process.env.SITE_PUBLIC_URL || "https://zeronixtech.com").replace(/\/+$/, "")} pins={settings.pins.map((p) => `${p.label} | ${p.href}`).join("\n")} hidden={settings.hidden.join("\n")} live={live} />
    </SettingsCard>
  );
}
