"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertApp } from "@/lib/auth/session";
import { attempt, Problem, type Result } from "@/lib/prospecting/result";
import { parseInput } from "@/lib/user-error";
import { cleanKeyword, MARKET_CODES } from "@/lib/website/dataforseo-core";
import { planFromLookup, runLookup, savedLookup } from "@/lib/website/seo-lookup";
import { patchProject } from "@/lib/website/seo-projects";
import { cleanDomain } from "@/lib/website/seo-projects-core";
import { asProblem, assertSeoAdmin, memberProject, payingProject } from "./access";

/**
 * SEO › Look up a site and Keyword research. Anyone with the app opens what was looked up before; asking DataForSEO costs
 * money, so only admins do, and not twice within a week.
 */

const market = z.enum(MARKET_CODES);
const schema = z.object({ kind: z.enum(["site", "links", "keyword"]), target: z.string().trim().min(1, "Type something to look up").max(200), market });

/** Makes sure there is an answer (for admins: from this week), and says what it was saved under. */
export async function lookupAction(site: string, input: z.infer<typeof schema>): Promise<Result<{ target: string; market: string; paid: boolean }>> {
  return attempt(async () => {
    await memberProject(site);
    const me = await assertApp("seo");
    const v = parseInput(schema, input);
    const target = v.kind === "keyword" ? cleanKeyword(v.target) : cleanDomain(v.target);
    if (!target) throw new Problem(v.kind === "keyword" ? "Use up to 10 words and 80 letters, without symbols." : "Enter a website, such as microless.com.");
    const saved = await savedLookup(v.kind, target, v.kind === "links" ? "" : v.market);
    if (saved && (saved.fresh || me.role !== "admin")) return { target, market: v.market, paid: false };
    await runLookup(await payingProject(site), v.kind, target, v.market).catch(asProblem);
    revalidatePath("/seo", "layout");
    return { target, market: v.market, paid: true };
  });
}

/** Puts ticked searches of a saved lookup into the project's plan. */
export async function planFromLookupAction(site: string, id: number, keywords: string[]): Promise<Result<{ added: number }>> {
  return attempt(async () => {
    const project = await memberProject(site);
    const list = z.array(z.string().trim().min(1).max(200)).min(1).max(500).parse(keywords);
    const added = await planFromLookup(project, z.number().int().positive().parse(id), list).catch(asProblem);
    revalidatePath("/seo", "layout");
    return { added };
  });
}

export async function addCompetitorAction(site: string, domain: string): Promise<Result<null>> {
  return attempt(async () => {
    await assertSeoAdmin("add a competitor");
    const project = await memberProject(site);
    const clean = cleanDomain(z.string().max(200).parse(domain));
    if (!clean || clean === project.domain) throw new Problem("That is not another website.");
    if (project.competitors.length >= 15) throw new Problem("A project can have up to 15 competitors. Remove one in the project settings first.");
    if (!project.competitors.includes(clean)) await patchProject(project.id, { competitors: [...project.competitors, clean] });
    revalidatePath("/seo", "layout");
    return null;
  });
}
