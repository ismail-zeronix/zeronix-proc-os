"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt, Problem, type Result } from "@/lib/prospecting/result";
import { parseInput } from "@/lib/user-error";
import { cleanKeyword, MARKET_CODES, parseDomains } from "@/lib/website/dataforseo-core";
import { bingKeywords, readBingLinks, saveBing } from "@/lib/website/bing";
import { importAiSearch, importSearch, listProperties, saveGoogle } from "@/lib/website/gsc";
import { createProject, patchProject, setArchived, setProperty, type ProjectInput } from "@/lib/website/seo-projects";
import { MAX_TERMS_LENGTH, parsePhrases } from "@/lib/website/seo-projects-core";
import { dubaiDay } from "@/lib/website/traffic";
import { asProblem, assertSeoAdmin, memberProject } from "./access";

/** The SEO app's projects and the shared Google login. Admins only; `site` is the project's domain. */

const projectSchema = z.object({
  name: z.string().trim().min(2, "Enter a name").max(80),
  brandWords: z.string().max(500),
  market: z.enum(MARKET_CODES),
  terms: z.string().max(3000),
  competitors: z.string().max(2000),
});
export type ProjectForm = z.infer<typeof projectSchema>;

/** The form's text boxes as lists, checked. */
function projectInput(form: ProjectForm, domain: string): ProjectInput {
  const v = parseInput(projectSchema, form);
  const terms = parsePhrases(v.terms, 200);
  if (terms.join("|").length > MAX_TERMS_LENGTH) throw new Problem(`"What it sells" is too long: keep it under ${MAX_TERMS_LENGTH} characters in all.`);
  return { name: v.name, brandWords: parsePhrases(v.brandWords, 10), market: v.market, terms, competitors: parseDomains(v.competitors).filter((d) => d !== domain) };
}

export async function createProjectAction(input: ProjectForm & { domain: string }): Promise<Result<{ domain: string }>> {
  return attempt(async () => {
    await assertSeoAdmin("add a project");
    const domain = parseInput(z.string().trim().min(1, "Enter the website").max(200), input.domain);
    const made = await createProject(domain, projectInput(input, "")).catch(asProblem);
    if (made.competitors.includes(made.domain)) await patchProject(made.id, { competitors: made.competitors.filter((d) => d !== made.domain) });
    revalidatePath("/seo", "layout");
    return { domain: made.domain };
  });
}

export async function saveProjectAction(site: string, input: ProjectForm & { autoChecks: boolean }): Promise<Result<null>> {
  return attempt(async () => {
    await assertSeoAdmin();
    const project = await memberProject(site);
    await patchProject(project.id, { ...projectInput(input, project.domain), autoChecks: z.boolean().parse(input.autoChecks) });
    revalidatePath("/seo", "layout");
    return null;
  });
}

/** Chooses the Search Console property ("" = none). Another property clears the saved Google rows; the worker reads the new one within minutes. */
export async function setPropertyAction(site: string, property: string): Promise<Result<{ changed: boolean }>> {
  return attempt(async () => {
    await assertSeoAdmin();
    const project = await memberProject(site);
    const next = parseInput(z.string().trim().max(200), property);
    // only what the login really opens, so a typo is not found out tomorrow morning
    if (next && next !== project.gscProperty && !(await listProperties().catch(asProblem)).includes(next)) throw new Problem("The Google login cannot open that property.");
    const res = await setProperty(project, next).catch(asProblem);
    revalidatePath("/", "layout");
    return res;
  });
}

/** Imports the last 7 days now (the worker does the daily import and the first 16 months). */
export async function importGoogleAction(site: string): Promise<Result<{ rows: number }>> {
  return attempt(async () => {
    await assertSeoAdmin("run the import");
    const project = await memberProject(site);
    const back = (n: number) => dubaiDay(new Date(Date.now() - n * 86400_000));
    const rows = await importSearch(project, back(8), back(1)).catch(asProblem);
    await importAiSearch(project).catch((e: Error) => console.error(`[seo] ${project.domain}: Google AI import failed:`, e.message));
    revalidatePath("/", "layout");
    return { rows };
  });
}

export async function archiveProjectAction(site: string, archived: boolean): Promise<Result<null>> {
  return attempt(async () => {
    await assertSeoAdmin();
    await setArchived(await memberProject(site), z.boolean().parse(archived)).catch(asProblem);
    revalidatePath("/seo", "layout");
    return null;
  });
}

/** Saves a new key of the Google login every project shares (stored encrypted). */
export async function saveGoogleAction(key: string): Promise<Result<{ clientEmail: string }>> {
  return attempt(async () => {
    const me = await assertSeoAdmin();
    const { clientEmail } = await saveGoogle(parseInput(z.string().min(1, "Paste the key file").max(20_000), key), me.id).catch(asProblem);
    revalidatePath("/seo", "layout");
    return { clientEmail };
  });
}

/** Asks Google which properties the login opens. */
export async function testGoogleAction(): Promise<Result<{ properties: string[] }>> {
  return attempt(async () => {
    await assertSeoAdmin("test the login");
    return { properties: await listProperties().catch(asProblem) };
  });
}

// ---------- Bing Webmaster Tools (free) ----------

/** Saves the Bing API key once Bing accepted it ("" disconnects) and says which websites it opens. */
export async function saveBingAction(key: string): Promise<Result<{ sites: string[] }>> {
  return attempt(async () => {
    const me = await assertSeoAdmin();
    const sites = await saveBing(z.string().max(200).parse(key), me.id).catch(asProblem);
    revalidatePath("/seo", "layout");
    return { sites };
  });
}

/** Reads the links Bing knows now (also once a week). Free. */
export async function readBingLinksAction(site: string): Promise<Result<{ added: number; updated: number }>> {
  return attempt(async () => {
    const project = await memberProject(site);
    if (project.archivedAt) throw new Problem("This project is archived. Restore it first.");
    const res = await readBingLinks(project).catch(asProblem);
    revalidatePath("/seo", "layout");
    return res;
  });
}

/** Free related searches from Bing for one keyword. */
export async function bingKeywordsAction(site: string, keyword: string, market: string): Promise<Result<{ found: number }>> {
  return attempt(async () => {
    await memberProject(site);
    const clean = cleanKeyword(z.string().max(200).parse(keyword));
    if (!clean) throw new Problem("Use up to 10 words and 80 letters, without symbols.");
    const found = await bingKeywords(clean, z.enum(MARKET_CODES).parse(market)).catch(asProblem);
    revalidatePath("/seo", "layout");
    return { found };
  });
}
