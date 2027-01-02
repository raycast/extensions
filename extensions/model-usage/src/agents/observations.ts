import type { ClaudeUsage } from "../claude/types.ts";
import type { CodexUsage } from "../codex/types.ts";
import type { AntigravityUsage } from "../antigravity/types.ts";
import type { CursorUsage } from "../cursor/types.ts";
import type { DevinUsage } from "../devin/types.ts";
import type { MuseUsage } from "../muse/types.ts";
import type { OpencodegoUsage } from "../opencode-go/types.ts";
import type { OpenRouterUsage } from "../openrouter/types.ts";
import { getQuotaRows } from "../antigravity/quota-rows.ts";
import { tokenRows } from "./activity.ts";
import { activeResetExpiries } from "./limit-resets.ts";
import type { QuotaSummary } from "./quota-data.ts";
import { meter, type Observation, type Meter } from "./pace.ts";
import type { UsageCardRow } from "./usage-card.ts";

function expiry(values: string[] | undefined): UsageCardRow[] {
  const [next] = activeResetExpiries(values ?? []);
  return next
    ? [
        {
          group: "Resets",
          label: "Next credit expires",
          value: next.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
        },
      ]
    : [];
}

export function claudeObservation(u: ClaudeUsage): Observation {
  const meters: Meter[] = [];
  if (u.fiveHour) meters.push(meter("Session", u.fiveHour.percentageRemaining, u.fiveHour.resetsAt));
  if (u.sevenDay) meters.push(meter("Weekly", u.sevenDay.percentageRemaining, u.sevenDay.resetsAt));
  for (const [name, w] of Object.entries(u.modelWindows))
    meters.push(meter(name.charAt(0).toUpperCase() + name.slice(1), w.percentageRemaining, w.resetsAt));
  return { identity: u.identity?.accountUuid ?? u.identity?.email, meters, rows: expiry(u.limitResets) };
}

export function codexObservation(u: CodexUsage, now: number): Observation {
  const meters: Meter[] = [];
  for (const [name, w] of [
    ["Session", u.fiveHourLimit],
    ["Weekly", u.weeklyLimit],
    ["Code Review", u.codeReviewLimit],
  ] as const) {
    if (w)
      meters.push({
        label: name,
        remaining: w.percentageRemaining,
        reset: w.resetsAt ?? (w.resetsInSeconds ? now + w.resetsInSeconds * 1000 : undefined),
      });
  }
  const rows = expiry(u.resetCredits?.expiresAtList);
  if (u.tokenHistory?.daily)
    rows.push(...tokenRows(u.tokenHistory.daily, Date.parse(u.tokenHistory.day), { existingTotals: true }));
  return { identity: u.email, meters, rows };
}

export function antigravityObservation(u: AntigravityUsage): Observation {
  const groups = u.quotaGroups ?? [];
  const meters = getQuotaRows(groups).map(({ title, bucket }) => meter(title, bucket.percentLeft, bucket.resetAt));
  if (!meters.length) for (const model of u.models) meters.push(meter(model.label, model.percentLeft, model.resetAt));
  const rows = groups.flatMap((g) =>
    g.description
      ? [
          {
            group: "Shared model quotas",
            label: g.displayName,
            value: g.description.replace(/^Models within this group:\s*/i, ""),
          },
        ]
      : [],
  );
  return { identity: u.accountEmail, meters, rows };
}

export function cursorObservation(u: CursorUsage): Observation {
  const meters = [meter("Total", u.total.percentageRemaining, u.total.resetsAt)];
  if (u.auto) meters.push(meter("Auto", u.auto.percentageRemaining, u.auto.resetsAt));
  if (u.api) meters.push(meter("API", u.api.percentageRemaining, u.api.resetsAt));
  const rows: UsageCardRow[] = [];
  if (u.planLimitUsd > 0)
    rows.push({
      group: "Spending",
      label: "Included balance",
      value: "$" + Math.max(0, u.planLimitUsd - u.planUsedUsd).toFixed(2),
    });
  return { identity: u.accountEmail, meters, rows };
}

export function devinObservation(u: DevinUsage): Observation {
  const meters: Meter[] = [];
  if (u.daily) meters.push(meter("Daily", u.daily.remainingPercent, u.daily.resetsAt));
  if (u.weekly) meters.push(meter("Weekly", u.weekly.remainingPercent, u.weekly.resetsAt));
  if (u.overageBalance != null && u.overageBalance > 0)
    meters.push({ label: "Extra balance", remaining: u.overageBalance, unit: "USD" });
  return { identity: u.email, meters };
}

export function museObservation(u: MuseUsage): Observation {
  const meters: Meter[] = [];
  if (u.session) meters.push(meter("Session", 100 - u.session.usedPercent, u.session.resetsAt));
  if (u.weekly) meters.push(meter("Weekly", 100 - u.weekly.usedPercent, u.weekly.resetsAt));
  return { identity: u.email, meters };
}

export function opencodeObservation(u: OpencodegoUsage): Observation {
  return {
    meters: [
      meter("Rolling", 100 - u.rolling.percent, u.rolling.resetsAt),
      meter("Weekly", 100 - u.weekly.percent, u.weekly.resetsAt),
      meter("Monthly", 100 - u.monthly.percent, u.monthly.resetsAt),
    ],
  };
}

export function routerObservation(u: OpenRouterUsage): Observation {
  return { meters: u.remaining !== null ? [{ label: "Balance", remaining: u.remaining, unit: "USD" }] : [] };
}

export function quotaObservation(u: QuotaSummary): Observation {
  const meters: Meter[] = u.windows.flatMap((w) =>
    w.remaining == null ? [] : [meter(w.label, w.remaining, w.resetsAt)],
  );
  if (u.purchased != null && !meters.length) meters.push({ label: "Credits", remaining: u.purchased, unit: "USD" });
  if (u.memory != null) meters.push({ label: "Memory", remaining: u.memory, unit: "GiB" });
  return { identity: u.account, meters };
}
