import {
  Color,
  environment,
  getPreferenceValues,
  Image,
  LaunchType,
  LocalStorage,
  MenuBarExtra,
  launchCommand,
  openCommandPreferences,
  showHUD,
} from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { icons } from "./agents/icons.ts";
import { formatClock, latestTimestamp, withCredentialStatus } from "./agents/format.ts";
import {
  getClaudeMenuBarRateLimits,
  getCodexMenuBarRateLimits,
  getCardMenuContent,
  getMenuBarAgent,
  getMenuBarRateLimitContent,
  headlineReset,
} from "./agents/menubar-rate-limits.ts";
import type { MenuBarRateLimits, MenuBarRateRow } from "./agents/menubar-rate-limits.ts";
import {
  activeFirst,
  AGENT_ORDER_KEY,
  DEFAULT_AGENT_ORDER,
  isDefaultAgentId,
  parseStoredAgentOrder,
  resolveProviderId,
  sortByAgentOrder,
} from "./agents/order.ts";
import { useProviderStates } from "./agents/provider-hooks.ts";
import type { AgentId, Accessory } from "./agents/types.ts";
import { isAgentActive, providerIcon } from "./agents/provider-icon.ts";
import { buildDetailCard } from "./agents/usage-card-view.tsx";
import type { RefreshOutcome } from "./agents/usage-cache.ts";
import { heldBackStatus, refreshEach, refreshSummary } from "./agents/refresh-summary.ts";
import type { UsageCard } from "./agents/usage-card.ts";
import { generatePieIcon, getAgentIcon, getPercentageDisplayMode } from "./agents/ui.tsx";
import { ollamaRenderer, copilotRenderer } from "./agents/quota-windows.tsx";
import { getAntigravityAccessory, renderAntigravityDetail } from "./antigravity/renderer.tsx";
import { claudeAccount, getClaudeAccessory } from "./claude/renderer.tsx";
import { codexAccount, getCodexAccessory } from "./codex/renderer.tsx";
import { getCursorAccessory, renderCursorDetail } from "./cursor/renderer.tsx";
import { getDevinAccessory, renderDevinDetail } from "./devin/renderer.tsx";
import { getMuseAccessory, renderMuseDetail } from "./muse/renderer.tsx";
import { getOpencodegoAccessory, renderOpencodegoDetail } from "./opencode-go/renderer.tsx";
import { getOpenRouterAccessory, renderOpenRouterDetail } from "./openrouter/renderer.tsx";

interface MenuBarAgent {
  id: string;
  active: boolean;
  name: string;
  isLoading: boolean;
  /** Never set up: left out of the menu. */
  notConfigured: boolean;
  accessory: Accessory;
  revalidate: () => Promise<RefreshOutcome>;
  lastFetchedAt?: number;
  /** A rate limit or network error that kept earlier numbers, dated `lastFetchedAt`. */
  heldBack?: { type: string; message: string };
  rateLimits?: MenuBarRateLimits;
  /** The agent's detail rows, drawn as a submenu like its card. Only while it has usage to show. */
  detail?: () => ReactNode;
  rateLimitError?: string | null;
  /** True if this account's token matches the one configured in OpenCode */
  isOpenCodeActive?: boolean;
}

/** An agent row: "Claude Code · 94% · 4h 43m", the headline value and when that quota resets. */
function getMenuItemTitle(agent: MenuBarAgent, card: UsageCard | undefined, refreshing: boolean): string {
  const name = `${agent.isOpenCodeActive ? "⚡ " : ""}${agent.name}`;
  if (refreshing && !agent.isLoading) return `${name} · Refreshing…`;
  if (agent.isLoading || !agent.accessory.text) return name;
  const quotas =
    agent.rateLimits?.windows.map((window) => ({ remaining: window.percentageRemaining, reset: window.resetsIn })) ??
    card?.sections.flat().flatMap((row) => (row.bar ? [{ remaining: row.bar.remaining, reset: row.meta }] : [])) ??
    [];
  return [name, agent.accessory.text, headlineReset(quotas, agent.accessory.text, getPercentageDisplayMode())]
    .filter(Boolean)
    .join(" · ");
}

/** Quota rows get the pie the main list uses; Limit resets an arrow, red or orange as its expiry nears. */
function rowIcon(row: MenuBarRateRow): Image.ImageLike | undefined {
  if (row.percentageRemaining !== undefined) return generatePieIcon(row.percentageRemaining);
  if (row.title !== "Limit resets") return undefined;
  if (row.tone === "critical") return { ...icons.limitReset, tintColor: Color.Red };
  if (row.tone === "warning") return { ...icons.limitReset, tintColor: Color.Orange };
  return icons.limitReset;
}

/**
 * Raycast leaves ~5pt between an item's title and its grey subtitle; a six-per-em space (~2.2pt) and a hair space (~0.84pt) make it ~8pt.
 */
function spaced(subtitle: string | undefined): string | undefined {
  return subtitle ? `\u2006\u200A${subtitle}` : subtitle;
}

function getMenuItemTooltip(usageTooltip?: string): string {
  const actionHint = "Click to open details";
  return usageTooltip ? `${usageTooltip}\n${actionHint}` : actionHint;
}

export default function MenuBarCommand() {
  const display = getPreferenceValues<Preferences>().menuBarDisplay ?? "icon";
  if (display === "hidden") return null;
  return <UsageMenu display={display} />;
}

function UsageMenu({ display }: { display: string }) {
  const percentageDisplayMode = getPercentageDisplayMode();
  const [agentOrder, setAgentOrder] = useState<readonly AgentId[]>(DEFAULT_AGENT_ORDER);
  const refreshLock = useRef(false);
  const [refreshingTarget, setRefreshingTarget] = useState<"claude" | "codex" | "agent" | "all" | null>(null);
  /** The agent a click on its row is refreshing, while it runs. */
  const [refreshingAgentId, setRefreshingAgentId] = useState<string | null>(null);

  const loadAgentOrder = useCallback(async () => {
    const stored = await LocalStorage.getItem<string>(AGENT_ORDER_KEY);
    const parsed = parseStoredAgentOrder(stored, isDefaultAgentId, DEFAULT_AGENT_ORDER);
    setAgentOrder(parsed ?? DEFAULT_AGENT_ORDER);
  }, []);

  useEffect(() => {
    void loadAgentOrder();
  }, [loadAgentOrder]);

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

  // Single-account agents - memoized to prevent unnecessary re-renders
  const singleAgents = useMemo<MenuBarAgent[]>(
    () => [
      {
        id: "ollama",
        name: "Ollama",
        active: isAgentActive(ollamaState),
        isLoading: ollamaState.isLoading,
        notConfigured: ollamaState.error?.type === "not_configured",
        accessory: ollamaRenderer.getAccessory(ollamaState.usage, ollamaState.error, ollamaState.isLoading),
        detail:
          ollamaState.usage && !ollamaState.error
            ? () => ollamaRenderer.renderDetail(ollamaState.usage, null)
            : undefined,
        revalidate: ollamaState.revalidate,
        lastFetchedAt: ollamaState.lastFetchedAt,
        heldBack: ollamaState.heldBack,
      },
      {
        id: "copilot",
        name: "GitHub Copilot",
        active: isAgentActive(copilotState),
        isLoading: copilotState.isLoading,
        notConfigured: copilotState.error?.type === "not_configured",
        accessory: copilotRenderer.getAccessory(copilotState.usage, copilotState.error, copilotState.isLoading),
        detail:
          copilotState.usage && !copilotState.error
            ? () => copilotRenderer.renderDetail(copilotState.usage, null)
            : undefined,
        revalidate: copilotState.revalidate,
        lastFetchedAt: copilotState.lastFetchedAt,
        heldBack: copilotState.heldBack,
      },
      {
        id: "muse",
        name: "Muse Code",
        active: isAgentActive(museState),
        isLoading: museState.isLoading,
        notConfigured: museState.error?.type === "not_configured",
        accessory: getMuseAccessory(museState.usage, museState.error, museState.isLoading),
        detail: museState.usage && !museState.error ? () => renderMuseDetail(museState.usage, null) : undefined,
        revalidate: museState.revalidate,
        lastFetchedAt: museState.lastFetchedAt,
        heldBack: museState.heldBack,
      },
      {
        id: "devin",
        name: "Devin",
        active: isAgentActive(devinState),
        isLoading: devinState.isLoading,
        notConfigured: devinState.error?.type === "not_configured",
        accessory: getDevinAccessory(devinState.usage, devinState.error, devinState.isLoading),
        detail: devinState.usage && !devinState.error ? () => renderDevinDetail(devinState.usage, null) : undefined,
        revalidate: devinState.revalidate,
        lastFetchedAt: devinState.lastFetchedAt,
        heldBack: devinState.heldBack,
      },
      {
        id: "cursor",
        name: "Cursor",
        active: isAgentActive(cursorState),
        isLoading: cursorState.isLoading,
        notConfigured: cursorState.error?.type === "not_configured",
        accessory: getCursorAccessory(cursorState.usage, cursorState.error, cursorState.isLoading),
        detail: cursorState.usage && !cursorState.error ? () => renderCursorDetail(cursorState.usage, null) : undefined,
        revalidate: cursorState.revalidate,
        lastFetchedAt: cursorState.lastFetchedAt,
        heldBack: cursorState.heldBack,
      },
      {
        id: "antigravity",
        name: "Antigravity",
        active: isAgentActive(antigravityState),
        isLoading: antigravityState.isLoading,
        notConfigured: false,
        accessory: withCredentialStatus(
          getAntigravityAccessory(antigravityState.usage, antigravityState.error, antigravityState.isLoading),
          antigravityState.credentialStatus,
        ),
        detail:
          antigravityState.usage && !antigravityState.error
            ? () => renderAntigravityDetail(antigravityState.usage, null)
            : undefined,
        revalidate: antigravityState.revalidate,
        lastFetchedAt: antigravityState.lastFetchedAt,
        heldBack: antigravityState.heldBack,
      },
      {
        id: "opencode-go",
        name: "OpenCode Go",
        active: isAgentActive(opencodegoState),
        isLoading: opencodegoState.isLoading,
        notConfigured: opencodegoState.error?.type === "not_configured",
        accessory: getOpencodegoAccessory(opencodegoState.usage, opencodegoState.error, opencodegoState.isLoading),
        detail:
          opencodegoState.usage && !opencodegoState.error
            ? () => renderOpencodegoDetail(opencodegoState.usage, null)
            : undefined,
        revalidate: opencodegoState.revalidate,
        lastFetchedAt: opencodegoState.lastFetchedAt,
        heldBack: opencodegoState.heldBack,
      },
      {
        id: "openrouter",
        name: "OpenRouter",
        active: isAgentActive(openrouterState),
        isLoading: openrouterState.isLoading,
        notConfigured: openrouterState.error?.type === "not_configured",
        accessory: getOpenRouterAccessory(openrouterState.usage, openrouterState.error, openrouterState.isLoading),
        detail:
          openrouterState.usage && !openrouterState.error
            ? () => renderOpenRouterDetail(openrouterState.usage, null)
            : undefined,
        revalidate: openrouterState.revalidate,
        lastFetchedAt: openrouterState.lastFetchedAt,
        heldBack: openrouterState.heldBack,
      },
    ],
    [
      ollamaState.isLoading,
      ollamaState.usage,
      ollamaState.error,
      ollamaState.revalidate,
      ollamaState.lastFetchedAt,
      copilotState.isLoading,
      copilotState.usage,
      copilotState.error,
      copilotState.revalidate,
      copilotState.lastFetchedAt,
      museState.isLoading,
      museState.usage,
      museState.error,
      museState.revalidate,
      museState.lastFetchedAt,
      devinState.isLoading,
      devinState.usage,
      devinState.error,
      devinState.revalidate,
      devinState.lastFetchedAt,
      cursorState.isLoading,
      cursorState.usage,
      cursorState.error,
      cursorState.revalidate,
      cursorState.lastFetchedAt,
      antigravityState.isLoading,
      antigravityState.usage,
      antigravityState.error,
      antigravityState.revalidate,
      antigravityState.lastFetchedAt,
      antigravityState.credentialStatus,
      opencodegoState.isLoading,
      opencodegoState.usage,
      opencodegoState.error,
      opencodegoState.revalidate,
      opencodegoState.lastFetchedAt,
      openrouterState.isLoading,
      openrouterState.usage,
      openrouterState.error,
      openrouterState.revalidate,
      openrouterState.lastFetchedAt,
    ],
  );

  // Multi-account agents - memoized to prevent unnecessary re-renders
  const claudeAgents = useMemo<MenuBarAgent[]>(() => {
    if (claudeState.isLoading) {
      return [
        {
          id: "claude",
          name: "Claude Code",
          active: false,
          isLoading: true,
          notConfigured: false,
          accessory: getClaudeAccessory(null, null, true),
          rateLimits: getClaudeMenuBarRateLimits(null),
          revalidate: claudeState.revalidate,
        },
      ];
    }
    // Like the main list, name the account only when there is more than one to tell apart.
    const several = claudeState.accounts.length > 1;
    return claudeState.accounts.map((account) => ({
      id: `claude-${account.accountId}`,
      name: ["Claude Code", several && claudeAccount(account.usage)].filter(Boolean).join(" · "),
      active: isAgentActive(account),
      isLoading: account.isLoading,
      notConfigured: account.error?.type === "not_configured",
      accessory: getClaudeAccessory(account.usage, account.error, account.isLoading),
      rateLimits: getClaudeMenuBarRateLimits(account.usage, claudeAccount(account.usage)),
      rateLimitError: account.error?.message ?? null,
      revalidate: account.revalidate,
      lastFetchedAt: account.lastFetchedAt,
      heldBack: account.heldBack,
    }));
  }, [claudeState]);

  const codexAgents = useMemo<MenuBarAgent[]>(() => {
    if (codexState.isLoading) {
      return [
        {
          id: "codex",
          name: "Codex",
          active: false,
          isLoading: true,
          notConfigured: false,
          accessory: getCodexAccessory(null, null, true),
          rateLimits: getCodexMenuBarRateLimits(null),
          revalidate: codexState.revalidate,
        },
      ];
    }
    const several = codexState.accounts.length > 1;
    return codexState.accounts.map((account) => ({
      id: `codex-${account.accountId}`,
      name: ["Codex", several && codexAccount(account.usage)].filter(Boolean).join(" · "),
      active: isAgentActive(account),
      isLoading: account.isLoading,
      notConfigured: account.error?.type === "not_configured",
      accessory: getCodexAccessory(account.usage, account.error, account.isLoading),
      rateLimits: getCodexMenuBarRateLimits(account.usage, codexAccount(account.usage)),
      rateLimitError: account.error?.message ?? null,
      revalidate: account.revalidate,
      isOpenCodeActive: account.isOpenCodeActive,
      lastFetchedAt: account.lastFetchedAt,
      heldBack: account.heldBack,
    }));
  }, [codexState]);

  const allAgents = useMemo(() => {
    const ordered = sortByAgentOrder([...singleAgents, ...claudeAgents, ...codexAgents], agentOrder);
    return activeFirst(ordered, (agent) => agent.active);
  }, [singleAgents, claudeAgents, codexAgents, agentOrder]);
  const isLoading = allAgents.some((agent) => agent.isLoading);
  // Only agents that are set up; ones still needing credentials are left to the main command.
  const setUpAgents = allAgents.filter((agent) => !agent.notConfigured);

  const handleRateLimitRefresh = async (agent: MenuBarAgent, provider: "claude" | "codex"): Promise<void> => {
    if (refreshLock.current) return;
    refreshLock.current = true;
    setRefreshingTarget(provider);
    try {
      const name = provider === "claude" ? "Claude Code" : "Codex";
      await showHUD(`Refreshing ${name} usage…`);
      const summary = refreshSummary([{ name, outcome: await agent.revalidate() }]);
      await showHUD(summary.message ?? `${name} usage refreshed`);
    } catch (error) {
      console.error("Failed to refresh rate limits", error);
      await showHUD("Usage refresh failed — try again");
    } finally {
      refreshLock.current = false;
      setRefreshingTarget(null);
    }
  };

  // Marks the menu bar busy while one agent refreshes, so Raycast keeps the command alive until it lands.
  const refreshOneAgent = async (agent: MenuBarAgent): Promise<void> => {
    if (refreshLock.current) return;
    refreshLock.current = true;
    setRefreshingTarget("agent");
    setRefreshingAgentId(agent.id);
    try {
      // Quiet when it worked: the submenu's numbers update in place.
      const summary = refreshSummary([{ name: agent.name, outcome: await agent.revalidate() }]);
      if (summary.message) await showHUD(summary.message);
    } finally {
      refreshLock.current = false;
      setRefreshingTarget(null);
      setRefreshingAgentId(null);
    }
  };

  const handleRefresh = async () => {
    if (refreshLock.current) return;
    refreshLock.current = true;
    setRefreshingTarget("all");
    try {
      await loadAgentOrder();
      // Named without the account for the HUD.
      const results = await refreshEach(
        allAgents.map((agent) => ({ refresh: agent.revalidate, name: agent.name.split(" · ")[0] })),
      );
      await showHUD(refreshSummary(results).message ?? "Model Usage Refreshed");
    } catch (error) {
      console.error("Failed to refresh model usage", error);
      await showHUD("Usage refresh failed — try again");
    } finally {
      refreshLock.current = false;
      setRefreshingTarget(null);
    }
  };

  // Show the clock time of the most recent fetch. A clock time is a fact that
  // doesn't need to tick, which suits a menu-bar command (it renders, settles,
  // and idles until the next background refresh). Em-dash until the first fetch
  // lands or while a refresh is mid-flight, when the subtitle is left off.
  const latestFetchedAt = latestTimestamp(allAgents.map((agent) => agent.lastFetchedAt));
  const updatedAt = !isLoading && !refreshingTarget && latestFetchedAt ? formatClock(latestFetchedAt) : undefined;
  // The menu bar item: the Bot, or one agent's plain logo (black or white like the Bot) and its usage.
  // A value no longer offered (the old "First Agent") matches no agent, so it shows the Bot.
  const overview =
    display === "icon"
      ? undefined
      : getMenuBarAgent(
          setUpAgents.flatMap((agent) => {
            const providerId = resolveProviderId(agent.id);
            return providerId
              ? [{ providerId, active: agent.active && !agent.isLoading, text: agent.accessory.text }]
              : [];
          }),
          display as AgentId,
        );
  const menuBarIcon: Image.ImageLike = overview
    ? {
        source: providerIcon(overview.providerId, false, environment.appearance).source,
        tintColor: { light: "#000000", dark: "#FFFFFF", adjustContrast: false },
      }
    : icons.bot;
  const openDetails = (agent: MenuBarAgent) =>
    launchCommand({ name: "model-usage", type: LaunchType.UserInitiated, context: { selectedAgentId: agent.id } });

  return (
    <MenuBarExtra
      icon={menuBarIcon}
      title={overview?.value}
      isLoading={isLoading || refreshingTarget !== null}
      tooltip="Model Usage"
    >
      <MenuBarExtra.Section>
        {setUpAgents.map((agent) => {
          const agentId = resolveProviderId(agent.id);
          const icon = agentId ? getAgentIcon(agentId, agent.active) : icons.bot;
          // Built once: the row title and the submenu both read it.
          const card = agent.rateLimits === undefined && agent.detail ? buildDetailCard(agent.detail()) : undefined;
          const provider = agent.id === "claude" || agent.id.startsWith("claude-") ? "claude" : "codex";
          const refreshing =
            refreshingTarget === "all" ||
            refreshingAgentId === agent.id ||
            (agent.rateLimits !== undefined && refreshingTarget === provider);
          const title = getMenuItemTitle(agent, card, refreshing);

          if (agent.rateLimits !== undefined) {
            const refreshUsage = () => handleRateLimitRefresh(agent, provider);
            const content = getMenuBarRateLimitContent(
              agent.rateLimits,
              percentageDisplayMode,
              agent.isLoading || refreshing,
              agent.rateLimitError ?? null,
              agent.isLoading ? "Loading…" : "Refreshing…",
            );
            return (
              <MenuBarExtra.Submenu key={agent.id} icon={icon} title={title}>
                <MenuBarExtra.Section title={content.title}>
                  {content.rows.map((row) => (
                    <MenuBarExtra.Item
                      key={row.title}
                      title={row.title}
                      subtitle={spaced(row.subtitle)}
                      icon={rowIcon(row)}
                      tooltip={
                        content.status === "ready"
                          ? "Click to refresh usage for all accounts of this provider"
                          : undefined
                      }
                      onAction={content.status === "ready" && !refreshingTarget ? refreshUsage : undefined}
                    />
                  ))}
                </MenuBarExtra.Section>
                <MenuBarExtra.Section>
                  {agent.heldBack && (
                    <MenuBarExtra.Item title={heldBackStatus(agent.heldBack, agent.lastFetchedAt)} icon={icons.clock} />
                  )}
                  {(content.status === "error" || content.status === "empty") && (
                    <MenuBarExtra.Item
                      title="Refresh Usage"
                      icon={icons.refresh}
                      onAction={!refreshingTarget ? refreshUsage : undefined}
                    />
                  )}
                  <MenuBarExtra.Item title="Open Details" icon={icons.details} onAction={() => openDetails(agent)} />
                </MenuBarExtra.Section>
              </MenuBarExtra.Submenu>
            );
          }

          if (card) {
            const content = getCardMenuContent(card);
            const refreshAgent = !refreshingTarget ? () => void refreshOneAgent(agent) : undefined;
            return (
              <MenuBarExtra.Submenu key={agent.id} icon={icon} title={title}>
                <MenuBarExtra.Section title={content.title}>
                  {content.rows.map((row) => (
                    <MenuBarExtra.Item
                      key={row.title}
                      title={row.title}
                      subtitle={spaced(row.subtitle)}
                      icon={rowIcon(row)}
                      tooltip="Refresh this agent"
                      onAction={refreshAgent}
                    />
                  ))}
                </MenuBarExtra.Section>
                <MenuBarExtra.Section>
                  {agent.heldBack && (
                    <MenuBarExtra.Item title={heldBackStatus(agent.heldBack, agent.lastFetchedAt)} icon={icons.clock} />
                  )}
                  <MenuBarExtra.Item title="Open Details" icon={icons.details} onAction={() => openDetails(agent)} />
                </MenuBarExtra.Section>
              </MenuBarExtra.Submenu>
            );
          }

          return (
            <MenuBarExtra.Item
              key={agent.id}
              icon={icon}
              title={title}
              tooltip={getMenuItemTooltip(agent.accessory.tooltip)}
              onAction={() => openDetails(agent)}
            />
          );
        })}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title={refreshingTarget === "all" ? "Refreshing…" : "Refresh"}
          subtitle={spaced(updatedAt)}
          tooltip={updatedAt && `Last updated ${updatedAt}`}
          icon={icons.refresh}
          onAction={!refreshingTarget ? handleRefresh : undefined}
        />
        <MenuBarExtra.Item
          title="Open Model Usage"
          icon={icons.bot}
          onAction={() => launchCommand({ name: "model-usage", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item title="Configure Model Usage" icon={icons.settings} onAction={openCommandPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
