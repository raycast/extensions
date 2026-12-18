import {
  Action,
  ActionPanel,
  Keyboard,
  List,
  LocalStorage,
  openExtensionPreferences,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import type { LaunchProps } from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { icons } from "./agents/icons.ts";
import type { AccountUsageState } from "./accounts/types.ts";
import { formatClock, sentenceCase, withCredentialStatus } from "./agents/format.ts";
import {
  activeFirst,
  agentMoves,
  AGENT_ORDER_KEY,
  DEFAULT_AGENT_ORDER,
  getInitialSelectedRowId,
  getRequestedSelectedRowId,
  parseStoredAgentOrder,
} from "./agents/order.ts";
import { useProviderStates } from "./agents/provider-hooks.ts";
import type { Accessory, AgentDefinition, AgentId, UsageState } from "./agents/types.ts";
import { isAgentActive } from "./agents/provider-icon.ts";
import { getAgentIcon } from "./agents/ui.tsx";
import { ollamaRenderer, copilotRenderer } from "./agents/quota-windows.tsx";
import type { QuotaSummary, QuotaError } from "./agents/quota-data.ts";
import { MetricsView, type MetricsAgent } from "./agents/MetricsView.tsx";
import {
  getAgentMetricPrefs,
  OVERVIEW_METRICS_KEY,
  parseOverviewMetricPrefs,
  type OverviewMetricPrefs,
} from "./agents/overview-metrics.ts";
import { setupNoticeText, type UsageCard, type UsageCardRow } from "./agents/usage-card.ts";
import { useLocalActivity } from "./agents/use-local-activity.ts";
import { buildDetailCard, prepareUsageCard, renderUsageCardMarkdown } from "./agents/usage-card-view.tsx";
import type { RefreshOutcome } from "./agents/usage-cache.ts";
import { heldBackStatus, refreshEach, refreshSummary } from "./agents/refresh-summary.ts";
import { AGENT_SETUP } from "./agents/setup-actions.ts";
import { getAntigravityAccessory, renderAntigravityDetail } from "./antigravity/renderer.tsx";
import type { AntigravityError, AntigravityUsage } from "./antigravity/types.ts";
import { claudeAccount, getClaudeAccessory, renderClaudeDetail } from "./claude/renderer.tsx";
import type { ClaudeError, ClaudeUsage } from "./claude/types.ts";
import { codexAccount, getCodexAccessory, renderCodexDetail } from "./codex/renderer.tsx";
import type { CodexError, CodexUsage } from "./codex/types.ts";
import { getDevinAccessory, renderDevinDetail } from "./devin/renderer.tsx";
import type { DevinError, DevinUsage } from "./devin/types.ts";
import { getMuseAccessory, renderMuseDetail } from "./muse/renderer.tsx";
import type { MuseError, MuseUsage } from "./muse/types.ts";
import { getCursorAccessory, renderCursorDetail } from "./cursor/renderer.tsx";
import type { CursorError, CursorUsage } from "./cursor/types.ts";
import { getOpencodegoAccessory, renderOpencodegoDetail } from "./opencode-go/renderer.tsx";
import type { OpencodegoError, OpencodegoUsage } from "./opencode-go/types.ts";
import { getOpenRouterAccessory, renderOpenRouterDetail } from "./openrouter/renderer.tsx";
import type { OpenRouterError, OpenRouterUsage } from "./openrouter/types.ts";

type ErrorLike = { type: string; message: string; hint?: string };

/** The "All models" row: every configured agent's card, stacked. */
const OVERVIEW_ROW_ID = "all-usage";
const METRICS_SHORTCUT: Keyboard.Shortcut = { modifiers: ["cmd", "shift"], key: "u" };
type CommandLaunchContext = { selectedAgentId?: string };

interface AgentRegistryEntry<TUsage, TError extends ErrorLike> extends AgentDefinition {
  renderDetail: (usage: TUsage | null, error: TError | null) => React.ReactNode;
  getAccessory: (usage: TUsage | null, error: TError | null, isLoading: boolean) => Accessory;
}

/** Providers rendered from account rows — they have no single-usage hook. */
type MultiAccountAgentId = "claude" | "codex";

interface ModelUsageById {
  ollama: QuotaSummary;
  copilot: QuotaSummary;
  muse: MuseUsage;
  devin: DevinUsage;
  claude: ClaudeUsage;
  codex: CodexUsage;
  cursor: CursorUsage;
  antigravity: AntigravityUsage;
  "opencode-go": OpencodegoUsage;
  openrouter: OpenRouterUsage;
}

interface AgentErrorById {
  ollama: QuotaError;
  copilot: QuotaError;
  muse: MuseError;
  devin: DevinError;
  claude: ClaudeError;
  codex: CodexError;
  cursor: CursorError;
  antigravity: AntigravityError;
  "opencode-go": OpencodegoError;
  openrouter: OpenRouterError;
}

type AgentRegistry = {
  [K in AgentId]: AgentRegistryEntry<ModelUsageById[K], AgentErrorById[K]>;
};

interface AgentView extends AgentDefinition {
  error: ErrorLike | null;
  active: boolean;
  isLoading: boolean;
  revalidate: () => Promise<RefreshOutcome>;
  getAccessory: () => Accessory;
  renderDetail: () => React.ReactNode;
  insights?: UsageCardRow[];
  lastFetchedAt?: number;
  /** A rate limit or network error that kept earlier numbers, dated `lastFetchedAt`. */
  heldBack?: { type: string; message: string };
}

/** A list row for one named account of a multi-account provider. */
interface AccountedAgentView {
  /** Unique key for this row — e.g. "codex-abc123" */
  rowId: string;
  agentId: AgentId;
  accountLabel: string;
  subtitle?: string;
  settingsUrl?: string;
  error: ErrorLike | null;
  active: boolean;
  isLoading: boolean;
  revalidate: () => Promise<RefreshOutcome>;
  getAccessory: () => Accessory;
  renderDetail: () => React.ReactNode;
  /** Whether this account's token matches the one configured in OpenCode */
  isOpenCodeActive?: boolean;
  insights?: UsageCardRow[];
  lastFetchedAt?: number;
  /** A rate limit or network error that kept earlier numbers, dated `lastFetchedAt`. */
  heldBack?: { type: string; message: string };
}

type ListRow = { kind: "agent"; view: AgentView } | { kind: "accounted"; view: AccountedAgentView };

function rowAgentId(row: ListRow): AgentId {
  return row.kind === "agent" ? row.view.id : row.view.agentId;
}

/** Plain lines under a card image, one per note. */
function withNotes(markdown: string, notes: string[]): string {
  if (!markdown || !notes.length) return markdown;
  return `${markdown}\n\n${notes.join("  \n")}`;
}

function listAccessory(view: AgentView | AccountedAgentView): Accessory {
  const accessory = view.getAccessory();
  if (view.error?.type === "not_configured") return { text: "Set Up", tooltip: view.error.message };
  return accessory;
}

const AGENT_REGISTRY: AgentRegistry = {
  ollama: {
    id: "ollama",
    name: "Ollama",
    description: "Ollama usage",
    settingsUrl: "https://ollama.com/settings",
    ...ollamaRenderer,
  },
  copilot: {
    id: "copilot",
    name: "GitHub Copilot",
    description: "GitHub Copilot usage",
    settingsUrl: "https://github.com/settings/copilot",
    ...copilotRenderer,
  },
  muse: {
    id: "muse",
    name: "Muse Code",
    description: "Meta Muse Code",
    settingsUrl: "https://dev.meta.ai",
    renderDetail: renderMuseDetail,
    getAccessory: getMuseAccessory,
  },
  devin: {
    id: "devin",
    name: "Devin",
    description: "Cognition Devin",
    settingsUrl: "https://app.devin.ai/settings/usage",
    renderDetail: renderDevinDetail,
    getAccessory: getDevinAccessory,
  },
  claude: {
    id: "claude",
    name: "Claude Code",
    description: "Anthropic Claude Code",
    settingsUrl: "https://claude.ai/settings/billing",
    renderDetail: renderClaudeDetail,
    getAccessory: getClaudeAccessory,
  },
  codex: {
    id: "codex",
    name: "Codex",
    description: "OpenAI Codex CLI",
    settingsUrl: "https://chatgpt.com/codex/settings/usage",
    renderDetail: renderCodexDetail,
    getAccessory: getCodexAccessory,
  },
  cursor: {
    id: "cursor",
    name: "Cursor",
    description: "Cursor AI Code Editor",
    settingsUrl: "https://cursor.com/dashboard?tab=usage",
    renderDetail: renderCursorDetail,
    getAccessory: getCursorAccessory,
  },
  antigravity: {
    id: "antigravity",
    name: "Antigravity",
    description: "Google Antigravity",
    renderDetail: renderAntigravityDetail,
    getAccessory: getAntigravityAccessory,
  },
  "opencode-go": {
    id: "opencode-go",
    name: "OpenCode Go",
    description: "OpenCode Go Subscription",
    settingsUrl: "https://opencode.ai",
    renderDetail: renderOpencodegoDetail,
    getAccessory: getOpencodegoAccessory,
  },
  openrouter: {
    id: "openrouter",
    name: "OpenRouter",
    description: "OpenRouter Credit Balance",
    settingsUrl: "https://openrouter.ai/credits",
    renderDetail: renderOpenRouterDetail,
    getAccessory: getOpenRouterAccessory,
  },
};

const AGENT_IDS: AgentId[] = [...DEFAULT_AGENT_ORDER];

function isAgentId(value: string): value is AgentId {
  return value in AGENT_REGISTRY;
}

function createAgentView<TUsage, TError extends ErrorLike>(
  config: AgentRegistryEntry<TUsage, TError>,
  state: UsageState<TUsage, TError>,
): AgentView {
  return {
    id: config.id,
    name: config.name,
    description: config.description,
    settingsUrl: config.settingsUrl,
    error: state.error,
    active: isAgentActive(state),
    isLoading: state.isLoading,
    insights: state.insights,
    lastFetchedAt: state.lastFetchedAt,
    heldBack: state.heldBack,
    revalidate: state.revalidate,
    getAccessory: () =>
      withCredentialStatus(config.getAccessory(state.usage, state.error, state.isLoading), state.credentialStatus),
    renderDetail: () => config.renderDetail(state.usage, state.error),
  };
}

function createAccountedViews<TUsage, TError extends { type: string; message: string }>(
  agentId: AgentId,
  settingsUrl: string | undefined,
  accountStates: AccountUsageState<TUsage, TError>[],
  getAccount: (usage: TUsage | null) => string | undefined,
  renderDetail: (usage: TUsage | null, error: TError | null) => React.ReactNode,
  getAccessory: (usage: TUsage | null, error: TError | null, isLoading: boolean) => Accessory,
): AccountedAgentView[] {
  return accountStates.map((state) => ({
    rowId: `${agentId}-${state.accountId}`,
    agentId,
    accountLabel: state.label,
    subtitle: accountStates.length > 1 ? getAccount(state.usage) : undefined,
    settingsUrl,
    error: state.error,
    active: isAgentActive(state),
    isLoading: state.isLoading,
    insights: state.insights,
    lastFetchedAt: state.lastFetchedAt,
    heldBack: state.heldBack,
    revalidate: state.revalidate,
    getAccessory: () => getAccessory(state.usage, state.error, state.isLoading),
    renderDetail: () => renderDetail(state.usage, state.error),
    isOpenCodeActive: state.isOpenCodeActive,
  }));
}

export default function Command(props: LaunchProps<{ launchContext: CommandLaunchContext }>) {
  return <ModelUsage {...props} />;
}

function ModelUsage(props: LaunchProps<{ launchContext: CommandLaunchContext }>) {
  const { push } = useNavigation();

  const {
    ollamaState,
    copilotState,
    museState,
    devinState,
    antigravityState,
    claudeState,
    codexState,
    cursorState,
    opencodegoState,
    openrouterState,
  } = useProviderStates();

  const claudeLocal = useLocalActivity("claude", claudeState.accounts);
  const codexLocal = useLocalActivity("codex", codexState.accounts);

  const agentViews: Omit<Record<AgentId, AgentView>, MultiAccountAgentId> = {
    ollama: createAgentView(AGENT_REGISTRY.ollama, ollamaState),
    copilot: createAgentView(AGENT_REGISTRY.copilot, copilotState),
    muse: createAgentView(AGENT_REGISTRY.muse, museState),
    devin: createAgentView(AGENT_REGISTRY.devin, devinState),
    cursor: createAgentView(AGENT_REGISTRY.cursor, cursorState),
    antigravity: createAgentView(AGENT_REGISTRY.antigravity, antigravityState),
    "opencode-go": createAgentView(AGENT_REGISTRY["opencode-go"], opencodegoState),
    openrouter: createAgentView(AGENT_REGISTRY.openrouter, openrouterState),
  };

  const claudeAccountedViews = createAccountedViews(
    "claude",
    AGENT_REGISTRY.claude.settingsUrl,
    claudeState.accounts.map((state) => ({
      ...state,
      insights: [...(state.insights ?? []), ...(claudeLocal[state.accountId] ?? [])],
    })),
    claudeAccount,
    renderClaudeDetail,
    getClaudeAccessory,
  );

  const codexAccountedViews = createAccountedViews(
    "codex",
    AGENT_REGISTRY.codex.settingsUrl,
    codexState.accounts.map((state) => ({
      ...state,
      insights: [...(state.insights ?? []), ...(codexLocal[state.accountId] ?? [])],
    })),
    codexAccount,
    renderCodexDetail,
    getCodexAccessory,
  );

  const [agentOrder, setAgentOrder] = useState<AgentId[]>(() => [...DEFAULT_AGENT_ORDER]);
  const [hasStoredAgentOrder, setHasStoredAgentOrder] = useState(false);
  const [orderLoaded, setOrderLoaded] = useState(false);

  useEffect(() => {
    LocalStorage.getItem<string>(AGENT_ORDER_KEY).then((stored) => {
      const parsed = parseStoredAgentOrder(stored, isAgentId, AGENT_IDS);
      if (parsed) {
        setAgentOrder(parsed);
        setHasStoredAgentOrder(true);
      }
      setOrderLoaded(true);
    });
  }, []);

  const saveOrder = useCallback(async (newOrder: AgentId[]) => {
    setAgentOrder(newOrder);
    setHasStoredAgentOrder(true);
    await LocalStorage.setItem(AGENT_ORDER_KEY, JSON.stringify(newOrder));
  }, []);

  const resetAgentOrder = useCallback(async () => {
    await LocalStorage.removeItem(AGENT_ORDER_KEY);
    setAgentOrder([...DEFAULT_AGENT_ORDER]);
    setHasStoredAgentOrder(false);
    await showToast({
      title: "Order Reset",
      message: "Restored the default order.",
      style: Toast.Style.Success,
    });
  }, []);

  const [metricPrefs, setMetricPrefs] = useState<OverviewMetricPrefs>({});

  useEffect(() => {
    LocalStorage.getItem<string>(OVERVIEW_METRICS_KEY).then((stored) => {
      setMetricPrefs(parseOverviewMetricPrefs(stored));
    });
  }, []);

  const saveMetricPrefs = useCallback(async (next: OverviewMetricPrefs) => {
    setMetricPrefs(next);
    await LocalStorage.setItem(OVERVIEW_METRICS_KEY, JSON.stringify(next));
  }, []);

  // Build a flat list of renderable items — each is either a standard AgentView or an AccountedAgentView
  const allRows = useMemo<ListRow[]>(() => {
    const rows = agentOrder.flatMap((agentId): ListRow[] => {
      if (agentId === "claude") {
        return claudeAccountedViews.map((view) => ({ kind: "accounted", view }));
      }
      if (agentId === "codex") {
        return codexAccountedViews.map((view) => ({ kind: "accounted", view }));
      }
      if (agentId in agentViews) {
        const view = agentViews[agentId as keyof typeof agentViews];
        return [{ kind: "agent", view }];
      }
      return [];
    });
    return activeFirst(rows, (row) => row.view.active);
  }, [agentOrder, claudeAccountedViews, codexAccountedViews, agentViews]);

  const requestedSelectedAgentId = props.launchContext?.selectedAgentId;
  const [selectedItemId, setSelectedItemId] = useState<string | undefined>(() =>
    getRequestedSelectedRowId(requestedSelectedAgentId),
  );
  // The menu bar can request an account row that only exists once that provider's
  // accounts load. Keep the target pending so the fallback below doesn't steal it.
  const pendingRowId = useRef(getRequestedSelectedRowId(requestedSelectedAgentId));

  const isLoading =
    allRows.some((row) => row.view.isLoading) || [claudeState, codexState].some((state) => state.isLoading);

  useEffect(() => {
    if (!orderLoaded) return;

    const selectableRows = allRows.map((row) =>
      row.kind === "agent"
        ? { agentId: row.view.id, rowId: row.view.id }
        : { agentId: row.view.agentId, rowId: row.view.rowId },
    );
    const allIds = selectableRows.map((row) => row.rowId);

    const target = pendingRowId.current;
    if (target) {
      if (allIds.includes(target)) {
        pendingRowId.current = undefined;
        setSelectedItemId(target);
        return;
      }
      // Still waiting on the provider that owns the requested row: don't fall back yet.
      if (isLoading) return;
      pendingRowId.current = undefined;
    }

    if (allRows.length === 0) {
      if (selectedItemId !== undefined) {
        setSelectedItemId(undefined);
      }
      return;
    }

    if (selectedItemId && (allIds.includes(selectedItemId) || selectedItemId === OVERVIEW_ROW_ID)) return;
    setSelectedItemId(
      allRows.length > 1
        ? OVERVIEW_ROW_ID
        : getInitialSelectedRowId(selectableRows, hasStoredAgentOrder ? agentOrder : undefined),
    );
  }, [selectedItemId, allRows, agentOrder, hasStoredAgentOrder, orderLoaded, isLoading]);

  // One refresh per hook (accounts share theirs), named for the toast.
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    const toast = await showToast({ title: "Refreshing…", style: Toast.Style.Animated });
    try {
      const results = await refreshEach(
        allRows.map((row) => ({ refresh: row.view.revalidate, name: AGENT_REGISTRY[rowAgentId(row)].name })),
      );
      const summary = refreshSummary(results);
      toast.style = summary.ok ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = summary.title;
      toast.message = summary.message;
    } catch (error) {
      toast.style = Toast.Style.Failure;
      toast.title = "Refresh failed";
      toast.message = error instanceof Error ? error.message : undefined;
    } finally {
      setRefreshing(false);
    }
  };

  const refreshTitle = refreshing ? "Refreshing…" : "Refresh";
  // Beside each card's name, the clock time its numbers are from: a fact that doesn't tick, so
  // nothing drifts as providers resolve at different times.
  const updatedText = (row: ListRow): string | undefined => {
    if (refreshing) return "Refreshing…";
    const { lastFetchedAt, isLoading: rowLoading } = row.view;
    if (rowLoading && !lastFetchedAt) return undefined;
    return lastFetchedAt ? `Last updated ${formatClock(lastFetchedAt)}` : undefined;
  };

  // Agents that are set up (or failing for a reason worth seeing) — skip ones never configured
  // and ones still on their first load.
  const overviewRows = allRows.filter(
    (row) => row.view.error?.type !== "not_configured" && !(row.view.isLoading && !row.view.lastFetchedAt),
  );
  function rowCard(row: ListRow, overview = false): UsageCard {
    const { view } = row;
    const agentId = rowAgentId(row);
    const name = AGENT_REGISTRY[agentId].name;
    const loading = view.isLoading && !view.lastFetchedAt;
    if (view.error?.type === "not_configured") {
      // Not connected: the card says how to connect, in place of metrics.
      return prepareUsageCard({
        agentId,
        detail: null,
        title: name,
        notice: { message: setupNoticeText(view.error.message), hint: "After signing in, press ⌘R to check again." },
      });
    }
    if (view.error) {
      // A failure reads like the not-connected card: what's wrong under the title, the fix in a box.
      return prepareUsageCard({
        agentId,
        detail: null,
        title: name,
        updated: updatedText(row),
        noticeLabel: sentenceCase(view.getAccessory().text ?? "Error"),
        notice: { message: view.error.message, hint: view.error.hint },
      });
    }
    const status = loading ? view.getAccessory().text : undefined;
    return prepareUsageCard({
      agentId,
      detail: view.renderDetail(),
      insights: view.insights,
      title: name,
      status,
      updated: updatedText(row),
      metrics: overview ? getAgentMetricPrefs(metricPrefs, agentId) : undefined,
    });
  }

  // A rate limit or network error that kept a card's earlier numbers, said under the card.
  const staleNote = (row: ListRow): string | undefined =>
    row.view.heldBack ? heldBackStatus(row.view.heldBack, row.view.lastFetchedAt) : undefined;
  const overviewNotes = overviewRows.flatMap((row) => {
    const note = staleNote(row);
    return note ? [`${AGENT_REGISTRY[rowAgentId(row)].name}: ${note}`] : [];
  });
  const overviewMarkdown = withNotes(
    renderUsageCardMarkdown(overviewRows.map((row) => rowCard(row, true))),
    overviewNotes,
  );
  const rowMarkdown = (row: ListRow) => {
    const note = staleNote(row);
    return withNotes(renderUsageCardMarkdown([rowCard(row)]), note ? [note] : []);
  };

  // One section per agent, in list order: header from its first account, metrics from all of them.
  const openMetrics = () => {
    const byAgent = new Map<AgentId, MetricsAgent>();
    for (const row of overviewRows) {
      const agentId = rowAgentId(row);
      const card = buildDetailCard(row.view.renderDetail());
      const agent = byAgent.get(agentId) ?? {
        agentId,
        name: AGENT_REGISTRY[agentId].name,
        active: false,
        account: card.account,
        plan: card.badge,
        metrics: [],
        status: row.view.error ? "Error" : undefined,
      };
      agent.active ||= row.view.active;
      for (const metric of [...card.sections.flat(), ...(row.view.insights ?? [])]) {
        if (agent.metrics.some((existing) => existing.label === metric.label)) continue;
        agent.metrics.push({
          group: metric.group,
          label: metric.label,
          value: [metric.value, metric.meta].filter(Boolean).join(" · "),
        });
      }
      byAgent.set(agentId, agent);
    }
    push(<MetricsView agents={[...byAgent.values()]} prefs={metricPrefs} onPrefsChange={saveMetricPrefs} />);
  };

  const listedAgents = allRows.map((row) => ({
    agentId: rowAgentId(row),
    active: row.view.active,
  }));
  const isDefaultOrder = agentOrder.every((agentId, index) => agentId === DEFAULT_AGENT_ORDER[index]);
  // Raycast has no disabled actions, so the move that isn't possible is left out: the first agent
  // has no Move Up, the last no Move Down. Agents move within their group (ones in use come first).
  function reorderActions(index: number) {
    const { up, down } = agentMoves(agentOrder, listedAgents, index);
    if (!up && !down && isDefaultOrder) return null;
    return (
      <ActionPanel.Section title="Order">
        {up && (
          <Action
            title="Move Up" // eslint-disable-line @raycast/prefer-title-case
            icon={icons.moveUp}
            shortcut={Keyboard.Shortcut.Common.MoveUp}
            onAction={() => saveOrder(up)}
          />
        )}
        {down && (
          <Action
            title="Move Down"
            icon={icons.moveDown}
            shortcut={Keyboard.Shortcut.Common.MoveDown}
            onAction={() => saveOrder(down)}
          />
        )}
        {!isDefaultOrder && <Action title="Reset Order" icon={icons.reset} onAction={resetAgentOrder} />}
      </ActionPanel.Section>
    );
  }

  const settingsAction = (
    <Action title="Open Extension Preferences" icon={icons.settings} onAction={openExtensionPreferences} />
  );

  // An agent that isn't connected: how to connect it, then a check that says whether it worked.
  const isNotConnected = (row: ListRow) => row.view.error?.type === "not_configured";
  const checkAgain = async (row: ListRow) => {
    const name = AGENT_REGISTRY[rowAgentId(row)].name;
    const toast = await showToast({ title: `Checking ${name}…`, style: Toast.Style.Animated });
    const outcome = await row.view.revalidate();
    if (outcome.notConfigured) {
      toast.style = Toast.Style.Failure;
      toast.title = `${name} still not connected`;
      toast.message = "Sign in, then check again.";
    } else {
      const summary = refreshSummary([{ name, outcome }]);
      toast.style = summary.ok ? Toast.Style.Success : Toast.Style.Failure;
      toast.title = summary.ok ? `${name} connected` : summary.title;
      toast.message = summary.message;
    }
  };
  const setupActions = (row: ListRow) => {
    const setup = AGENT_SETUP[rowAgentId(row)];
    return (
      <ActionPanel.Section>
        {setup.command && (
          <Action.CopyToClipboard title={`Copy "${setup.command}"`} content={setup.command} icon={icons.terminal} />
        )}
        {setup.keyUrl && <Action.OpenInBrowser title="Get API Key" icon={icons.openExternal} url={setup.keyUrl} />}
        {setup.keyPreference && (
          <Action title={`Enter ${setup.keyPreference}`} icon={icons.apiKey} onAction={openExtensionPreferences} />
        )}
        <Action
          title="Check Again"
          icon={icons.refresh}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={() => checkAgain(row)}
        />
      </ActionPanel.Section>
    );
  };
  const emptyOverview = isLoading
    ? "Loading usage…"
    : "### Connect an agent\n\nSelect an agent on the left for setup instructions. Its usage will appear here after you sign in and refresh.";

  return (
    <List
      isLoading={!orderLoaded || isLoading || refreshing}
      searchBarPlaceholder="Search agents and accounts…"
      isShowingDetail
      selectedItemId={selectedItemId}
      onSelectionChange={(id) => setSelectedItemId(id ?? undefined)}
    >
      {orderLoaded && !isLoading && allRows.length === 0 && (
        <List.EmptyView
          title="No agents found"
          description="Sign in to an agent such as Claude Code or Codex, or add an API key in preferences, then refresh."
          icon={icons.app}
          actions={<ActionPanel>{settingsAction}</ActionPanel>}
        />
      )}
      {orderLoaded && allRows.length > 1 && (
        <List.Item
          key={OVERVIEW_ROW_ID}
          id={OVERVIEW_ROW_ID}
          icon={icons.app}
          title="All models"
          accessories={[{ text: `${overviewRows.length} ${overviewRows.length === 1 ? "agent" : "agents"}` }]}
          detail={<List.Item.Detail markdown={overviewMarkdown || emptyOverview} />}
          actions={
            <ActionPanel>
              <Action
                title={refreshTitle}
                icon={icons.refresh}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={handleRefresh}
              />
              <Action title="Choose Metrics" icon={icons.metrics} shortcut={METRICS_SHORTCUT} onAction={openMetrics} />
              {settingsAction}
            </ActionPanel>
          }
        />
      )}
      {/* One flat list under All models: no "Agents · Quota remaining" header. */}
      {orderLoaded &&
        allRows.map((row, index) => {
          const { view } = row;
          const agentId = rowAgentId(row);
          const name = AGENT_REGISTRY[agentId].name;
          const id = row.kind === "agent" ? row.view.id : row.view.rowId;
          const accessory = listAccessory(view);
          const openCodeActive = row.kind === "accounted" && row.view.isOpenCodeActive;
          return (
            <List.Item
              key={id}
              id={id}
              icon={getAgentIcon(agentId, view.active)}
              title={name}
              subtitle={row.kind === "accounted" ? row.view.subtitle : undefined}
              keywords={row.kind === "accounted" ? [row.view.accountLabel] : undefined}
              accessories={[
                ...(openCodeActive ? [{ icon: icons.openCodeActive, tooltip: "Active in OpenCode" }] : []),
                { icon: accessory.icon, text: accessory.text, tooltip: accessory.tooltip },
              ]}
              detail={<List.Item.Detail markdown={rowMarkdown(row)} />}
              actions={
                <ActionPanel>
                  {isNotConnected(row) ? (
                    setupActions(row)
                  ) : (
                    <>
                      <Action
                        title={refreshTitle}
                        icon={icons.refresh}
                        shortcut={Keyboard.Shortcut.Common.Refresh}
                        onAction={handleRefresh}
                      />
                      {view.settingsUrl && (
                        <Action.OpenInBrowser
                          title={`Open ${name} Settings`}
                          icon={icons.openExternal}
                          url={view.settingsUrl}
                          shortcut={Keyboard.Shortcut.Common.Open}
                        />
                      )}
                    </>
                  )}
                  {reorderActions(index)}
                  <ActionPanel.Section>{settingsAction}</ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })}
    </List>
  );
}
