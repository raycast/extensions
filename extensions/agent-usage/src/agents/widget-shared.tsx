import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  LaunchType,
  LocalStorage,
  getPreferenceValues,
  launchCommand,
  openCommandPreferences,
  openExtensionPreferences,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect, useRef } from "react";
import type { ReactElement } from "react";

import { AGENT_ORDER_KEY, DEFAULT_AGENT_ORDER, isDefaultAgentId, parseStoredAgentOrder } from "./order.ts";
import { getPercentageDisplayMode } from "./ui.tsx";
import { WIDGET_AGENTS, isAgentVisible } from "./widget-agents.ts";
import { resolveWidgetFillMode, resolveWidgetSlots } from "./widget-config.ts";
import { buildWidgetGauges } from "./widget-gauges.ts";
import type { WidgetAgentReading, WidgetColorTokens, WidgetDisplayOptions, WidgetGaugeSpec } from "./widget-gauges.ts";
import { parseAccessoryRemainingPercent } from "./widget-icon.ts";

const LIVE_REFRESH_MS = 60_000;

function readDisplayOptions(
  prefs: Preferences.Widgets.AgentUsageWidget,
  colors: WidgetColorTokens,
): WidgetDisplayOptions {
  return {
    mode: resolveWidgetFillMode(prefs.widgetFillMode, getPercentageDisplayMode()),
    showName: prefs.widgetShowName !== false,
    showReset: prefs.widgetShowReset === true,
    now: Date.now(),
    colors,
  };
}

async function loadGauges(force: boolean, colors: WidgetColorTokens): Promise<WidgetGaugeSpec[]> {
  const prefs = getPreferenceValues<Preferences.Widgets.AgentUsageWidget>();
  const rawOrder = await LocalStorage.getItem<string>(AGENT_ORDER_KEY);
  const order = parseStoredAgentOrder(rawOrder, isDefaultAgentId, DEFAULT_AGENT_ORDER) ?? DEFAULT_AGENT_ORDER;
  const slots = resolveWidgetSlots([prefs.widgetAgent1, prefs.widgetAgent2, prefs.widgetAgent3], order, isAgentVisible);
  // An agent may fill several slots (e.g. Claude 5h and Claude Weekly); load it once.
  const ids = [...new Set(slots.map((slot) => slot.agentId))];
  // Provider accessory texts follow the extension-wide Percentage Display setting.
  const accessoryMode = getPercentageDisplayMode();

  const readings = await Promise.all(
    ids.map(async (id): Promise<WidgetAgentReading> => {
      const entry = WIDGET_AGENTS[id];
      try {
        const { accessory, windows, accountId } = await entry.load(force);
        return {
          id,
          name: entry.name,
          remaining: parseAccessoryRemainingPercent(accessory.text, accessoryMode),
          text: accessory.text,
          windows,
          detail: accessory.tooltip,
          // Multi-account rows in Agent Usage are `${agentId}-${accountId}`; a bare id wouldn't match them.
          rowId: accountId ? `${id}-${accountId}` : id,
          // Explicit slots may show providers turned off in Agent Usage (Auto slots never do).
          hiddenInList: !isAgentVisible(id),
        };
      } catch (error) {
        console.error(`Widget: failed to load ${id}`, error);
        const detail = error instanceof Error ? error.message : String(error);
        return {
          id,
          name: entry.name,
          remaining: null,
          text: "Error",
          windows: [],
          detail,
          hiddenInList: !isAgentVisible(id),
        };
      }
    }),
  );

  return buildWidgetGauges(
    slots,
    new Map(readings.map((reading) => [reading.id, reading])),
    readDisplayOptions(prefs, colors),
  );
}

/** Cached provider reads, live refresh while visible, forced refresh on demand. */
export function useWidgetGauges(colors: WidgetColorTokens): {
  gauges: WidgetGaugeSpec[] | undefined;
  isLoading: boolean;
  error: Error | undefined;
  refresh: () => Promise<void>;
} {
  const forceRef = useRef(false);
  const { data, isLoading, error, revalidate } = usePromise(
    async () => {
      const force = forceRef.current;
      forceRef.current = false;
      return loadGauges(force, colors);
    },
    [],
    // Widgets can't show toasts on their own; the empty state reports failures.
    { onError: () => {} },
  );

  useEffect(() => {
    const timer = setInterval(() => revalidate(), LIVE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  return {
    gauges: data,
    isLoading,
    error,
    refresh: async () => {
      forceRef.current = true;
      await revalidate();
    },
  };
}

/** `rowId` is an Agent Usage row: a provider id, or `${agentId}-${accountId}` for multi-account providers. */
function openDetails(rowId?: string): Promise<void> {
  return launchCommand({
    name: "agent-usage",
    type: LaunchType.UserInitiated,
    ...(rowId ? { context: { selectedAgentId: rowId } } : {}),
  });
}

function commonActions(refresh: () => Promise<void>): ReactElement[] {
  return [
    <Action
      key="refresh"
      title="Refresh Usage"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={refresh}
    />,
    <Action key="configure" title="Choose Widget Agents" icon={Icon.Gear} onAction={openCommandPreferences} />,
  ];
}

export function cardActions(refresh: () => Promise<void>): ReactElement {
  return (
    <ActionPanel>
      <Action title="Open Agent Usage" icon={Icon.List} onAction={() => openDetails()} />
      {commonActions(refresh)}
    </ActionPanel>
  );
}

/**
 * `rowId` is undefined when the provider is turned off in Agent Usage: there's no
 * row to select, so open the command unselected and offer to turn the provider on.
 */
export function gaugeActions(rowId: string | undefined, name: string, refresh: () => Promise<void>): ReactElement {
  if (rowId === undefined) {
    return (
      <ActionPanel>
        <Action title="Open Agent Usage" icon={Icon.List} onAction={() => openDetails()} />
        <Action title={`Show ${name} in Agent Usage`} icon={Icon.Eye} onAction={openExtensionPreferences} />
        {commonActions(refresh)}
      </ActionPanel>
    );
  }
  return (
    <ActionPanel>
      <Action title={`Open ${name} Details`} icon={Icon.List} onAction={() => openDetails(rowId)} />
      {commonActions(refresh)}
    </ActionPanel>
  );
}
