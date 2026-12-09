"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertApp } from "@/lib/auth/session";
import { attempt, Problem, type Result } from "@/lib/prospecting/result";
import { addGapIdeas, competitorGap, fillVolumes, orderRanks, saveDfs, testDfs } from "@/lib/website/dataforseo";
import { MARKET_CODES, parseDomains } from "@/lib/website/dataforseo-core";
import { parseSeeds } from "@/lib/website/dataforseo-extra";
import { addIdeas, addPrompt, addStarterPrompts, deletePrompt, findIdeas, findLinkGap, runAiCheck, setIdeasStatus, updateLinkProspect, updatePrompt } from "@/lib/website/dataforseo-tools";
import { checkProfile, startCrawl, startSpeed } from "@/lib/website/seo-audit";
import { parseInput } from "@/lib/user-error";

/**
 * Website › Settings › DataForSEO and the paid buttons on Website › SEO. Admins only: every button spends money (within
 * the monthly budget). Library errors are rethrown as Problem so production builds show their message.
 */

async function admin() {
  const me = await assertApp("website");
  if (me.role !== "admin") throw new Problem("Only an admin can use DataForSEO (it is paid per call).");
  return me;
}

const asProblem = (e: unknown): never => {
  throw new Problem((e as Error).message);
};

const saveSchema = z.object({
  login: z.string().trim().max(200),
  password: z.string().max(200),
  budgetUsd: z.number().min(0, "The budget cannot be negative").max(1000, "Keep the monthly budget under USD 1,000"),
  competitors: z.string().max(2000),
});

export async function saveDfsAction(input: z.infer<typeof saveSchema>): Promise<Result<{ competitors: number }>> {
  return attempt(async () => {
    const me = await admin();
    const v = parseInput(saveSchema, input);
    const saved = await saveDfs({ ...v, competitors: parseDomains(v.competitors) }, me.id).catch(asProblem);
    revalidatePath("/website/settings", "layout");
    return { competitors: saved.competitors.length };
  });
}

export async function testDfsAction(): Promise<Result<{ balance: number | null }>> {
  return attempt(async () => {
    await admin();
    return testDfs().catch(asProblem);
  });
}

export async function fillVolumesAction(): Promise<Result<{ updated: number; asked: number }>> {
  return attempt(async () => {
    await admin();
    const res = await fillVolumes().catch(asProblem);
    revalidatePath("/website/seo");
    return res;
  });
}

/** Orders a ranking check of the tracked keywords; the worker collects the results as they come in. */
export async function checkRanksAction(): Promise<Result<{ ordered: number; stopped: boolean }>> {
  return attempt(async () => {
    await admin();
    const res = await orderRanks().catch(asProblem);
    revalidatePath("/website/seo");
    return res;
  });
}

export async function startCrawlAction(): Promise<Result<{ started: boolean }>> {
  return attempt(async () => {
    await admin();
    const started = await startCrawl().catch(asProblem);
    revalidatePath("/website/seo");
    return { started };
  });
}

export async function startSpeedAction(): Promise<Result<{ pages: number }>> {
  return attempt(async () => {
    await admin();
    const pages = await startSpeed().catch(asProblem);
    revalidatePath("/website/seo");
    return { pages };
  });
}

export async function checkProfileAction(name: string): Promise<Result<{ found: boolean }>> {
  return attempt(async () => {
    await admin();
    const clean = parseInput(z.string().trim().min(2, "Enter the business name").max(200), name);
    const { found } = await checkProfile(clean).catch(asProblem);
    revalidatePath("/website/seo");
    return { found };
  });
}

export async function competitorGapAction(): Promise<Result<{ rows: number }>> {
  return attempt(async () => {
    await admin();
    const rows = await competitorGap().catch(asProblem);
    revalidatePath("/website/seo");
    return { rows: rows.length };
  });
}

export async function addGapIdeasAction(keywords: string[]): Promise<Result<{ added: number }>> {
  return attempt(async () => {
    await admin();
    const list = z.array(z.string().trim().min(1).max(200)).max(200).parse(keywords);
    const added = await addGapIdeas(list).catch(asProblem);
    revalidatePath("/website/seo");
    return { added };
  });
}

// ---------- keyword ideas, link prospects, AI answers (lib/website/dataforseo-tools.ts) ----------

const market = z.enum(MARKET_CODES);

const ideasSchema = z.object({ seeds: z.string().max(2000), market, cluster: z.string().trim().max(120) });

export async function findIdeasAction(input: z.infer<typeof ideasSchema>): Promise<Result<{ found: number; fresh: number }>> {
  return attempt(async () => {
    await admin();
    const v = parseInput(ideasSchema, input);
    const res = await findIdeas(parseSeeds(v.seeds), v.market, v.cluster).catch(asProblem);
    revalidatePath("/website/seo");
    return res;
  });
}

const ids = z.array(z.number().int().positive()).min(1).max(300);

export async function addIdeasAction(list: number[]): Promise<Result<{ added: number }>> {
  return attempt(async () => {
    await assertApp("website");
    const added = await addIdeas(ids.parse(list)).catch(asProblem);
    revalidatePath("/website/seo");
    return { added };
  });
}

export async function setIdeasStatusAction(list: number[], status: "new" | "dismissed"): Promise<Result<{ ok: true }>> {
  return attempt(async () => {
    await assertApp("website");
    await setIdeasStatus(ids.parse(list), z.enum(["new", "dismissed"]).parse(status));
    revalidatePath("/website/seo");
    return { ok: true as const };
  });
}

export async function findLinkGapAction(): Promise<Result<{ prospects: number; competitors: number }>> {
  return attempt(async () => {
    await admin();
    const res = await findLinkGap().catch(asProblem);
    revalidatePath("/website/seo");
    return res;
  });
}

const linkSchema = z.object({ id: z.number().int().positive(), status: z.enum(["new", "contacted", "listed", "skipped"]).optional(), notes: z.string().max(1000).optional() });

/** Anyone with the Website app works the link list (no paid call). */
export async function updateLinkProspectAction(input: z.infer<typeof linkSchema>): Promise<Result<{ ok: true }>> {
  return attempt(async () => {
    await assertApp("website");
    const { id, ...patch } = parseInput(linkSchema, input);
    await updateLinkProspect(id, patch);
    revalidatePath("/website/seo");
    return { ok: true as const };
  });
}

const promptSchema = z.object({ prompt: z.string().trim().min(10, "Write the question as a buyer would ask it").max(500), market });

export async function addPromptAction(input: z.infer<typeof promptSchema>): Promise<Result<{ ok: true }>> {
  return attempt(async () => {
    await assertApp("website");
    const v = parseInput(promptSchema, input);
    await addPrompt(v.prompt, v.market);
    revalidatePath("/website/seo");
    return { ok: true as const };
  });
}

export async function addStarterPromptsAction(): Promise<Result<{ added: number }>> {
  return attempt(async () => {
    await assertApp("website");
    const added = await addStarterPrompts();
    revalidatePath("/website/seo");
    return { added };
  });
}

export async function updatePromptAction(id: number, patch: { active?: boolean }): Promise<Result<{ ok: true }>> {
  return attempt(async () => {
    await assertApp("website");
    await updatePrompt(z.number().int().positive().parse(id), z.object({ active: z.boolean().optional() }).parse(patch));
    revalidatePath("/website/seo");
    return { ok: true as const };
  });
}

export async function deletePromptAction(id: number): Promise<Result<{ ok: true }>> {
  return attempt(async () => {
    await assertApp("website");
    await deletePrompt(z.number().int().positive().parse(id));
    revalidatePath("/website/seo");
    return { ok: true as const };
  });
}

/** Starts the AI answers check in the background (one call per question and engine); results show on reload. */
export async function runAiCheckAction(): Promise<Result<{ started: true }>> {
  return attempt(async () => {
    await admin();
    await testDfs().catch(asProblem); // fail fast on a bad login before going to the background
    void runAiCheck()
      .then((r) => console.log(`[website] AI answers: ${r.asked} asked, ${r.mentioned} name us${r.stopped ? ", stopped at the budget" : ""}`))
      .catch((e: Error) => console.error("[website] AI answers check failed:", e.message));
    return { started: true as const };
  });
}
