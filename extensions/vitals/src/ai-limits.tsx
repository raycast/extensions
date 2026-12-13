import { Action, ActionPanel, Color, Icon, List, Keyboard } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { VitalsError } from "./lib/components";
import { paceText, resetText, ringIcon, shownFigure } from "./lib/limits";
import { toolIcon } from "./lib/look";
import { Limits } from "./lib/types";
import { openVitals, vitals } from "./lib/vitals";

export default function AILimitsCommand() {
  const { data, isLoading, error, revalidate } = usePromise(() => vitals<Limits>(["limits"], 30_000));
  if (error && !data) {
    const off = /usage limits are off|turn on/i.test(error.message);
    return (
      <List>
        {off ? (
          <List.EmptyView
            icon={Icon.Gauge}
            title="Plan limits are off in Vitals"
            description="Turn on Show Usage Limits of Your AI Plans in Vitals → Settings → Integrations."
            actions={
              <ActionPanel>
                <Action title="Open Vitals" icon={Icon.AppWindow} onAction={() => openVitals("agents")} />
              </ActionPanel>
            }
          />
        ) : (
          <VitalsError error={error} onRetry={revalidate} />
        )}
      </List>
    );
  }
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter by tool or account">
      {(data?.plans ?? []).map((plan) => (
        <List.Section
          key={`${plan.tool}-${plan.account}`}
          title={plan.plan ? `${plan.tool} · ${plan.plan}` : plan.tool}
          subtitle={plan.account}
        >
          {plan.limits.map((limit) => (
            <List.Item
              key={limit.name}
              title={limit.name}
              icon={toolIcon(plan.tool, Icon.Gauge)}
              subtitle={paceText(limit)}
              keywords={[plan.tool, plan.account ?? "", limit.model ?? ""]}
              accessories={[
                { text: resetText(limit) },
                {
                  icon: ringIcon(limit, data?.shows),
                  text: { value: shownFigure(limit, data?.shows), color: Color.PrimaryText },
                  tooltip: limit.model ? `${limit.name} (${limit.model})` : limit.name,
                },
              ]}
              actions={
                <ActionPanel>
                  <Action title="Open Agents in Vitals" icon={Icon.AppWindow} onAction={() => openVitals("agents")} />
                  <Action
                    title="Refresh"
                    icon={Icon.ArrowClockwise}
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={revalidate}
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ))}
      {(data?.problems ?? []).length > 0 && (
        <List.Section title="Couldn't read">
          {data!.problems!.map((problem) => (
            <List.Item
              key={problem.tool}
              title={problem.tool}
              subtitle={problem.problem}
              icon={toolIcon(problem.tool, Icon.Warning)}
              accessories={[{ icon: { source: Icon.Warning, tintColor: Color.Orange }, tooltip: "Couldn't read" }]}
            />
          ))}
        </List.Section>
      )}
      {data && !data.plans.length && (
        <List.EmptyView
          icon={Icon.Gauge}
          title="No AI plans found"
          description="Vitals reads the plans of Claude, Codex, GitHub Copilot, Cursor and others signed in on this Mac."
        />
      )}
    </List>
  );
}
