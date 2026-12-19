import { startBillingScheduler } from "./billing";
import { startBooksScheduler } from "./books";
import { startExportScheduler } from "./exports";
import { becomeLeader } from "./leader";
import { startNotifyScheduler } from "./notify";

const g = globalThis as unknown as { __workerStarted?: boolean };

/** Starts the background jobs in this process: trial and payment dates, the notification rules, the nightly books check and background downloads. */
export async function startWorker() {
  if (g.__workerStarted) return;
  g.__workerStarted = true;
  // only one process runs the jobs (worker/leader.ts); the others wait as standby
  await becomeLeader();
  startBillingScheduler();
  startNotifyScheduler();
  startBooksScheduler();
  startExportScheduler();
}
