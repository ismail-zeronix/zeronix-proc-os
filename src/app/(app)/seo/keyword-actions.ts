"use server";

import { revalidatePath } from "next/cache";
import { dayString } from "@/lib/validation";
import { z } from "zod";
import { attempt, Problem, type Result } from "@/lib/prospecting/result";
import { addSearches, deleteKeyword, importKeywords, setKeywordStatus, setKeywordTracked } from "@/lib/website/keywords";
import { parseInput } from "@/lib/user-error";
import { memberProject } from "./access";

/** SEO › Keywords: import a project's keyword plan, move a keyword along, or drop it. Anyone with the SEO app; `site` is the project's domain. */

export async function importKeywordsAction(site: string, form: FormData): Promise<Result<{ added: number; updated: number; skipped: number }>> {
  return attempt(async () => {
    const project = await memberProject(site);
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) throw new Problem("Choose a .csv file");
    if (file.size > 2 * 1024 * 1024) throw new Problem("The file can be up to 2 MB");
    const res = await importKeywords(project, await file.text());
    if (!res.added && !res.updated) throw new Problem("No keywords found. The file needs a column named \"keyword\".");
    revalidatePath("/seo", "layout");
    return res;
  });
}

const statusSchema = z.object({
  id: z.number().int().positive(),
  status: z.enum(["idea", "planned", "writing", "draft", "published"]),
  plannedFor: dayString().nullable(),
});

export async function setKeywordStatusAction(site: string, input: z.infer<typeof statusSchema>): Promise<Result<null>> {
  return attempt(async () => {
    const project = await memberProject(site);
    const v = parseInput(statusSchema, input);
    await setKeywordStatus(project, v.id, v.status, v.plannedFor);
    revalidatePath("/seo", "layout");
    return null;
  });
}

/** In or out of the weekly ranking check. */
export async function setKeywordTrackedAction(site: string, id: number, tracked: boolean): Promise<Result<null>> {
  return attempt(async () => {
    const project = await memberProject(site);
    await setKeywordTracked(project, z.number().int().positive().parse(id), z.boolean().parse(tracked));
    revalidatePath("/seo", "layout");
    return null;
  });
}

const searchSchema = z.object({ query: z.string().trim().min(1).max(200), page: z.string().startsWith("/").max(300) });

export async function addSearchAction(site: string, input: z.infer<typeof searchSchema>): Promise<Result<{ added: number }>> {
  return attempt(async () => {
    const project = await memberProject(site);
    const added = await addSearches(project, [parseInput(searchSchema, input)]);
    revalidatePath("/seo", "layout");
    return { added };
  });
}

export async function deleteKeywordAction(site: string, id: number): Promise<Result<null>> {
  return attempt(async () => {
    const project = await memberProject(site);
    await deleteKeyword(project, z.number().int().positive().parse(id));
    revalidatePath("/seo", "layout");
    return null;
  });
}
