import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  LocalStorage,
  Widget,
} from "@raycast/api";
import { useEffect, useState } from "react";

import type { CachedUsage, PersistedAccountRow } from "../agents/hooks.ts";
import { DEFAULT_AGENT_ORDER, AGENT_ORDER_KEY, isDefaultAgentId, parseStoredAgentOrder } from "../agents/order.ts";
import { toDisplayPercent } from "../agents/percentage-display.ts";
import {
  useAmpUsage,
  useAntigravityUsage,
  useClaudeAccounts,
  useClinePassAccounts,
  useCodexAccounts,
  useCopilotAccounts,
  useCursorUsage,
  useDroidUsage,
  useGeminiUsage,
  useGrokUsage,
  useKimiAccounts,
  useMiniMaxUsage,
  useMinimaxCNUsage,
  useMistralUsage,
  useOpencodegoUsage,
  useRaycastUsage,
  useSyntheticAccounts,
  useZaiAccounts,
} from "../agents/provider-hooks.ts";
import type { AgentId, AgentVisibilityPreferences } from "../agents/types.ts";
import { getPercentageDisplayMode } from "../agents/ui.tsx";
import {
  formatResetsIn,
  formatStaleTooltip,
  getWarningLevel,
  isReadingStale,
  pickAccountReadings,
  pickReading,
  selectGaugeLimits,
} from "../agents/usage-gauges.ts";
import type { GaugeLimit, LimitSource } from "../agents/usage-gauges.ts";
import { getUsageLimits } from "../agents/usage-limits.ts";
import type { LimitAgentId, LimitUsageById } from "../agents/usage-limits.ts";

interface ReadContext {
  now: number;
  refreshIntervalMs: number;
}

function singleSource<K extends LimitAgentId>(
  agentId: K,
  name: string,
  cached: CachedUsage<LimitUsageById[K], unknown>,
  context: ReadContext,
): LimitSource[] {
  const reading = pickReading(cached.latest, cached.lastSuccess);
  if (!reading) return [];
  return [
    {
      agentId,
      rowId: agentId,
      title: name,
      limits: getUsageLimits(agentId, reading.usage, reading.fetchedAt),
      fetchedAt: reading.fetchedAt,
      isStale: isReadingStale(reading.fetchedAt, context.now, context.refreshIntervalMs),
      refreshFailed: reading.refreshFailed,
    },
  ];
}

function accountSources<K extends LimitAgentId>(
  agentId: K,
  name: string,
  cached: CachedUsage<PersistedAccountRow<LimitUsageById[K], unknown>[], unknown>,
  context: ReadContext,
): LimitSource[] {
  const readings = pickAccountReadings(cached.latest, cached.lastSuccess);
  return readings.map((reading) => ({
    agentId,
    rowId: `${agentId}-${reading.accountId}`,
    title: readings.length > 1 && reading.label !== "Default" ? `${name} ${reading.label}` : name,
    limits: getUsageLimits(agentId, reading.usage, reading.fetchedAt),
    fetchedAt: reading.fetchedAt,
    isStale: isReadingStale(reading.fetchedAt, context.now, context.refreshIntervalMs),
    refreshFailed: reading.refreshFailed,
  }));
}

const providers: {
  [K in LimitAgentId]: { visibility: keyof AgentVisibilityPreferences; read: (context: ReadContext) => LimitSource[] };
} = {
  amp: { visibility: "showAmp", read: (c) => singleSource("amp", "Amp", useAmpUsage.readCached(), c) },
  antigravity: {
    visibility: "showAntigravity",
    read: (c) => singleSource("antigravity", "Antigravity", useAntigravityUsage.readCached(), c),
  },
  claude: {
    visibility: "showClaude",
    read: (c) => accountSources("claude", "Claude", useClaudeAccounts.readCached(), c),
  },
  clinepass: {
    visibility: "showClinePass",
    read: (c) => accountSources("clinepass", "ClinePass", useClinePassAccounts.readCached(), c),
  },
  codex: { visibility: "showCodex", read: (c) => accountSources("codex", "Codex", useCodexAccounts.readCached(), c) },
  copilot: {
    visibility: "showCopilot",
    read: (c) => accountSources("copilot", "Copilot", useCopilotAccounts.readCached(), c),
  },
  cursor: { visibility: "showCursor", read: (c) => singleSource("cursor", "Cursor", useCursorUsage.readCached(), c) },
  droid: { visibility: "showDroid", read: (c) => singleSource("droid", "Droid", useDroidUsage.readCached(), c) },
  gemini: { visibility: "showGemini", read: (c) => singleSource("gemini", "Gemini", useGeminiUsage.readCached(), c) },
  grok: { visibility: "showGrok", read: (c) => singleSource("grok", "Grok", useGrokUsage.readCached(), c) },
  kimi: { visibility: "showKimi", read: (c) => accountSources("kimi", "Kimi", useKimiAccounts.readCached(), c) },
  minimax: {
    visibility: "showMinimax",
    read: (c) => singleSource("minimax", "MiniMax", useMiniMaxUsage.readCached(), c),
  },
  minimaxcn: {
    visibility: "showMinimaxCN",
    read: (c) => singleSource("minimaxcn", "MinimaxCN", useMinimaxCNUsage.readCached(), c),
  },
  mistral: {
    visibility: "showMistral",
    read: (c) => singleSource("mistral", "Mistral", useMistralUsage.readCached(), c),
  },
  "opencode-go": {
    visibility: "showOpencodeGo",
    read: (c) => singleSource("opencode-go", "OpenCode Go", useOpencodegoUsage.readCached(), c),
  },
  raycast: {
    visibility: "showRaycast",
    read: (c) => singleSource("raycast", "Raycast", useRaycastUsage.readCached(), c),
  },
  synthetic: {
    visibility: "showSynthetic",
    read: (c) => accountSources("synthetic", "Synthetic", useSyntheticAccounts.readCached(), c),
  },
  zai: { visibility: "showZai", read: (c) => accountSources("zai", "z.ai", useZaiAccounts.readCached(), c) },
};

function isLimitProvider(agentId: AgentId): agentId is LimitAgentId {
  return agentId in providers;
}

function readSources(order: readonly AgentId[]): { sources: LimitSource[]; enabledCount: number } {
  const prefs = getPreferenceValues<Preferences>();
  const context = { now: Date.now(), refreshIntervalMs: Number(prefs.backgroundRefreshInterval ?? "1") * 60_000 };
  const enabled = order.filter(isLimitProvider).filter((agentId) => prefs[providers[agentId].visibility] !== false);
  return { sources: enabled.flatMap((agentId) => providers[agentId].read(context)), enabledCount: enabled.length };
}

const providerIcons: Record<LimitAgentId, string> = {
  amp: "amp-icon.svg",
  antigravity: "antigravity-icon.svg",
  claude: "claude-icon.svg",
  clinepass: "clinepass-icon.svg",
  codex: "codex-icon.svg",
  copilot: "copilot-icon.svg",
  cursor: "cursor-icon.svg",
  droid: "droid-icon.svg",
  gemini: "gemini-icon.png",
  grok: "grok-icon.svg",
  kimi: "kimi-icon.ico",
  minimax: "minimax-icon.svg",
  minimaxcn: "minimaxcn-icon.svg",
  mistral: "mistral-icon.png",
  "opencode-go": "opencode-go-icon.svg",
  raycast: "raycast-icon.svg",
  synthetic: "synthetic-icon.svg",
  zai: "zai-icon.svg",
};

const warningColors = { critical: Color.Red, warning: Color.Yellow } as const;

function openDetails(rowId?: string): Promise<void> {
  return launchCommand({
    name: "agent-usage",
    type: LaunchType.UserInitiated,
    ...(rowId ? { context: { selectedAgentId: rowId } } : {}),
  });
}

export default function UsageLimits() {
  const [order, setOrder] = useState<readonly AgentId[] | null>(null);
  const [snapshot, setSnapshot] = useState(() => readSources(DEFAULT_AGENT_ORDER));
  const [isRefreshing, setIsRefreshing] = useState(false);

  useEffect(() => {
    void LocalStorage.getItem<string>(AGENT_ORDER_KEY).then((stored) => {
      const parsed = parseStoredAgentOrder(stored, isDefaultAgentId, DEFAULT_AGENT_ORDER) ?? DEFAULT_AGENT_ORDER;
      setOrder(parsed);
      setSnapshot(readSources(parsed));
    });
  }, []);

  // the manifest interval only refreshes hidden cards. A visible card rereads the cache itself.
  useEffect(() => {
    if (!order) return;
    const id = setInterval(() => setSnapshot(readSources(order)), 60_000);
    return () => clearInterval(id);
  }, [order]);

  const refresh = async () => {
    setIsRefreshing(true);
    try {
      await launchCommand({ name: "refresh-agent-usage", type: LaunchType.UserInitiated });
    } finally {
      setSnapshot(readSources(order ?? DEFAULT_AGENT_ORDER));
      setIsRefreshing(false);
    }
  };

  const mode = getPercentageDisplayMode();
  const now = Date.now();
  const gauges = selectGaugeLimits(snapshot.sources);

  const emptyState =
    snapshot.enabledCount === 0
      ? { title: "No providers enabled", subtitle: "Turn on a provider in the Agent Usage preferences" }
      : snapshot.sources.length === 0
        ? { title: "No usage yet", subtitle: "Open Agent Usage or enable Refresh Agent Usage" }
        : { title: "No usage limits reported", subtitle: "Open Agent Usage for balances and details" };

  const renderGauge = (gauge: GaugeLimit) => {
    const level = getWarningLevel(gauge.percentageRemaining);
    const color = level ? warningColors[level] : undefined;
    const displayPercent = toDisplayPercent(gauge.percentageRemaining, mode);
    return (
      <Widget.Gauges.Item
        key={`${gauge.source.rowId}:${gauge.key}`}
        id={`${gauge.source.rowId}:${gauge.key}`}
        title={`${gauge.source.title} ${gauge.name ?? gauge.label}`}
        subtitle={gauge.label}
        icon={{ source: providerIcons[gauge.source.agentId], tintColor: color ?? Color.PrimaryText }}
        value={mode === "remaining" ? `${Math.round(displayPercent)}% left` : undefined}
        fraction={displayPercent / 100}
        color={color}
        isStale={gauge.source.isStale || gauge.source.refreshFailed}
        tooltip={
          [formatResetsIn(gauge.resetsAt, now), formatStaleTooltip(gauge.source)].filter(Boolean).join(". ") ||
          undefined
        }
        actions={
          <ActionPanel>
            <Action
              title={`Open ${gauge.source.title} Details`}
              icon={Icon.BarChart}
              onAction={() => openDetails(gauge.source.rowId)}
            />
          </ActionPanel>
        }
      />
    );
  };

  return (
    <Widget.Gauges
      isLoading={order === null || isRefreshing}
      actions={
        <ActionPanel>
          <Action title="Open Agent Usage" icon={Icon.BarChart} onAction={() => openDetails()} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
        </ActionPanel>
      }
    >
      {gauges.map(renderGauge)}
      <Widget.EmptyState {...emptyState} />
    </Widget.Gauges>
  );
}
