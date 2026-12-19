"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { attempt, type Result } from "@/lib/prospecting/result";
import { refreshLinks } from "@/lib/website/backlinks";
import { addGapIdeas, competitorGap, fillVolumes, orderRanks, saveDfs, testDfs } from "@/lib/website/dataforseo";
import { MARKET_CODES } from "@/lib/website/dataforseo-core";
import { parseSeeds } from "@/lib/website/dataforseo-extra";
import { addIdeas, addPrompt, addStarterPrompts, deletePrompt, findIdeas, findLinkGap, runAiCheck, setIdeasStatus, updateLinkProspect, updatePrompt } from "@/lib/website/dataforseo-tools";
import { checkProfile, startCrawl, startSpeed } from "@/lib/website/seo-audit";
import { priceOf } from "@/lib/website/dfs-price";
import { PAID_JOBS, type JobPrice } from "@/lib/website/dfs-guard-core";
import { parseInput } from "@/lib/user-error";
import { asProblem, assertSeoAdmin, memberProject, payingProject } from "./access";

/**
 * SEO › Settings › DataForSEO, and the buttons of one project (`site` is its domain). The paid ones are for admins only:
 * each spends money, within the one monthly budget. Library errors are rethrown as Problem so production builds show
 * their message.
 */

const saveSchema = z.object({
  login: z.string().trim().max(200),
  password: z.string().max(200),
  budgetUsd: z.number().min(0, "The budget cannot be negative").max(1000, "Keep the monthly budget under USD 1,000"),
  dailyUsd: z.number().min(0, "The daily limit cannot be negative").max(1000),
});

export async function saveDfsAction(input: z.infer<typeof saveSchema>): Promise<Result<null>> {
  return attempt(async () => {
    const me = await assertSeoAdmin();
    const v = parseInput(saveSchema, input);
    await saveDfs(v, me.id).catch(asProblem);
    revalidatePath("/seo", "layout");
    return null;
  });
}

export async function testDfsAction(): Promise<Result<{ balance: number | null }>> {
  return attempt(async () => {
    await assertSeoAdmin();
    return testDfs().catch(asProblem);
  });
}

/** What a bulk button will cost and when it last ran; refuses what the limits would stop anyway. */
export async function priceAction(site: string, job: string): Promise<Result<JobPrice>> {
  return attempt(async () => {
    const project = await payingProject(site);
    return priceOf(project, z.enum(PAID_JOBS).parse(job)).catch(asProblem);
  });
}

export async function fillVolumesAction(site: string): Promise<Result<{ updated: number; asked: number }>> {
  return attempt(async () => {
    const project = await payingProject(site);
    const res = await fillVolumes(project).catch(asProblem);
    revalidatePath("/seo", "layout");
    return res;
  });
}

/** Orders a ranking check of the tracked keywords; the worker collects the results as they come in. */
export async function checkRanksAction(site: string): Promise<Result<{ ordered: number; stopped: boolean }>> {
  return attempt(async () => {
    const project = await payingProject(site);
    const res = await orderRanks(project).catch(asProblem);
    revalidatePath("/seo", "layout");
    return res;
  });
}

export async function startCrawlAction(site: string): Promise<Result<{ started: boolean }>> {
  return attempt(async () => {
    const project = await payingProject(site);
    const started = await startCrawl(project).catch(asProblem);
    revalidatePath("/seo", "layout");
    return { started };
  });
}

export async function startSpeedAction(site: string): Promise<Result<{ pages: number }>> {
  return attempt(async () => {
    const project = await payingProject(site);
    const pages = await startSpeed(project).catch(asProblem);
    revalidatePath("/seo", "layout");
    return { pages };
  });
}

export async function checkProfileAction(site: string, name: string): Promise<Result<{ found: boolean }>> {
  return attempt(async () => {
    const project = await payingProject(site);
    const clean = parseInput(z.string().trim().min(2, "Enter the business name").max(200), name);
    const { found } = await checkProfile(project, clean).catch(asProblem);
    revalidatePath("/seo", "layout");
    return { found };
  });
}

export async function competitorGapAction(site: string): Promise<Result<{ rows: number }>> {
  return attempt(async () => {
    const project = await payingProject(site);
    const rows = await competitorGap(project).catch(asProblem);
    revalidatePath("/seo", "layout");
    return { rows: rows.length };
  });
}

export async function addGapIdeasAction(site: string, keywords: string[]): Promise<Result<{ added: number }>> {
  return attempt(async () => {
    const project = await payingProject(site);
    const list = z.array(z.string().trim().min(1).max(200)).max(200).parse(keywords);
    const added = await addGapIdeas(project, list).catch(asProblem);
    revalidatePath("/seo", "layout");
    return { added };
  });
}

// ---------- keyword ideas, link prospects, AI answers (lib/website/dataforseo-tools.ts) ----------

const market = z.enum(MARKET_CODES);

const ideasSchema = z.object({ seeds: z.string().max(2000), market, cluster: z.string().trim().max(120) });

export async function findIdeasAction(site: string, input: z.infer<typeof ideasSchema>): Promise<Result<{ found: number; fresh: number }>> {
  return attempt(async () => {
    const project = await payingProject(site);
    const v = parseInput(ideasSchema, input);
    const res = await findIdeas(project, parseSeeds(v.seeds), v.market, v.cluster).catch(asProblem);
    revalidatePath("/seo", "layout");
    return res;
  });
}

const ids = z.array(z.number().int().positive()).min(1).max(300);

export async function addIdeasAction(site: string, list: number[]): Promise<Result<{ added: number }>> {
  return attempt(async () => {
    const project = await memberProject(site);
    const added = await addIdeas(project, ids.parse(list)).catch(asProblem);
    revalidatePath("/seo", "layout");
    return { added };
  });
}

export async function setIdeasStatusAction(site: string, list: number[], status: "new" | "dismissed"): Promise<Result<{ ok: true }>> {
  return attempt(async () => {
    const project = await memberProject(site);
    await setIdeasStatus(project, ids.parse(list), z.enum(["new", "dismissed"]).parse(status));
    revalidatePath("/seo", "layout");
    return { ok: true as const };
  });
}

export async function findLinkGapAction(site: string): Promise<Result<{ prospects: number; competitors: number }>> {
  return attempt(async () => {
    const project = await payingProject(site);
    const res = await findLinkGap(project).catch(asProblem);
    revalidatePath("/seo", "layout");
    return res;
  });
}

/** Reads every link to the website now (also runs once a week). */
export async function refreshLinksAction(site: string): Promise<Result<Awaited<ReturnType<typeof refreshLinks>>>> {
  return attempt(async () => {
    const project = await payingProject(site);
    const res = await refreshLinks(project).catch(asProblem);
    revalidatePath("/seo", "layout");
    return res;
  });
}

const linkSchema = z.object({ id: z.number().int().positive(), status: z.enum(["new", "contacted", "listed", "skipped"]).optional(), notes: z.string().max(1000).optional() });

/** Anyone with the SEO app works the link list (no paid call). */
export async function updateLinkProspectAction(site: string, input: z.infer<typeof linkSchema>): Promise<Result<{ ok: true }>> {
  return attempt(async () => {
    const project = await memberProject(site);
    const { id, ...patch } = parseInput(linkSchema, input);
    await updateLinkProspect(project, id, patch);
    revalidatePath("/seo", "layout");
    return { ok: true as const };
  });
}

const promptSchema = z.object({ prompt: z.string().trim().min(10, "Write the question as a buyer would ask it").max(500), market });

export async function addPromptAction(site: string, input: z.infer<typeof promptSchema>): Promise<Result<{ ok: true }>> {
  return attempt(async () => {
    const project = await memberProject(site);
    const v = parseInput(promptSchema, input);
    await addPrompt(project, v.prompt, v.market);
    revalidatePath("/seo", "layout");
    return { ok: true as const };
  });
}

export async function addStarterPromptsAction(site: string): Promise<Result<{ added: number }>> {
  return attempt(async () => {
    const project = await memberProject(site);
    const added = await addStarterPrompts(project);
    revalidatePath("/seo", "layout");
    return { added };
  });
}

export async function updatePromptAction(site: string, id: number, patch: { active?: boolean }): Promise<Result<{ ok: true }>> {
  return attempt(async () => {
    const project = await memberProject(site);
    await updatePrompt(project, z.number().int().positive().parse(id), z.object({ active: z.boolean().optional() }).parse(patch));
    revalidatePath("/seo", "layout");
    return { ok: true as const };
  });
}

export async function deletePromptAction(site: string, id: number): Promise<Result<{ ok: true }>> {
  return attempt(async () => {
    const project = await memberProject(site);
    await deletePrompt(project, z.number().int().positive().parse(id));
    revalidatePath("/seo", "layout");
    return { ok: true as const };
  });
}

/** Starts the AI answers check in the background (one call per question and engine); results show on reload. */
export async function runAiCheckAction(site: string): Promise<Result<{ started: true }>> {
  return attempt(async () => {
    const project = await payingProject(site);
    await testDfs().catch(asProblem); // fail fast on a bad login before going to the background
    void runAiCheck(project)
      .then((r) => console.log(`[seo] ${project.domain}: AI answers, ${r.asked} asked, ${r.mentioned} name us${r.stopped ? ", stopped at the budget" : ""}`))
      .catch((e: Error) => console.error("[seo] AI answers check failed:", e.message));
    return { started: true as const };
  });
}
