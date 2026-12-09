import { getOpenAIFeed } from "@/lib/api";
import { feedResponse } from "@/lib/openai-feed";

/**
 * ChatGPT product feed, JSON Lines (the main format): organic search only, ads and checkout off. What goes in is
 * set in the portal (Website › Settings › ChatGPT product feed). Not submitted anywhere by itself.
 */
export async function GET(req: Request) {
  return feedResponse(await getOpenAIFeed(), "jsonl", req);
}

export const HEAD = GET;
