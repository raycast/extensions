import {
  type ChatConfig,
  type Pricing,
  type TokenUsage,
  estimateCost,
  isOfficialDeepSeek,
  modelId,
} from "./model.ts";

export type CostRange = Readonly<{ min: number; max: number }>;
export type CostEstimate = CostRange &
  Readonly<{
    source: "configured" | "deepseek-published";
  }>;

// Official USD rates from https://api-docs.deepseek.com/quick_start/pricing/
// checked 2026-12-09. Billing varies with peak/off-peak periods and holidays.
// A range is safer than pretending to know the provider's billable time or cache.
const DEEPSEEK_OFF_PEAK: Readonly<Record<string, Pricing>> = {
  "deepseek-flash": {
    cachedInputPerMillion: 0.003,
    inputPerMillion: 0.15,
    outputPerMillion: 0.6,
  },
  "deepseek-v4-pro": {
    cachedInputPerMillion: 0.022,
    inputPerMillion: 0.66,
    outputPerMillion: 1.98,
  },
};

export function estimateRequestCost(
  usage: TokenUsage | undefined,
  config: ChatConfig,
): CostEstimate | undefined {
  if (!usage) return undefined;
  const configured = estimateCost(usage, config.pricing);
  if (configured !== undefined)
    return { min: configured, max: configured, source: "configured" };

  // Incomplete custom pricing should not be silently mixed with provider rates.
  if (
    Object.values(config.pricing ?? {}).some((value) => value !== undefined) ||
    !isOfficialDeepSeek(config.endpoint)
  )
    return undefined;
  const model = modelId(config);
  const pricedModel = [
    "deepseek-v4-flash",
    "deepseek-v4-flash-vision-exp",
  ].includes(model)
    ? "deepseek-flash"
    : model;
  if (!Object.hasOwn(DEEPSEEK_OFF_PEAK, pricedModel)) return undefined;
  const rates = DEEPSEEK_OFF_PEAK[pricedModel];
  const minimum = estimateCost(
    { ...usage, cachedInput: usage.cachedInput ?? usage.input },
    rates,
  );
  const maximum = estimateCost(
    { ...usage, cachedInput: usage.cachedInput ?? 0 },
    rates,
  );
  if (
    minimum === undefined ||
    maximum === undefined ||
    !Number.isFinite(maximum * 2)
  )
    return undefined;
  return { min: minimum, max: maximum * 2, source: "deepseek-published" };
}

export function formatUSD(value: number): string {
  if (value > 0 && value < 0.000001) return "< $0.000001";
  return `$${value.toFixed(6)}`;
}

export function formatCost(cost: CostRange | undefined): string {
  if (!cost) return "Unavailable";
  const min = formatUSD(cost.min);
  const max = formatUSD(cost.max);
  return min === max ? min : `${min}–${max}`;
}
