import { type NextRequest } from "next/server";
import { loadAccess } from "@/lib/auth/session";
import { lastOpenAIFeedCheck, portalOpenAIFeed } from "@/lib/website/openai-feed";
import { issuesCsv, toCsv, toJsonl } from "@/lib/website/openai-feed-core";

/**
 * Website › Settings › ChatGPT product feed: Download JSONL / Download CSV / Export validation report, through the
 * background download queue (ExportButton, lib/export-urls.ts). Built from the live catalogue (a few hundred products),
 * so it works while the public feed is switched off. Website app users only.
 */
export async function GET(req: NextRequest) {
  const access = await loadAccess();
  if (!access?.apps.includes("website")) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const format = req.nextUrl.searchParams.get("format");
  const day = new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10);
  const file = (body: string, type: string, name: string) =>
    new Response(body, {
      headers: {
        "Cache-Control": "no-store",
        "Content-Type": `${type}; charset=utf-8`,
        "Content-Disposition": `attachment; filename="${name}"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  if (format === "report") {
    const check = await lastOpenAIFeedCheck();
    if (!check) return Response.json({ error: "Press Validate first" }, { status: 404 });
    return file(issuesCsv(check.issues, check.at), "text/csv", `chatgpt-feed-report-${day}.csv`);
  }
  if (format !== "csv" && format !== "jsonl") return Response.json({ error: "format must be jsonl, csv or report" }, { status: 400 });
  const records = await portalOpenAIFeed();
  return format === "csv" ? file(toCsv(records), "text/csv", `zeronixtech-chatgpt-products-${day}.csv`) : file(toJsonl(records), "application/jsonl", `zeronixtech-chatgpt-products-${day}.jsonl`);
}
