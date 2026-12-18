"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertAccess, assertCan } from "@/lib/access/guard";
import { openWork, type FeatureStop } from "@/lib/access/open-work";
import { companyFeatures } from "@/lib/access/plan";
import { whyNot } from "@/lib/access/resolve";
import { audit } from "@/lib/audit";
import { brandChanged } from "@/lib/brand";
import { saveSeries, type SeriesInput } from "@/lib/doc-numbers";
import { type DocStyles, normalizeDocStyle } from "@/lib/doc-style";
import { parseLogoDataUrl } from "@/lib/logo";
import { currentOrgId, withOrg } from "@/lib/org";
import { getSettings, setSettings } from "@/lib/settings";
import { saveValues } from "@/lib/settings/values";
import { type BrandStyle, normalizeStyle } from "@/lib/signature";
import { parseInput, UserError } from "@/lib/user-error";
import { featureDef, FEATURES, isFeature, NUMBERS } from "@/modules";
import type { SettingValue } from "@/modules/settings";

// what is set here shows on every page: menus, forms, papers
const refresh = () => revalidatePath("/", "layout");

const valueSchema = z.record(z.string().max(60), z.union([z.string().max(10_000), z.number(), z.boolean(), z.array(z.string().max(200)).max(100)]));

/** Saves any settings of src/modules/settings.ts, all or none. Returns what they were, so the page can offer Undo. */
export async function saveSettings(values: Record<string, SettingValue>): Promise<Record<string, SettingValue>> {
  const access = await assertAccess("settings.edit", "books.edit");
  const before = await saveValues(access, parseInput(valueSchema, values));
  refresh();
  return before;
}

/* ---------- features ---------- */

/**
 * The owner's switch for one feature. It can only be used inside what the platform allows, and a feature that still holds
 * stock or open work stays on until that is finished.
 */
export async function switchFeature(key: string, on: boolean): Promise<{ stop: FeatureStop } | { also: string[] }> {
  const access = await assertAccess("settings.edit");
  if (!isFeature(key)) throw new UserError("That feature is not there any more.");
  const states = await companyFeatures(access.orgId);
  const state = states.find((f) => f.key === key)!;
  if (!state.allowed) throw new UserError(whyNot(state));
  // what goes off with it, because it needs it
  const also = on ? [] : FEATURES.filter((f) => f.needs === key && states.find((x) => x.key === f.key)!.on);
  if (!on && state.on)
    for (const k of [key, ...also.map((f) => f.key)]) {
      const stop = await openWork(k);
      if (stop) return { stop };
    }
  await withOrg(access.orgId, async (tx) => {
    await setSettings({ [`feature.${key}`]: on ? "on" : "off" }, access.user.id, tx);
    await audit(tx, { userId: access.user.id, action: "settings.feature", entity: "setting", summary: `${featureDef(key).label} switched ${on ? "on" : "off"}`, after: { [`feature.${key}`]: on ? "on" : "off" } });
  });
  refresh();
  return { also: also.map((f) => f.label) };
}

/* ---------- numbers ---------- */

const seriesSchema = z.object({ prefix: z.string().trim().max(12), year: z.enum(["none", "yyyy", "yy"]), digits: z.number().int(), yearly: z.boolean(), next: z.number().int(), reason: z.string().max(300).optional() });

/** How one document is numbered from the next one on. Returns the number the next one will get. */
export async function saveNumbers(key: string, input: SeriesInput): Promise<string> {
  const access = await assertAccess("settings.edit");
  const def = NUMBERS.find((n) => n.key === key);
  if (!def || (def.feature && !access.features.has(def.feature))) throw new UserError("That document is not there any more.");
  const d = parseInput(seriesSchema, input);
  const { next } = await withOrg(access.orgId, (tx) => saveSeries(tx, def.key, d, { id: access.user.id }));
  refresh();
  return next;
}

/* ---------- logo, signature, stamp and the look of papers and emails ---------- */

const IMAGES = {
  logo: { what: "logo", b64: "logoB64", mime: "logoMime" },
  logoDark: { what: "white logo", b64: "logoDarkB64", mime: "logoDarkMime" },
  signature: { what: "signature", b64: "signatureB64", mime: "signatureMime" },
  stamp: { what: "stamp", b64: "stampB64", mime: "stampMime" },
} as const;
export type BrandImage = keyof typeof IMAGES;

async function saveBrandRow(set: Partial<typeof schema.brandProfile.$inferInsert>, userId: number, summary: string) {
  await db
    .insert(schema.brandProfile)
    .values({ id: 1, ...set, updatedAt: new Date() })
    .onConflictDoUpdate({ target: schema.brandProfile.organizationId, set: { ...set, updatedAt: new Date() } });
  await audit(db, { userId, action: "settings.brand", entity: "settings", summary });
  await brandChanged();
  refresh();
}

/** Puts a picture on the papers and emails, or takes it away (null). */
export async function saveBrandImage(kind: BrandImage, dataUrl: string | null) {
  const me = await assertCan("settings.edit");
  const i = IMAGES[kind];
  if (!i) throw new UserError("Choose a picture.");
  const p = dataUrl ? parseLogoDataUrl(dataUrl, i.what) : { b64: "", mime: "" };
  await saveBrandRow({ [i.b64]: p.b64, [i.mime]: p.mime }, me.id, `${i.what[0].toUpperCase()}${i.what.slice(1)} ${dataUrl ? "changed" : "removed"}`);
}

const signatureSchema = z.object({ layout: z.enum(["left", "right", "top", "below"]), disclaimer: z.string().trim().max(600) });

/** How the signature under every email looks. What it says about the company comes from Settings › Company. */
export async function saveSignature(input: z.input<typeof signatureSchema> & { style: Partial<BrandStyle> }) {
  const me = await assertCan("settings.edit");
  const d = parseInput(signatureSchema, { layout: input.layout, disclaimer: input.disclaimer });
  const s = normalizeStyle(input.style);
  const style = { ...s, ...Object.fromEntries((["services", "partners", "contactHeading", "emails", "slogan", "greenNote"] as const).map((k) => [k, s[k].trim()])) };
  await saveBrandRow({ ...d, style }, me.id, "Email signature changed");
}

/**
 * The look of the papers: one style for all, and a separate one for quotes when `quote` is given. Cleaned through
 * normalizeDocStyle, so whatever is saved always prints.
 */
export async function saveDocStyles(input: { all: unknown; quote: unknown | null }) {
  const me = await assertCan("settings.edit");
  if (!input || typeof input !== "object" || !input.all) throw new UserError("Choose a design first.");
  const next: DocStyles = { all: normalizeDocStyle(input.all), quote: input.quote ? normalizeDocStyle(input.quote) : null };
  const json = JSON.stringify(next.quote ? next : { all: next.all });
  const before = (await getSettings()).doc_style;
  if (before === json) return;
  await withOrg(await currentOrgId(), async (tx) => {
    await setSettings({ doc_style: json }, me.id, tx);
    await audit(tx, { userId: me.id, action: "settings.doc_style", entity: "settings", summary: `Paper design: ${next.all.preset}${next.quote ? `, quotes ${next.quote.preset}` : ""}`, before: { doc_style: before }, after: { doc_style: json } });
  });
  refresh();
}
