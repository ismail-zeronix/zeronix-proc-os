"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, schema } from "@/db";
import { assertCan } from "@/lib/access/guard";
import { loadAccess } from "@/lib/auth/session";
import { canSeeFile, viewerOf } from "@/lib/auth/visibility";
import { isFolder } from "@/lib/file-folders";
import { removeStoredFile } from "@/lib/files-store";
import { parseInput, UserError } from "@/lib/user-error";
import { isAdmin } from "@/modules/role-keys";

function refresh() {
  revalidatePath("/files");
  revalidatePath("/", "layout");
}

/** Only the person who uploaded a file, or an admin, can delete it. */
export async function deleteFile(id: number) {
  const me = await assertCan("files.cancel");
  const [f] = await db.select().from(schema.files).where(eq(schema.files.id, id));
  if (!f) return;
  if (f.uploadedBy !== me.id && !isAdmin(me.role)) throw new UserError("Only the person who uploaded this file, or an admin, can delete it.");
  await db.delete(schema.files).where(eq(schema.files.id, id));
  await removeStoredFile(f.storedName);
  refresh();
}

const editSchema = z.object({
  name: z.string().trim().min(1, "Give the file a name").max(200).optional(),
  folder: z.string().refine(isFolder, "Pick a folder").optional(),
  notes: z.string().trim().max(500).optional(),
});

/** Rename, move to another folder, or change the note: the person who uploaded it, or an admin (like delete). */
export async function updateFile(id: number, input: z.input<typeof editSchema>) {
  const me = await assertCan("files.edit");
  const access = await loadAccess();
  if (!access || !(await canSeeFile(viewerOf(access), id))) throw new UserError("That file no longer exists.");
  const [f] = await db.select({ uploadedBy: schema.files.uploadedBy }).from(schema.files).where(eq(schema.files.id, id));
  if (!f) throw new UserError("That file no longer exists.");
  if (f.uploadedBy !== me.id && !isAdmin(me.role)) throw new UserError("Only the person who uploaded this file, or an admin, can change it.");
  const d = parseInput(editSchema, input);
  await db.update(schema.files).set(d).where(eq(schema.files.id, id));
  refresh();
}
