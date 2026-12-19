import { checkBooks } from "@/lib/books-check";
import { dubaiToday, TZ } from "@/lib/dates";
import { eachOrg } from "./orgs";

const TICK_MS = 30 * 60_000;
/** Nobody works at this hour, so the numbers stand still. */
const FROM_HOUR = 2;
const g = globalThis as unknown as { __booksTimer?: NodeJS.Timeout; __booksRunning?: boolean };

const hourNow = (now: Date) => Number(now.toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: TZ }));

/**
 * The books of every company, once a night (lib/books-check.ts). The day done is saved per company, so a restart or the
 * next half hour repeats nothing, and a night that was missed is made up in the morning.
 */
async function tick(now = new Date()) {
  if (g.__booksRunning || hourNow(now) < FROM_HOUR) return;
  g.__booksRunning = true;
  try {
    const today = dubaiToday(now);
    await eachOrg(async () => {
      const r = await checkBooks(today);
      if (r?.off) console.log(`[books] ${r.off} checks off`);
    }, "books");
  } finally {
    g.__booksRunning = false;
  }
}

export function startBooksScheduler() {
  if (g.__booksTimer) return;
  g.__booksTimer = setInterval(() => void tick(), TICK_MS);
  g.__booksTimer.unref?.();
  setTimeout(() => void tick(), 90_000).unref?.();
  console.log("[books] the books of every company checked once a night");
}
