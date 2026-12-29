import { createHash } from "node:crypto";
import type { Cache } from "@raycast/api";
import { z } from "zod";

const amount = z
  .string()
  .regex(/^-?\d+(?:\.\d+)?$/)
  .transform(Number)
  .pipe(z.number());
const time = z.iso.datetime({ offset: true });
const windowSchema = z.object({
  limit: amount.pipe(z.number().positive()),
  used: amount.pipe(z.number().nonnegative()),
  resets_at: time.nullable(),
});
const passSchema = z.object({
  granted: amount.pipe(z.number().nonnegative()).nullish(),
  remaining: amount.nullable(),
  resets_at: time,
  window: windowSchema.nullish(),
});

// The SDK's getCredits() drops token_pass. Read both balances from the same REST response.
const creditsSchema = z.object({
  balance: amount,
  total_used: amount,
  token_pass: passSchema.nullish(),
});

function remainingPercent(remaining: number, limit: number) {
  return Math.min(100, Math.max(0, Math.round((remaining / limit) * 10000) / 100));
}

function parseCredits(value: unknown) {
  const result = creditsSchema.safeParse(value);
  if (!result.success) throw new Error("AI Gateway returned an invalid credit balance.");
  const { balance, total_used, token_pass: pass } = result.data;
  const window = pass?.window;
  // Vercel caps a five-hour window at 20% of the monthly grant.
  const monthlyLimitUSD = pass?.granted ?? (window ? window.limit * 5 : null);
  return {
    gateway: { balanceUSD: balance, lifetimeSpendUSD: total_used },
    tokenPass: pass
      ? {
          remainingUSD: pass.remaining,
          monthlyLimitUSD,
          monthlyRemainingPercent:
            pass.remaining !== null && monthlyLimitUSD ? remainingPercent(pass.remaining, monthlyLimitUSD) : null,
          resetsAt: pass.resets_at,
          fiveHourWindow: window
            ? {
                usedUSD: window.used,
                limitUSD: window.limit,
                remainingPercent: remainingPercent(window.limit - window.used, window.limit),
                resetsAt: window.resets_at,
              }
            : null,
        }
      : null,
  };
}

export type Credits = ReturnType<typeof parseCredits> & { asOf: string; isStale: boolean };
interface Options {
  apiKey: string;
  cache: Pick<Cache, "get" | "set" | "remove">;
  fetch?: typeof fetch;
}

export async function loadCredits(
  { apiKey, cache, fetch: fetcher = fetch }: Options,
  refresh = false,
): Promise<Credits> {
  if (!apiKey) throw new Error("Add your AI Gateway API key in extension preferences.");
  // The team balance is independent of the model picker and Token Pass only preference.
  const key = "credits-v3-" + createHash("sha256").update(apiKey).digest("hex");
  const raw = cache.get(key);
  const saved: Credits | undefined = raw ? JSON.parse(raw) : undefined;
  if (saved && !refresh && Date.now() - Date.parse(saved.asOf) < 5 * 60_000) return saved;

  const response = await fetcher("https://ai-gateway.vercel.sh/v1/credits", {
    headers: { Authorization: "Bearer " + apiKey },
    signal: AbortSignal.timeout(10_000),
  }).catch(() => undefined);
  if (response?.status === 401 || response?.status === 403) {
    cache.remove(key);
    throw new Error("Check your AI Gateway key and team access in extension preferences.");
  }
  if (!response?.ok) {
    if (saved) return { ...saved, isStale: true };
    throw new Error(response ? "AI Gateway returned HTTP " + response.status + "." : "Could not reach AI Gateway.");
  }

  const credits = { ...parseCredits(await response.json()), asOf: new Date().toISOString(), isStale: false };
  cache.set(key, JSON.stringify(credits));
  return credits;
}
