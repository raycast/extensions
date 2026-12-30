import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand, open } from "@raycast/api";
import { leftColor, leftPercent } from "../lib/limits";
import { Limits } from "../lib/types";
import { formatHours, openVitals } from "../lib/vitals";
import { emptyFor, useLive } from "../lib/widget";

/** Every AI plan's limits as rings, the one closest to running out first. */
export default function AIPlanLimits() {
  const { data, error, isLoading } = useLive<Limits>(["limits"], 60_000, 30_000);
  const off = error && /usage limits are off|turn on/i.test(error.message);
  const empty = off
    ? { title: "Plan limits are off in Vitals", subtitle: "Turn on Show Usage Limits of Your AI Plans" }
    : !data
      ? emptyFor(error)
      : { title: "No AI plans found", subtitle: "Sign in to Claude, Codex, Cursor or Copilot" };
  const used = data?.shows === "used";
  const limits = (data?.plans ?? [])
    .flatMap((plan) => plan.limits.map((limit) => ({ plan, limit, left: leftPercent(limit) })))
    .sort((a, b) => a.left - b.left)
    .slice(0, 12);
  const list = () => launchCommand({ name: "ai-limits", type: LaunchType.UserInitiated });
  return (
    <Widget.Gauges
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action title="Show AI Plan Limits" icon={Icon.Gauge} onAction={list} />
          <Action title="Open Agents in Vitals" icon={Icon.AppWindow} onAction={() => openVitals("agents")} />
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty?.title ?? "No AI plans found"} subtitle={empty?.subtitle} />
      {limits.map(({ plan, limit, left }) => {
        const figure = used ? 100 - left : left;
        const runsOut = limit.pace === "runs_out";
        const when =
          runsOut && limit.runs_out_in_hours !== undefined
            ? `runs out in ${formatHours(limit.runs_out_in_hours)}`
            : limit.resets_in_hours !== undefined
              ? `resets in ${formatHours(limit.resets_in_hours)}`
              : undefined;
        return (
          <Widget.Gauges.Item
            key={`${plan.tool}|${plan.account ?? ""}|${limit.name}`}
            id={`${plan.tool}|${plan.account ?? ""}|${limit.name}`}
            title={plan.tool}
            value={`${figure}%`}
            subtitle={when}
            fraction={figure / 100}
            color={runsOut ? leftColor(Math.min(left, 30)) : leftColor(left)}
            isStale={Boolean(error)}
            tooltip={`${limit.name}${plan.account ? ` · ${plan.account}` : ""}: ${figure}% ${used ? "used" : "left"}`}
            actions={
              <ActionPanel>
                <Action title="Show AI Plan Limits" icon={Icon.Gauge} onAction={list} />
                {/^claude/i.test(plan.tool) && (
                  <Action
                    title="Open Claude Usage"
                    icon={Icon.Globe}
                    onAction={() => open("https://claude.ai/settings/usage")}
                  />
                )}
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.Gauges>
  );
}
