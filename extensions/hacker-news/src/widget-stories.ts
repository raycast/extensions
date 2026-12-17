import { Topic } from "./types";

export type WidgetStory = {
  id: number;
  title: string;
  url?: string;
  by?: string;
  score?: number;
  descendants?: number;
  type: string;
  deleted?: boolean;
  dead?: boolean;
};

export async function getWidgetStories(topic: Topic): Promise<WidgetStory[]> {
  const base = "https://hacker-news.firebaseio.com/v0";
  const signal = AbortSignal.timeout(15_000);
  const response = await fetch(`${base}/${topic === Topic.Newest ? "newstories" : "topstories"}.json`, { signal });
  if (!response.ok) throw new Error(`Hacker News returned ${response.status}`);
  const ids = (await response.json()) as number[];
  if (!Array.isArray(ids)) throw new Error("Hacker News returned an unexpected story list");
  const results = await Promise.allSettled(
    ids.slice(0, 12).map(async (id) => {
      const response = await fetch(`${base}/item/${id}.json`, { signal });
      if (!response.ok) throw new Error(`Hacker News story returned ${response.status}`);
      return (await response.json()) as WidgetStory | null;
    }),
  );
  if (results.length && results.every((result) => result.status === "rejected"))
    throw new Error("Couldn't load Hacker News articles");
  return results
    .flatMap((result) =>
      result.status === "fulfilled" &&
      result.value &&
      !result.value.deleted &&
      !result.value.dead &&
      result.value.type === "story"
        ? [result.value]
        : [],
    )
    .slice(0, 8);
}
