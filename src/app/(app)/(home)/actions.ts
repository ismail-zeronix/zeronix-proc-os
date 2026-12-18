"use server";

import { setTaskDone } from "@/app/(app)/tasks/actions";

/** "Done" on a task in the home's To do list: the same check and record as ticking it in Tasks. */
export async function finishTask(id: number) {
  await setTaskDone(id, true);
}
