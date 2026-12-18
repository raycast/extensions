import { z } from "zod";
import { dayKey, type Activity } from "./activity.ts";
import { httpFetch } from "./http.ts";

const count = z.number().int().nonnegative();
const router = z.object({
  data: z.array(
    z.object({
      date: z.string(),
      model: z.string(),
      prompt_tokens: count,
      completion_tokens: count,
      cached_tokens: count.nullish(),
      requests: count,
      usage: z.number().nonnegative(),
    }),
  ),
});
const ollama = z.object({
  buckets: z.array(
    z.object({
      from: z.string(),
      groups: z.array(
        z.object({
          model: z.string(),
          input_tokens: count,
          output_tokens: count,
          cached_input_tokens: count.nullish(),
          usage_usd: z.number().nonnegative(),
          request_count: count,
        }),
      ),
    }),
  ),
});

export function parseCloudActivity(provider: "ollama" | "openrouter", data: unknown): Activity[] | undefined {
  if (provider === "openrouter") {
    return router.safeParse(data).data?.data.map((r) => ({
      date: r.date.slice(0, 10),
      model: r.model,
      input: r.prompt_tokens,
      output: r.completion_tokens,
      cached: r.cached_tokens ?? undefined,
      requests: r.requests,
      cost: r.usage,
    }));
  }
  return ollama.safeParse(data).data?.buckets.flatMap((bucket) =>
    bucket.groups.map((r) => ({
      date: bucket.from.slice(0, 10),
      model: r.model,
      input: r.input_tokens,
      output: r.output_tokens,
      cached: r.cached_input_tokens ?? undefined,
      requests: r.request_count,
      cost: r.usage_usd,
    })),
  );
}

export async function fetchCloudActivity(
  provider: "ollama" | "openrouter",
  key: string,
): Promise<Activity[] | undefined> {
  const url =
    provider === "ollama"
      ? "https://ollama.com/api/usage?range=30d&group_by=model"
      : "https://openrouter.ai/api/v1/activity";
  const { data, error } = await httpFetch({ url, token: key, timeoutMs: 3500 });
  if (error) return;
  return parseCloudActivity(provider, data)?.filter((row) => row.date <= dayKey(Date.now()));
}
