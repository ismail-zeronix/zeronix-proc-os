"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isPunchedIn, loadAccess, NOT_PUNCHED_IN } from "@/lib/auth/session";
import { attempt, Problem, type Result } from "@/lib/prospecting/result";
import { allFolders, createFolder, deleteFolder, deleteUnusedMedia, folderTrail, listFolders, listMedia, moveMedia, renameFolder, updateMedia, type MediaFolder, type MediaRow, type MediaView } from "@/lib/website/media-library";

/** Admin › Media library, and the "Choose from library" picker in the Website app's picture fields. */

async function assertMedia() {
  const access = await loadAccess();
  if (!access || !(access.apps.includes("website") || access.apps.includes("admin"))) throw new Problem("You do not have access to this");
  if (!(await isPunchedIn(access.user.id))) throw new Problem(NOT_PUNCHED_IN);
  return access.user;
}

const done = () => revalidatePath("/admin/media");

export interface PickPage {
  rows: MediaRow[];
  total: number;
  /** The folders inside the open folder, and the path to it (top first). */
  folders: MediaFolder[];
  trail: { id: number; name: string }[];
}

/** One page of pictures for the picker (newest first), in a folder (null = the top of the library). */
export async function pickMediaAction(input: { q?: string; page?: number; view?: MediaView; folder?: number | null }): Promise<Result<PickPage>> {
  return attempt(async () => {
    await assertMedia();
    const p = z
      .object({ q: z.string().max(100).optional(), page: z.number().int().min(1).max(10_000).optional(), view: z.enum(["all", "unused"]).optional(), folder: z.number().int().positive().nullable().optional() })
      .parse(input);
    const folder = p.folder ?? null;
    const [list, folders, trail] = await Promise.all([listMedia({ ...p, folder, pageSize: 24 }), p.q ? Promise.resolve([]) : listFolders(folder), folderTrail(folder)]);
    return { ...list, folders, trail };
  });
}

const problem = (e: Error): never => {
  throw new Problem(e.message);
};

export async function createFolderAction(name: string, parentId: number | null): Promise<Result<number>> {
  return attempt(async () => {
    const user = await assertMedia();
    const p = z.object({ name: z.string().max(100), parentId: z.number().int().positive().nullable() }).parse({ name, parentId });
    const id = await createFolder(p.name, p.parentId, user.id).catch(problem);
    done();
    return id;
  });
}

export async function renameFolderAction(id: number, name: string): Promise<Result<undefined>> {
  return attempt(async () => {
    await assertMedia();
    await renameFolder(z.number().int().positive().parse(id), z.string().max(100).parse(name)).catch(problem);
    done();
    return undefined;
  });
}

export async function deleteFolderAction(id: number): Promise<Result<undefined>> {
  return attempt(async () => {
    await assertMedia();
    await deleteFolder(z.number().int().positive().parse(id)).catch(problem);
    done();
    return undefined;
  });
}

/** Files pictures in a folder (null = the top of the library). */
export async function moveMediaAction(ids: number[], folderId: number | null): Promise<Result<number>> {
  return attempt(async () => {
    await assertMedia();
    const n = await moveMedia(z.array(z.number().int().positive()).min(1).max(200).parse(ids), z.number().int().positive().nullable().parse(folderId)).catch(problem);
    done();
    return n;
  });
}

/** Every folder with its path, for "Move to". */
export async function allFoldersAction(): Promise<Result<{ id: number; path: string }[]>> {
  return attempt(async () => {
    await assertMedia();
    return allFolders();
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
