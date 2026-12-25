import { getPreferenceValues } from "@raycast/api";
import { FetchLike, searchLiveWebResults } from "../lib/api";

export type Input = {
  /**
   * Search query string to look up fresh web facts, documentation, news, or citations.
   */
  query: string;
  /**
   * Maximum number of web search results to return (1-15). Defaults to 8.
   */
  limit?: number;
};

export async function executeSearchLiveWebTool(
  input: Input,
  apiKey: string,
  fetchImpl?: FetchLike,
): Promise<Array<{ title: string; url: string; snippet: string }>> {
  const cappedLimit = Math.min(Math.max(input.limit ?? 8, 1), 15);
  const items = await searchLiveWebResults(
    {
      query: input.query,
      limit: cappedLimit,
      apiKey,
    },
    fetchImpl,
  );
  return items.map((item) => ({
    title: item.title,
    url: item.url,
    snippet: item.snippet ?? item.description ?? "",
  }));
}

export default async function tool(input: Input) {
  const { apiKey } = getPreferenceValues<Preferences.SearchLiveWeb>();
  return executeSearchLiveWebTool(input, apiKey);
}
