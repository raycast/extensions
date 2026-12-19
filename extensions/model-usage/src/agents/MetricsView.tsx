import { Action, ActionPanel, Keyboard, List, openExtensionPreferences } from "@raycast/api";
import { useLocalStorage } from "@raycast/utils";

import { icons } from "./icons.ts";
import {
  OVERVIEW_METRICS_KEY,
  parseOverviewMetricPrefs,
  getAgentMetricPrefs,
  moveMetric,
  orderLabels,
  resetAgentMetrics,
  toggleMetric,
  type OverviewMetricPrefs,
} from "./overview-metrics.ts";
import type { AgentId } from "./types.ts";
import { displayLabel } from "./usage-card.ts";
import { getAgentIcon } from "./ui.tsx";

export interface MetricsAgent {
  agentId: AgentId;
  active: boolean;
  name: string;
  /** Header line, e.g. the account email. */
  account?: string;
  /** Plan, shown as a tag. */
  plan?: string;
  /** Every metric the agent currently reports, with its current reading. */
  metrics: { label: string; value: string; group?: string }[];
  /** Shown when there are no metrics, e.g. "Not Configured". */
  status?: string;
}

interface MetricsViewProps {
  /** In the order All models lists them. */
  agents: MetricsAgent[];
  prefs: OverviewMetricPrefs;
  onPrefsChange: () => Promise<void>;
}

/**
 * Picks which metrics each agent shows in All models, and in what order. Analytics are opt-in so
 * All models stays compact; each agent's own card still shows every metric. Agents are reordered
 * from the main list.
 */
export function MetricsView(props: MetricsViewProps) {
  const { value, setValue, isLoading } = useLocalStorage<OverviewMetricPrefs>(OVERVIEW_METRICS_KEY, props.prefs);
  const prefs = value ? parseOverviewMetricPrefs(value) : props.prefs;

  const updatePrefs = async (next: OverviewMetricPrefs) => {
    await setValue(next);
    await props.onPrefsChange();
  };

  // Settings live in the action panel rather than a list row, so the list stays metrics only.
  const settingsSection = (
    <ActionPanel.Section>
      <Action title="Open Extension Preferences" icon={icons.settings} onAction={openExtensionPreferences} />
    </ActionPanel.Section>
  );

  return (
    <List isLoading={isLoading} navigationTitle="Choose Metrics" searchBarPlaceholder="Filter metrics">
      {props.agents.map((agent) => {
        const agentPrefs = getAgentMetricPrefs(prefs, agent.agentId);
        const labels = orderLabels(
          agent.metrics.map((metric) => metric.label),
          agentPrefs.order,
        );
        const values = new Map(agent.metrics.map((metric) => [metric.label, metric]));
        const customized = prefs[agent.agentId] !== undefined;
        const resetAction = customized && (
          <Action
            title={`Reset ${agent.name} Metrics`}
            icon={icons.reset}
            onAction={() => updatePrefs(resetAgentMetrics(prefs, agent.agentId))}
          />
        );

        return (
          <List.Section key={agent.agentId} title={agent.name} subtitle={`${labels.length} metrics`}>
            <List.Item
              id={`${agent.agentId}-header`}
              icon={getAgentIcon(agent.agentId, agent.active)}
              title={agent.account || agent.name}
              accessories={[
                ...(agent.plan ? [{ tag: agent.plan }] : []),
                ...(labels.length === 0 ? [{ text: agent.status ?? "No usage yet" }] : []),
              ]}
              actions={
                <ActionPanel>
                  {resetAction}
                  {settingsSection}
                </ActionPanel>
              }
            />
            {labels.map((label, index) => {
              const metric = values.get(label);
              const optIn = Boolean(metric?.group);
              const shown = optIn ? (agentPrefs.enabled?.includes(label) ?? false) : !agentPrefs.hidden.includes(label);
              const move = (direction: "up" | "down") =>
                updatePrefs(moveMetric(prefs, agent.agentId, labels, label, direction));
              return (
                <List.Item
                  key={label}
                  id={`${agent.agentId}-${label}`}
                  icon={shown ? icons.checked : icons.unchecked}
                  // Worded as the card shows it; choices are still saved under the original label.
                  title={displayLabel(label)}
                  subtitle={metric?.group}
                  keywords={[agent.name, label]}
                  accessories={[{ text: metric?.value ?? "" }]}
                  actions={
                    <ActionPanel>
                      <Action
                        title={shown ? "Hide from All Models" : "Show in All Models"}
                        icon={shown ? icons.hide : icons.show}
                        onAction={() => updatePrefs(toggleMetric(prefs, agent.agentId, label, optIn))}
                      />
                      <ActionPanel.Section title="Order">
                        {index > 0 && (
                          <Action
                            title="Move Up" // eslint-disable-line @raycast/prefer-title-case
                            icon={icons.moveUp}
                            shortcut={Keyboard.Shortcut.Common.MoveUp}
                            onAction={() => move("up")}
                          />
                        )}
                        {index < labels.length - 1 && (
                          <Action
                            title="Move Down"
                            icon={icons.moveDown}
                            shortcut={Keyboard.Shortcut.Common.MoveDown}
                            onAction={() => move("down")}
                          />
                        )}
                        {resetAction}
                      </ActionPanel.Section>
                      {settingsSection}
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        );
      })}
    </List>
  );
}
