import { formatUSD, UserBudget } from "./litellm";

export const MONTHLY_PROGRESS_TOOLTIP =
  "Month-to-date activity spend divided by the cached monthly user limit. May differ from the gateway's budget counter.";

export function budgetPercentage(spend: number | undefined, limit: number | null | undefined): number | undefined {
  if (spend == null || limit == null || limit <= 0) return undefined;
  return Math.round((spend / limit) * 100);
}

export function monthlyLimit(budget: UserBudget | undefined): number | undefined {
  return budget?.duration === "1mo" && budget.maxBudget != null ? budget.maxBudget : undefined;
}

function resetLabel(value: string | null): string | undefined {
  if (!value) return undefined;
  // LiteLLM also emits timezone-less UTC timestamps on some versions.
  const date = new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`);
  if (!Number.isFinite(date.getTime())) return undefined;
  const label = date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return `${date.getTime() > Date.now() ? "Resets" : "Reported reset"} ${label}`;
}

export function describeBudget(
  budget: UserBudget | undefined,
  monthSpend: number | undefined,
  fetchedAt: number | undefined,
  stale: boolean,
  error: Error | undefined,
) {
  const monthly = budget?.duration === "1mo";
  const title = monthly ? "Monthly Budget" : budget?.duration ? `Budget (${budget.duration})` : "User Budget";
  if (!budget) {
    return { title, amount: error ? "Unavailable" : "Loading…", detail: error?.message ?? "", tooltip: "" };
  }

  // Monthly progress stays fresh without polling /user/info. Other periods use its dated snapshot.
  const spend = monthly ? monthSpend : (budget.spend ?? undefined);
  const limit = budget.maxBudget;
  const amount =
    limit == null
      ? "No user limit set"
      : spend == null
        ? formatUSD(limit)
        : `${formatUSD(spend)} / ${formatUSD(limit)}`;
  const details: string[] = [];
  if (limit != null && spend != null) {
    details.push(spend > limit ? `${formatUSD(spend - limit)} over budget` : `${formatUSD(limit - spend)} remaining`);
  }
  const reset = resetLabel(budget.resetAt);
  if (reset) details.push(reset);
  if (!monthly && fetchedAt != null) details.push(`Spend as of ${new Date(fetchedAt).toLocaleString()}`);
  if (error) details.push("Cached budget · refresh failed");
  else if (stale) details.push("Cached budget · refreshing…");
  const tooltip = [
    monthly ? MONTHLY_PROGRESS_TOOLTIP : "User budget snapshot from /user/info.",
    fetchedAt != null ? `Budget fetched ${new Date(fetchedAt).toLocaleString()}.` : "",
    error?.message,
  ]
    .filter(Boolean)
    .join(" ");

  return { title, amount, detail: details.join(" · "), tooltip };
}
