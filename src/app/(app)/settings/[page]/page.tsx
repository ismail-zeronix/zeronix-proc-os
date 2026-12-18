import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SettingsPageView } from "@/components/settings/page-view";
import { orgPlan } from "@/lib/access/plan";
import { requireAccess } from "@/lib/auth/session";
import { pageValues } from "@/lib/settings/values";
import { SETTINGS, settingsFor } from "@/modules/settings";
import { SettingsPart } from "../parts";

export async function generateMetadata({ params }: PageProps<"/settings/[page]">): Promise<Metadata> {
  const { page } = await params;
  return { title: `${SETTINGS.find((p) => p.key === page)?.label ?? "Settings"} · Settings` };
}

/** One subject of Settings: its cards, drawn from src/modules/settings.ts with what this person may see and change. */
export default async function SettingsSubject({ params, searchParams }: PageProps<"/settings/[page]">) {
  const [{ page: key }, query, access] = await Promise.all([params, searchParams, requireAccess()]);
  const { locks } = await orgPlan(access.orgId);
  const page = settingsFor(access, new Set(Object.keys(locks).filter((k) => locks[k].hidden))).find((p) => p.key === key);
  if (!page) notFound();
  const { values, changed } = await pageValues(page, access);
  const edit = access.rights.has(page.edit);
  return (
    <SettingsPageView
      key={key}
      page={key}
      cards={page.cards.map((c) => ({ key: c.key, settings: (c.settings ?? []).map((s) => s.key) }))}
      values={values}
      changed={changed}
      see={!edit && !page.cards.some((c) => c.settings?.some((s) => s.right && access.rights.has(s.right)))}
      parts={Object.fromEntries(page.cards.flatMap((c) => (c.part ? [[c.key, <SettingsPart key={c.key} part={c.part} access={access} edit={edit} card={c} query={query} />]] : [])))}
    />
  );
}
