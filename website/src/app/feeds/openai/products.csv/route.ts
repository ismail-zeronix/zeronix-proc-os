import { getOpenAIFeed } from "@/lib/api";
import { feedResponse } from "@/lib/openai-feed";

/**
 * ChatGPT product feed, CSV (same rows as products.jsonl): organic search only, ads and checkout off. What goes in is
 * set in the portal (Website › Settings › ChatGPT product feed). Not submitted anywhere by itself.
 */
export async function GET(req: Request) {
  return feedResponse(await getOpenAIFeed(), "csv", req);
}

export const HEAD = GET;
