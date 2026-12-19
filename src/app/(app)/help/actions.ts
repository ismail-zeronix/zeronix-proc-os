"use server";

import type { HelpText } from "@/lib/help";
import { myHelp } from "./data";

/** For the panel and the search, which ask once and keep it. */
export async function loadHelp(): Promise<HelpText[]> {
  return myHelp();
}
