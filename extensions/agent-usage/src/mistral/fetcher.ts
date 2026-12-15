import * as z from "zod";

import { getRemainingPercent } from "../agents/format.ts";
import { httpFetch } from "../agents/http.ts";
import type { MistralError, MistralUsage } from "./types.ts";

type MistralResult = { usage: MistralUsage; error: null } | { usage: null; error: MistralError };

const billingAmount = z.union([
  z.number(),
  z
    .string()
    .trim()
    .regex(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/)
    .transform(Number)
    .pipe(z.number()),
]);

const budgetSchema = z
  .object({
    initial_budget: billingAmount.pipe(z.number().nonnegative()),
    usage_percentage: billingAmount,
    reset_at: z.iso.datetime({ offset: true }).nullish().catch(null),
  })
  .nullish();

const billingResponseSchema = z
  .object({ vibe_budget: budgetSchema, api_budget: budgetSchema })
  .refine(({ vibe_budget, api_budget }) => vibe_budget !== undefined || api_budget !== undefined);

export async function fetchMistralUsage(apiKey: string): Promise<MistralResult> {
  const { data, error } = await httpFetch({
    url: "https://api.mistral.ai/v1/billing/budget",
    token: apiKey,
    unauthorizedMessage: "Mistral rejected this key. Check your Mistral Vibe API Key in extension settings.",
    forbiddenMessage: "This Mistral key does not have permission to view organization usage.",
  });
  if (error) return { usage: null, error };

  const parsed = billingResponseSchema.safeParse(data);
  if (!parsed.success) {
    return { usage: null, error: { type: "parse_error", message: "Mistral returned an invalid billing response." } };
  }

  const budgets = [
    ["Vibe & Studio", parsed.data.vibe_budget],
    ["API", parsed.data.api_budget],
  ] as const;
  const usage: MistralUsage = [];
  for (const [name, budget] of budgets) {
    if (!budget || budget.initial_budget === 0) continue;
    usage.push({
      name,
      percentageRemaining: getRemainingPercent(100 - budget.usage_percentage, 100),
      resetAt: budget.reset_at ?? null,
    });
  }
  return { usage, error: null };
}
