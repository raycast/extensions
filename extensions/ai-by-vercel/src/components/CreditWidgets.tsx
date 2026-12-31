import { Icon, Widget } from "@raycast/api";
import type { ReactNode } from "react";
import type { Credits } from "../services/credits";

type Props = {
  credits?: Credits;
  isLoading: boolean;
  error?: string;
  actions?: ReactNode;
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const clock = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const localTime = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

function displayTime(date: Date, now: Date) {
  return (date.toDateString() === now.toDateString() ? clock : localTime).format(date);
}

function nextReset(monthlyAt: string, windowAt: string | null | undefined, now: Date) {
  const upcoming = [monthlyAt, windowAt]
    .filter((time): time is string => Boolean(time))
    .map(Date.parse)
    .filter((time) => time > now.getTime());
  return upcoming.length ? displayTime(new Date(Math.min(...upcoming)), now) : "—";
}

function usageLeft(percent: number | null, unusedUSD?: number | null) {
  if (percent !== null) return Math.round(percent) + "% left";
  return unusedUSD == null ? "—" : usd.format(unusedUSD) + " left";
}

export function TokenPassStats({ credits, isLoading, error, actions, now }: Props & { now: Date }) {
  const pass = credits?.tokenPass;
  const window = pass && pass.remainingUSD !== 0 ? pass.fiveHourWindow : null;
  return (
    <Widget.List layout="rows" isLoading={isLoading} actions={actions}>
      <Widget.EmptyState
        title={credits && !credits.isStale && !error ? "No Active Token Pass" : "Token Pass Unavailable"}
        subtitle={error ?? (credits?.isStale ? "Last checked " + displayTime(new Date(credits.asOf), now) : undefined)}
      />
      {credits && pass && (
        <Widget.List.Item
          title="Monthly allowance"
          accessories={[{ text: usageLeft(pass.monthlyRemainingPercent, pass.remainingUSD) }]}
        />
      )}
      {window && <Widget.List.Item title="5-hour limit" accessories={[{ text: usageLeft(window.remainingPercent) }]} />}
      {credits && pass && (!credits.isStale || !window) && (
        <Widget.List.Item
          title="Next reset"
          accessories={[{ text: nextReset(pass.resetsAt, window?.resetsAt, now) }]}
        />
      )}
      {credits && pass && (credits.isStale || !window) && (
        <Widget.List.Item
          title={credits.isStale ? "Cached" : "Last updated"}
          accessories={[
            {
              icon: credits.isStale ? Icon.Clock : undefined,
              text: displayTime(new Date(credits.asOf), now),
            },
          ]}
        />
      )}
    </Widget.List>
  );
}

export function GatewayStats({ credits, isLoading, actions, error }: Props) {
  return (
    <Widget.Stats isLoading={isLoading} actions={actions}>
      <Widget.EmptyState title="AI Gateway Unavailable" subtitle={error} />
      {credits && credits.gateway.balanceUSD !== null && (
        <Widget.Stats.Item
          title="AI Gateway Credit"
          value={usd.format(credits.gateway.balanceUSD)}
          isStale={credits.isStale}
        />
      )}
      {credits && credits.gateway.lifetimeSpendUSD !== null && (
        <Widget.Stats.Item
          title="Lifetime Spend"
          value={usd.format(credits.gateway.lifetimeSpendUSD)}
          isStale={credits.isStale}
        />
      )}
    </Widget.Stats>
  );
}
