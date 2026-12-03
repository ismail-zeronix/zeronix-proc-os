"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isPunchedIn, loadAccess, NOT_PUNCHED_IN } from "@/lib/auth/session";
import { attempt, Problem, type Result } from "@/lib/prospecting/result";
import { deleteUnusedMedia, listMedia, updateMedia, type MediaRow, type MediaView } from "@/lib/website/media-library";

/** Admin › Media library, and the "Choose from library" picker in the Website app's picture fields. */

async function assertMedia() {
  const access = await loadAccess();
  if (!access || !(access.apps.includes("website") || access.apps.includes("admin"))) throw new Problem("You do not have access to this");
  if (!(await isPunchedIn(access.user.id))) throw new Problem(NOT_PUNCHED_IN);
  return access.user;
}

const done = () => revalidatePath("/admin/media");

/** One page of pictures for the picker (newest first). */
export async function pickMediaAction(input: { q?: string; page?: number; view?: MediaView }): Promise<Result<{ rows: MediaRow[]; total: number }>> {
  return attempt(async () => {
    await assertMedia();
    const p = z.object({ q: z.string().max(100).optional(), page: z.number().int().min(1).max(10_000).optional(), view: z.enum(["all", "unused"]).optional() }).parse(input);
    return listMedia({ ...p, pageSize: 24 });
  });
}

export async function updateMediaAction(id: number, alt: string, source: string): Promise<Result<undefined>> {
  return attempt(async () => {
    await assertMedia();
    const p = z.object({ id: z.number().int().positive(), alt: z.string().trim().max(300, "Keep the description under 300 characters"), source: z.string().trim().max(200) }).parse({ id, alt, source });
    await updateMedia(p.id, p);
    done();
    return undefined;
  });
}

export async function deleteMediaAction(ids: number[]): Promise<Result<number>> {
  return attempt(async () => {
    await assertMedia();
    const list = z.array(z.number().int().positive()).min(1).max(200).parse(ids);
    const n = await deleteUnusedMedia(list).catch((e: Error) => {
      throw new Problem(e.message);
    });
    done();
    return n;
  });
}
