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

import { resolveCodexAccountKey } from "../codex/accounts.ts";
import { AGENT_ORDER_KEY, DEFAULT_AGENT_ORDER, isDefaultAgentId, parseStoredAgentOrder } from "./order.ts";
import { getPercentageDisplayMode } from "./ui.tsx";
import { WIDGET_AGENTS, isAgentVisible } from "./widget-agents.ts";
import type { AgentId } from "./types.ts";
import {
  parseWidgetAccountSelections,
  parseWidgetSlot,
  resolveWidgetFillMode,
  resolveWidgetSlots,
  widgetAccountLabels,
  WIDGET_ACCOUNTS_KEY,
} from "./widget-config.ts";
import type { WidgetAccountField } from "./widget-config.ts";
import { buildWidgetGauges } from "./widget-gauges.ts";
import type { WidgetAgentReading, WidgetColorTokens, WidgetDisplayOptions, WidgetGaugeSpec } from "./widget-gauges.ts";
import { parseAccessoryRemainingPercent } from "./widget-icon.ts";

const LIVE_REFRESH_MS = 60_000;
const ACCOUNT_SELECTION_CHECK_MS = 2_000;

interface WidgetReadings {
  gauges: WidgetGaugeSpec[];
  accountFields: WidgetAccountField[];
  savedAccounts: string | undefined;
}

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

async function loadGauges(force: boolean, colors: WidgetColorTokens): Promise<WidgetReadings> {
  const prefs = getPreferenceValues<Preferences.Widgets.AgentUsageWidget>();
  const [rawOrder, savedAccounts] = await Promise.all([
    LocalStorage.getItem<string>(AGENT_ORDER_KEY),
    LocalStorage.getItem<string>(WIDGET_ACCOUNTS_KEY),
  ]);
  const savedSelections = parseWidgetAccountSelections(savedAccounts);
  const agents = [prefs.widgetAgent1, prefs.widgetAgent2, prefs.widgetAgent3];
  const order = parseStoredAgentOrder(rawOrder, isDefaultAgentId, DEFAULT_AGENT_ORDER) ?? DEFAULT_AGENT_ORDER;
  const providers = resolveWidgetSlots(agents, order, isAgentVisible);
  // An agent may fill several slots (e.g. Claude 5h and Claude Weekly); load it once.
  const ids = [...new Set(providers.map((slot) => slot.agentId))];
  // Provider accessory texts follow the extension-wide Percentage Display setting.
  const accessoryMode = getPercentageDisplayMode();
  const readings = new Map<string, WidgetAgentReading>();
  const accountOptions = new Map<AgentId, WidgetAccountField["options"]>();

  await Promise.all(
    ids.map(async (id) => {
      const entry = WIDGET_AGENTS[id];
      // Explicit slots may show providers turned off in Agent Usage (Auto slots never do).
      const hiddenInList = !isAgentVisible(id);
      try {
        const rows = await entry.load(force);
        const labels = widgetAccountLabels(rows);
        const options = rows.flatMap(({ accessory, windows, accountId, accountLabel, accountKey }, index) => {
          const rowId = accountId ? `${id}-${accountId}` : id;
          const reading = {
            id,
            name: entry.name,
            remaining: parseAccessoryRemainingPercent(accessory.text, accessoryMode),
            text: accessory.text,
            windows,
            detail: accessory.tooltip,
            rowId,
            accountLabel: labels[index],
            singleAccount: rows.length === 1,
            hiddenInList,
          };
          if (index === 0) readings.set(id, reading);
          const key = accountKey ?? accountId;
          if (!key || !accountLabel) return [];
          // Multiple profiles can resolve to the same subscription. Keep the first row.
          const lookup = `${id}-${key}`;
          if (readings.has(lookup)) return [];
          readings.set(lookup, reading);
          return [{ id: key, label: labels[index] }];
        });
        accountOptions.set(id, options);
      } catch (error) {
        console.error(`Widget: failed to load ${id}`, error);
        const detail = error instanceof Error ? error.message : String(error);
        readings.set(id, { id, name: entry.name, remaining: null, text: "Error", windows: [], detail, hiddenInList });
      }
    }),
  );

  const codexKeys = accountOptions.get("codex")?.map(({ id }) => id) ?? [];
  const selections = savedSelections.map((selection) =>
    selection?.agentId === "codex"
      ? { ...selection, accountId: resolveCodexAccountKey(selection.accountId, codexKeys) }
      : selection,
  );
  const slots = resolveWidgetSlots(agents, order, isAgentVisible, selections);
  const accountFields = agents.flatMap((agent, index): WidgetAccountField[] => {
    const slot = parseWidgetSlot(agent, selections[index]);
    if (!slot || slot === "auto") return [];
    const { agentId, metric, accountId } = slot;
    const options = accountOptions.get(agentId) ?? [];
    return options.length || accountId ? [{ index, agentId, metric, accountId, options }] : [];
  });

  return {
    gauges: buildWidgetGauges(slots, readings, readDisplayOptions(prefs, colors)),
    accountFields,
    savedAccounts,
  };
}

/** Cached provider reads, live refresh while visible, forced refresh on demand. */
export function useWidgetGauges(colors: WidgetColorTokens): {
  gauges: WidgetGaugeSpec[] | undefined;
  accountFields: WidgetAccountField[];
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

  useEffect(() => {
    if (isLoading || !data?.accountFields.length) return;
    let active = true;
    // The configuration form runs in a different command. Pick up saves even if
    // Raycast keeps this widget alive while the user briefly switches away.
    const timer = setInterval(async () => {
      try {
        const saved = await LocalStorage.getItem<string>(WIDGET_ACCOUNTS_KEY);
        if (active && saved !== data.savedAccounts) await revalidate();
      } catch (error) {
        console.error("Widget: failed to check account selections", error);
      }
    }, ACCOUNT_SELECTION_CHECK_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [data, isLoading, revalidate]);

  return {
    gauges: data?.gauges,
    accountFields: data?.accountFields ?? [],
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

function commonActions(refresh: () => Promise<void>, accountFields: WidgetAccountField[]): ReactElement[] {
  return [
    <Action
      key="refresh"
      title="Refresh Usage"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={refresh}
    />,
    <Action key="configure" title="Choose Widget Agents" icon={Icon.Gear} onAction={openCommandPreferences} />,
    <Action
      key="accounts"
      title="Choose Widget Accounts"
      icon={Icon.Person}
      onAction={() =>
        launchCommand({
          name: "agent-usage",
          type: LaunchType.UserInitiated,
          context: { widgetAccountFields: accountFields },
        })
      }
    />,
  ];
}

export function cardActions(refresh: () => Promise<void>, accountFields: WidgetAccountField[]): ReactElement {
  return (
    <ActionPanel>
      <Action title="Open Agent Usage" icon={Icon.List} onAction={() => openDetails()} />
      {commonActions(refresh, accountFields)}
    </ActionPanel>
  );
}

export function gaugeActions(
  rowId: string | undefined,
  id: AgentId,
  refresh: () => Promise<void>,
  accountFields: WidgetAccountField[],
): ReactElement {
  return (
    <ActionPanel>
      <Action
        title={rowId ? `Open ${WIDGET_AGENTS[id].name} Details` : "Open Agent Usage"}
        icon={Icon.List}
        onAction={() => openDetails(rowId)}
      />
      {!rowId && !isAgentVisible(id) && (
        <Action
          title={`Show ${WIDGET_AGENTS[id].name} in Agent Usage`}
          icon={Icon.Eye}
          onAction={openExtensionPreferences}
        />
      )}
      {commonActions(refresh, accountFields)}
    </ActionPanel>
  );
}
