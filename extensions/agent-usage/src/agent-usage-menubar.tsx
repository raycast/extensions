import {
  getPreferenceValues,
  Icon,
  LaunchType,
  LocalStorage,
  MenuBarExtra,
  launchCommand,
  openCommandPreferences,
  showHUD,
  Keyboard,
} from "@raycast/api";
import type { Image } from "@raycast/api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { formatClock, latestTimestamp, withCredentialStatus } from "./agents/format.ts";
import {
  getClaudeMenuBarRateLimits,
  getCodexMenuBarRateLimits,
  getMenuBarRateLimitContent,
} from "./agents/menubar-rate-limits.ts";
import type { MenuBarRateLimits } from "./agents/menubar-rate-limits.ts";
import {
  AGENT_ORDER_KEY,
  DEFAULT_AGENT_ORDER,
  isDefaultAgentId,
  parseStoredAgentOrder,
  sortByAgentOrder,
} from "./agents/order.ts";
import {
  useAihubmixUsage,
  useAmpUsage,
  useAntigravityUsage,
  useClaudeAccounts,
  useClinePassAccounts,
  useCodexAccounts,
  useCopilotAccounts,
  useCursorUsage,
  useDeepSeekUsage,
  useDroidUsage,
  useGeminiUsage,
  useGrokUsage,
  useKimiAccounts,
  useMiniMaxUsage,
  useMinimaxCNUsage,
  useMistralUsage,
  useOpencodegoUsage,
  useOpenRouterUsage,
  useRaycastUsage,
  useSyntheticAccounts,
  useVercelTokenPassUsage,
  useZaiAccounts,
} from "./agents/provider-hooks.ts";
import type { AgentId, Accessory, AgentVisibilityPreferences } from "./agents/types.ts";
import { getPercentageDisplayMode, getThemeIcon } from "./agents/ui.tsx";
import { getAihubmixAccessory } from "./aihubmix/renderer.tsx";
import { getAmpAccessory } from "./amp/renderer.tsx";
import { getAntigravityAccessory } from "./antigravity/renderer.tsx";
import { getClaudeAccessory } from "./claude/renderer.tsx";
import { getClinePassAccessory } from "./clinepass/renderer.tsx";
import { getCodexAccessory } from "./codex/renderer.tsx";
import { getCopilotAccessory } from "./copilot/renderer.tsx";
import { getCursorAccessory } from "./cursor/renderer.tsx";
import { getDeepSeekAccessory } from "./deepseek/renderer.tsx";
import { getDroidAccessory } from "./droid/renderer.tsx";
import { getGeminiAccessory } from "./gemini/renderer.tsx";
import { getGrokAccessory } from "./grok/renderer.tsx";
import { getKimiAccessory } from "./kimi/renderer.tsx";
import { getMiniMaxAccessory } from "./minimax/renderer.tsx";
import { getMinimaxCNAccessory } from "./minimaxcn/renderer.tsx";
import { getMistralAccessory } from "./mistral/renderer.tsx";
import { getOpencodegoAccessory } from "./opencode-go/renderer.tsx";
import { getOpenRouterAccessory } from "./openrouter/renderer.tsx";
import { getRaycastAccessory } from "./raycast/renderer.tsx";
import { getSyntheticAccessory } from "./synthetic/renderer.tsx";
import { getVercelTokenPassAccessory } from "./vercel-token-pass/renderer.tsx";
import { getZaiAccessory } from "./zai/renderer.tsx";

interface MenuBarAgent {
  id: AgentId;
  name: string;
  icon: Image.ImageLike;
  visible: boolean;
  isLoading: boolean;
  accessory: Accessory;
  revalidate: () => Promise<void>;
  lastFetchedAt?: number;
  rateLimits?: MenuBarRateLimits;
  rateLimitError?: string | null;
  /** True if this account's token matches the one configured in OpenCode */
  isOpenCodeActive?: boolean;
}

function getMenuItemTitle(name: string, value: string, isLoading: boolean, isOpenCodeActive?: boolean): string {
  const prefix = isOpenCodeActive ? "⚡ " : "";
  if (isLoading || !value) {
    return `${prefix}${name}`;
  }
  return `${prefix}${name}  ${value}`;
}

function getMenuItemTooltip(usageTooltip?: string): string {
  const actionHint = "Click to open details";
  return usageTooltip ? `${usageTooltip}\n${actionHint}` : actionHint;
}

export default function MenuBarCommand() {
  const prefs = getPreferenceValues<AgentVisibilityPreferences>();
  const percentageDisplayMode = getPercentageDisplayMode();
  const [agentOrder, setAgentOrder] = useState<readonly AgentId[]>(DEFAULT_AGENT_ORDER);
  const refreshLock = useRef(false);
  const [refreshingTarget, setRefreshingTarget] = useState<"claude" | "codex" | "all" | null>(null);
  const [completedRefresh, setCompletedRefresh] = useState<"claude" | "codex" | null>(null);

  const loadAgentOrder = useCallback(async () => {
    const stored = await LocalStorage.getItem<string>(AGENT_ORDER_KEY);
    const parsed = parseStoredAgentOrder(stored, isDefaultAgentId, DEFAULT_AGENT_ORDER);
    setAgentOrder(parsed ?? DEFAULT_AGENT_ORDER);
  }, []);

  useEffect(() => {
    void loadAgentOrder();
  }, [loadAgentOrder]);

  const isAihubmixVisible = Boolean(prefs.showAihubmix);
  const isAmpVisible = Boolean(prefs.showAmp);
  const isClaudeVisible = Boolean(prefs.showClaude);
  const isClinePassVisible = Boolean(prefs.showClinePass);
  const isCodexVisible = Boolean(prefs.showCodex);
  const isCopilotVisible = Boolean(prefs.showCopilot);
  const isCursorVisible = Boolean(prefs.showCursor);
  const isDeepSeekVisible = Boolean(prefs.showDeepSeek);
  const isDroidVisible = Boolean(prefs.showDroid);
  const isGeminiVisible = Boolean(prefs.showGemini);
  const isGrokVisible = Boolean(prefs.showGrok);
  const isKimiVisible = Boolean(prefs.showKimi);
  const isSyntheticVisible = Boolean(prefs.showSynthetic);
  const isAntigravityVisible = Boolean(prefs.showAntigravity);
  const isZaiVisible = Boolean(prefs.showZai);
  const isMinimaxVisible = Boolean(prefs.showMinimax);
  const isMinimaxCNVisible = Boolean(prefs.showMinimaxCN);
  const isMistralVisible = Boolean(prefs.showMistral);
  const isOpencodeGoVisible = Boolean(prefs.showOpencodeGo);
  const isOpenRouterVisible = Boolean(prefs.showOpenRouter);
  const isRaycastVisible = Boolean(prefs.showRaycast);
  const isVercelTokenPassVisible = Boolean(prefs.showVercelTokenPass);

  const aihubmixState = useAihubmixUsage(isAihubmixVisible);
  const ampState = useAmpUsage(isAmpVisible);
  const claudeState = useClaudeAccounts(isClaudeVisible);
  const clinePassState = useClinePassAccounts(isClinePassVisible);
  const codexState = useCodexAccounts(isCodexVisible);
  const copilotState = useCopilotAccounts(isCopilotVisible);
  const cursorState = useCursorUsage(isCursorVisible);
  const deepseekState = useDeepSeekUsage(isDeepSeekVisible);
  const droidState = useDroidUsage(isDroidVisible);
  const geminiState = useGeminiUsage(isGeminiVisible);
  const grokState = useGrokUsage(isGrokVisible);
  const kimiState = useKimiAccounts(isKimiVisible);
  const syntheticState = useSyntheticAccounts(isSyntheticVisible);
  const antigravityState = useAntigravityUsage(isAntigravityVisible);
  const zaiState = useZaiAccounts(isZaiVisible);
  const minimaxState = useMiniMaxUsage(isMinimaxVisible);
  const minimaxcnState = useMinimaxCNUsage(isMinimaxCNVisible);
  const mistralState = useMistralUsage(isMistralVisible);
  const opencodegoState = useOpencodegoUsage(isOpencodeGoVisible);
  const openrouterState = useOpenRouterUsage(isOpenRouterVisible);
  const raycastState = useRaycastUsage(isRaycastVisible);
  const vercelTokenPassState = useVercelTokenPassUsage(isVercelTokenPassVisible);

  // Single-account agents - memoized to prevent unnecessary re-renders
  const singleAgents = useMemo<MenuBarAgent[]>(
    () => [
      {
        id: "aihubmix",
        name: "AIHubMix",
        icon: "aihubmix.svg",
        visible: isAihubmixVisible,
        isLoading: aihubmixState.isLoading,
        accessory: getAihubmixAccessory(aihubmixState.usage, aihubmixState.error, aihubmixState.isLoading),
        revalidate: aihubmixState.revalidate,
        lastFetchedAt: aihubmixState.lastFetchedAt,
      },
      {
        id: "amp",
        name: "Amp",
        icon: getThemeIcon("amp-icon.svg"),
        visible: isAmpVisible,
        isLoading: ampState.isLoading,
        accessory: withCredentialStatus(
          getAmpAccessory(ampState.usage, ampState.error, ampState.isLoading),
          ampState.credentialStatus,
        ),
        revalidate: ampState.revalidate,
        lastFetchedAt: ampState.lastFetchedAt,
      },
      {
        id: "cursor",
        name: "Cursor",
        icon: getThemeIcon("cursor-icon.svg"),
        visible: isCursorVisible,
        isLoading: cursorState.isLoading,
        accessory: getCursorAccessory(cursorState.usage, cursorState.error, cursorState.isLoading),
        revalidate: cursorState.revalidate,
        lastFetchedAt: cursorState.lastFetchedAt,
      },
      {
        id: "deepseek",
        name: "DeepSeek",
        icon: getThemeIcon("deepseek.svg"),
        visible: isDeepSeekVisible,
        isLoading: deepseekState.isLoading,
        accessory: getDeepSeekAccessory(deepseekState.usage, deepseekState.error, deepseekState.isLoading),
        revalidate: deepseekState.revalidate,
        lastFetchedAt: deepseekState.lastFetchedAt,
      },
      {
        id: "droid",
        name: "Droid",
        icon: getThemeIcon("droid-icon.svg"),
        visible: isDroidVisible,
        isLoading: droidState.isLoading,
        accessory: getDroidAccessory(droidState.usage, droidState.error, droidState.isLoading),
        revalidate: droidState.revalidate,
        lastFetchedAt: droidState.lastFetchedAt,
      },
      {
        id: "gemini",
        name: "Gemini",
        icon: getThemeIcon("gemini-icon.png"),
        visible: isGeminiVisible,
        isLoading: geminiState.isLoading,
        accessory: getGeminiAccessory(geminiState.usage, geminiState.error, geminiState.isLoading),
        revalidate: geminiState.revalidate,
        lastFetchedAt: geminiState.lastFetchedAt,
      },
      {
        id: "grok",
        name: "Grok",
        icon: getThemeIcon("grok-icon.svg"),
        visible: isGrokVisible,
        isLoading: grokState.isLoading,
        accessory: withCredentialStatus(
          getGrokAccessory(grokState.usage, grokState.error, grokState.isLoading),
          grokState.credentialStatus,
        ),
        revalidate: grokState.revalidate,
        lastFetchedAt: grokState.lastFetchedAt,
      },
      {
        id: "antigravity",
        name: "Antigravity",
        icon: getThemeIcon("antigravity-icon.svg"),
        visible: isAntigravityVisible,
        isLoading: antigravityState.isLoading,
        accessory: withCredentialStatus(
          getAntigravityAccessory(antigravityState.usage, antigravityState.error, antigravityState.isLoading),
          antigravityState.credentialStatus,
        ),
        revalidate: antigravityState.revalidate,
        lastFetchedAt: antigravityState.lastFetchedAt,
      },
      {
        id: "minimax",
        name: "MiniMax",
        icon: getThemeIcon("minimax-icon.svg"),
        visible: isMinimaxVisible,
        isLoading: minimaxState.isLoading,
        accessory: getMiniMaxAccessory(minimaxState.usage, minimaxState.error, minimaxState.isLoading),
        revalidate: minimaxState.revalidate,
        lastFetchedAt: minimaxState.lastFetchedAt,
      },
      {
        id: "minimaxcn",
        name: "MinimaxCN",
        icon: getThemeIcon("minimaxcn-icon.svg"),
        visible: isMinimaxCNVisible,
        isLoading: minimaxcnState.isLoading,
        accessory: getMinimaxCNAccessory(minimaxcnState.usage, minimaxcnState.error, minimaxcnState.isLoading),
        revalidate: minimaxcnState.revalidate,
        lastFetchedAt: minimaxcnState.lastFetchedAt,
      },
      {
        id: "mistral",
        name: "Mistral",
        icon: getThemeIcon("mistral-icon.png"),
        visible: isMistralVisible,
        isLoading: mistralState.isLoading,
        accessory: getMistralAccessory(mistralState.usage, mistralState.error, mistralState.isLoading),
        revalidate: mistralState.revalidate,
        lastFetchedAt: mistralState.lastFetchedAt,
      },
      {
        id: "opencode-go",
        name: "OpenCode Go",
        icon: getThemeIcon("opencode-go-icon.svg"),
        visible: isOpencodeGoVisible,
        isLoading: opencodegoState.isLoading,
        accessory: getOpencodegoAccessory(opencodegoState.usage, opencodegoState.error, opencodegoState.isLoading),
        revalidate: opencodegoState.revalidate,
        lastFetchedAt: opencodegoState.lastFetchedAt,
      },
      {
        id: "openrouter",
        name: "OpenRouter",
        icon: getThemeIcon("openrouter-icon.svg"),
        visible: isOpenRouterVisible,
        isLoading: openrouterState.isLoading,
        accessory: getOpenRouterAccessory(openrouterState.usage, openrouterState.error, openrouterState.isLoading),
        revalidate: openrouterState.revalidate,
        lastFetchedAt: openrouterState.lastFetchedAt,
      },
      {
        id: "raycast",
        name: "Raycast",
        icon: getThemeIcon("raycast-icon.svg"),
        visible: isRaycastVisible,
        isLoading: raycastState.isLoading,
        accessory: getRaycastAccessory(raycastState.usage, raycastState.error, raycastState.isLoading),
        revalidate: raycastState.revalidate,
        lastFetchedAt: raycastState.lastFetchedAt,
      },
      {
        id: "vercel-token-pass",
        name: "Vercel Token Pass",
        icon: getThemeIcon("vercel-token-pass-icon.svg"),
        visible: isVercelTokenPassVisible,
        isLoading: vercelTokenPassState.isLoading,
        accessory: getVercelTokenPassAccessory(
          vercelTokenPassState.usage,
          vercelTokenPassState.error,
          vercelTokenPassState.isLoading,
        ),
        revalidate: vercelTokenPassState.revalidate,
        lastFetchedAt: vercelTokenPassState.lastFetchedAt,
      },
    ],
    [
      isAihubmixVisible,
      isAmpVisible,
      isCursorVisible,
      isDeepSeekVisible,
      isDroidVisible,
      isGeminiVisible,
      isGrokVisible,
      isAntigravityVisible,
      aihubmixState.isLoading,
      aihubmixState.usage,
      aihubmixState.error,
      aihubmixState.revalidate,
      aihubmixState.lastFetchedAt,
      ampState.isLoading,
      ampState.usage,
      ampState.error,
      ampState.revalidate,
      ampState.lastFetchedAt,
      ampState.credentialStatus,
      cursorState.isLoading,
      cursorState.usage,
      cursorState.error,
      cursorState.revalidate,
      cursorState.lastFetchedAt,
      deepseekState.isLoading,
      deepseekState.usage,
      deepseekState.error,
      deepseekState.revalidate,
      deepseekState.lastFetchedAt,
      droidState.isLoading,
      droidState.usage,
      droidState.error,
      droidState.revalidate,
      droidState.lastFetchedAt,
      geminiState.isLoading,
      geminiState.usage,
      geminiState.error,
      geminiState.revalidate,
      geminiState.lastFetchedAt,
      grokState.isLoading,
      grokState.usage,
      grokState.error,
      grokState.revalidate,
      grokState.lastFetchedAt,
      grokState.credentialStatus,
      antigravityState.isLoading,
      antigravityState.usage,
      antigravityState.error,
      antigravityState.revalidate,
      antigravityState.lastFetchedAt,
      antigravityState.credentialStatus,
      minimaxState.isLoading,
      minimaxState.usage,
      minimaxState.error,
      minimaxState.revalidate,
      minimaxState.lastFetchedAt,
      isMistralVisible,
      mistralState.isLoading,
      mistralState.usage,
      mistralState.error,
      mistralState.revalidate,
      mistralState.lastFetchedAt,
      isOpencodeGoVisible,
      opencodegoState.isLoading,
      opencodegoState.usage,
      opencodegoState.error,
      opencodegoState.revalidate,
      opencodegoState.lastFetchedAt,
      isOpenRouterVisible,
      openrouterState.isLoading,
      openrouterState.usage,
      openrouterState.error,
      openrouterState.revalidate,
      openrouterState.lastFetchedAt,
      isRaycastVisible,
      raycastState.isLoading,
      raycastState.usage,
      raycastState.error,
      raycastState.revalidate,
      raycastState.lastFetchedAt,
      isVercelTokenPassVisible,
      vercelTokenPassState.isLoading,
      vercelTokenPassState.usage,
      vercelTokenPassState.error,
      vercelTokenPassState.revalidate,
      vercelTokenPassState.lastFetchedAt,
    ],
  );

  // Multi-account agents - memoized to prevent unnecessary re-renders
  const clinePassAgents = useMemo<MenuBarAgent[]>(() => {
    if (!isClinePassVisible) return [];
    if (clinePassState.isLoading) {
      return [
        {
          id: "clinepass" as AgentId,
          name: "ClinePass",
          icon: getThemeIcon("clinepass-icon.svg"),
          visible: true,
          isLoading: true,
          accessory: getClinePassAccessory(null, null, true),
          revalidate: clinePassState.revalidate,
        },
      ];
    }
    return clinePassState.accounts.map((account) => ({
      id: `clinepass-${account.accountId}` as AgentId,
      name: account.label === "Default" ? "ClinePass" : `ClinePass • ${account.label}`,
      icon: getThemeIcon("clinepass-icon.svg"),
      visible: true,
      isLoading: account.isLoading,
      accessory: getClinePassAccessory(account.usage, account.error, account.isLoading),
      revalidate: account.revalidate,
      lastFetchedAt: account.lastFetchedAt,
    }));
  }, [isClinePassVisible, clinePassState]);

  const claudeAgents = useMemo<MenuBarAgent[]>(() => {
    if (!isClaudeVisible) return [];
    if (claudeState.isLoading) {
      return [
        {
          id: "claude" as AgentId,
          name: "Claude",
          icon: getThemeIcon("claude-icon.svg"),
          visible: true,
          isLoading: true,
          accessory: getClaudeAccessory(null, null, true),
          rateLimits: getClaudeMenuBarRateLimits(null),
          revalidate: claudeState.revalidate,
        },
      ];
    }
    return claudeState.accounts.map((account) => ({
      id: `claude-${account.accountId}` as AgentId,
      name: account.label !== "Default" ? `Claude • ${account.label}` : "Claude",
      icon: getThemeIcon("claude-icon.svg"),
      visible: true,
      isLoading: account.isLoading,
      accessory: getClaudeAccessory(account.usage, account.error, account.isLoading),
      rateLimits: getClaudeMenuBarRateLimits(account.usage),
      rateLimitError: account.error?.message ?? null,
      revalidate: account.revalidate,
      lastFetchedAt: account.lastFetchedAt,
    }));
  }, [isClaudeVisible, claudeState]);

  const codexAgents = useMemo<MenuBarAgent[]>(() => {
    if (!isCodexVisible) return [];
    if (codexState.isLoading) {
      return [
        {
          id: "codex" as AgentId,
          name: "Codex",
          icon: getThemeIcon("codex-icon.svg"),
          visible: true,
          isLoading: true,
          accessory: getCodexAccessory(null, null, true),
          rateLimits: getCodexMenuBarRateLimits(null),
          revalidate: codexState.revalidate,
        },
      ];
    }
    return codexState.accounts.map((account) => ({
      id: `codex-${account.accountId}` as AgentId,
      name:
        account.usage?.displayName || account.label !== "Default"
          ? `Codex • ${account.usage?.displayName || account.label}`
          : "Codex",
      icon: getThemeIcon("codex-icon.svg"),
      visible: true,
      isLoading: account.isLoading,
      accessory: getCodexAccessory(account.usage, account.error, account.isLoading),
      rateLimits: getCodexMenuBarRateLimits(account.usage),
      rateLimitError: account.error?.message ?? null,
      revalidate: account.revalidate,
      isOpenCodeActive: account.isOpenCodeActive,
      lastFetchedAt: account.lastFetchedAt,
    }));
  }, [isCodexVisible, codexState]);

  const copilotAgents = useMemo<MenuBarAgent[]>(() => {
    if (!isCopilotVisible) return [];
    if (copilotState.isLoading) {
      return [
        {
          id: "copilot" as AgentId,
          name: "Copilot",
          icon: getThemeIcon("copilot-icon.svg"),
          visible: true,
          isLoading: true,
          accessory: getCopilotAccessory(null, null, true),
          revalidate: copilotState.revalidate,
        },
      ];
    }
    return copilotState.accounts.map((account) => ({
      id: `copilot-${account.accountId}` as AgentId,
      name: account.label === "Default" ? "Copilot" : `Copilot • ${account.label}`,
      icon: getThemeIcon("copilot-icon.svg"),
      visible: true,
      isLoading: account.isLoading,
      accessory: getCopilotAccessory(account.usage, account.error, account.isLoading),
      revalidate: account.revalidate,
      lastFetchedAt: account.lastFetchedAt,
    }));
  }, [isCopilotVisible, copilotState]);

  const kimiAgents = useMemo<MenuBarAgent[]>(() => {
    if (!isKimiVisible) return [];
    if (kimiState.isLoading) {
      return [
        {
          id: "kimi" as AgentId,
          name: "Kimi",
          icon: getThemeIcon("kimi-icon.ico"),
          visible: true,
          isLoading: true,
          accessory: getKimiAccessory(null, null, true),
          revalidate: kimiState.revalidate,
        },
      ];
    }
    return kimiState.accounts.map((account) => ({
      id: `kimi-${account.accountId}` as AgentId,
      name: account.label === "Default" ? "Kimi" : `Kimi • ${account.label}`,
      icon: getThemeIcon("kimi-icon.ico"),
      visible: true,
      isLoading: account.isLoading,
      accessory: getKimiAccessory(account.usage, account.error, account.isLoading),
      revalidate: account.revalidate,
      isOpenCodeActive: account.isOpenCodeActive,
      lastFetchedAt: account.lastFetchedAt,
    }));
  }, [isKimiVisible, kimiState]);

  const syntheticAgents = useMemo<MenuBarAgent[]>(() => {
    if (!isSyntheticVisible) return [];
    if (syntheticState.isLoading) {
      return [
        {
          id: "synthetic" as AgentId,
          name: "Synthetic",
          icon: getThemeIcon("synthetic-icon.svg"),
          visible: true,
          isLoading: true,
          accessory: getSyntheticAccessory(null, null, true),
          revalidate: syntheticState.revalidate,
        },
      ];
    }
    return syntheticState.accounts.map((account) => ({
      id: `synthetic-${account.accountId}` as AgentId,
      name: account.label === "Default" ? "Synthetic" : `Synthetic • ${account.label}`,
      icon: getThemeIcon("synthetic-icon.svg"),
      visible: true,
      isLoading: account.isLoading,
      accessory: getSyntheticAccessory(account.usage, account.error, account.isLoading),
      revalidate: account.revalidate,
      isOpenCodeActive: account.isOpenCodeActive,
      lastFetchedAt: account.lastFetchedAt,
    }));
  }, [isSyntheticVisible, syntheticState]);

  const zaiAgents = useMemo<MenuBarAgent[]>(() => {
    if (!isZaiVisible) return [];
    if (zaiState.isLoading) {
      return [
        {
          id: "zai" as AgentId,
          name: "z.ai",
          icon: getThemeIcon("zai-icon.svg"),
          visible: true,
          isLoading: true,
          accessory: getZaiAccessory(null, null, true),
          revalidate: zaiState.revalidate,
        },
      ];
    }
    return zaiState.accounts.map((account) => ({
      id: `zai-${account.accountId}` as AgentId,
      name: account.label === "Default" ? "z.ai" : `z.ai • ${account.label}`,
      icon: getThemeIcon("zai-icon.svg"),
      visible: true,
      isLoading: account.isLoading,
      accessory: getZaiAccessory(account.usage, account.error, account.isLoading),
      revalidate: account.revalidate,
      isOpenCodeActive: account.isOpenCodeActive,
      lastFetchedAt: account.lastFetchedAt,
    }));
  }, [isZaiVisible, zaiState]);

  const visibleAgents = useMemo(
    () =>
      sortByAgentOrder(
        [
          ...singleAgents,
          ...claudeAgents,
          ...clinePassAgents,
          ...codexAgents,
          ...copilotAgents,
          ...kimiAgents,
          ...syntheticAgents,
          ...zaiAgents,
        ].filter((a) => a.visible),
        agentOrder,
      ),
    [
      singleAgents,
      claudeAgents,
      clinePassAgents,
      codexAgents,
      copilotAgents,
      kimiAgents,
      syntheticAgents,
      zaiAgents,
      agentOrder,
    ],
  );
  const isLoading = visibleAgents.some((agent) => agent.isLoading);

  // Provider hooks resolve API failures as account errors. Inspect the updated
  // rows after React commits the refresh instead of treating resolution as success.
  useEffect(() => {
    if (!completedRefresh) return;
    const agents = completedRefresh === "claude" ? claudeAgents : codexAgents;
    const name = completedRefresh === "claude" ? "Claude" : "Codex";
    const failed = agents.length === 0 || agents.some((agent) => agent.rateLimitError);
    void showHUD(failed ? `${name} refresh failed — Open Details` : `${name} usage refreshed`);
    setCompletedRefresh(null);
  }, [completedRefresh, claudeAgents, codexAgents]);

  const handleRateLimitRefresh = async (agent: MenuBarAgent, provider: "claude" | "codex"): Promise<void> => {
    if (refreshLock.current) return;
    refreshLock.current = true;
    setRefreshingTarget(provider);
    try {
      await showHUD(`Refreshing ${provider === "claude" ? "Claude" : "Codex"} usage…`);
      await agent.revalidate();
      setCompletedRefresh(provider);
    } catch (error) {
      console.error("Failed to refresh rate limits", error);
      await showHUD("Usage refresh failed — try again");
    } finally {
      refreshLock.current = false;
      setRefreshingTarget(null);
    }
  };

  const handleRefresh = async () => {
    if (refreshLock.current) return;
    refreshLock.current = true;
    setRefreshingTarget("all");
    try {
      await loadAgentOrder();
      await Promise.all([...new Set(visibleAgents.map((agent) => agent.revalidate))].map((refresh) => refresh()));
      await showHUD("Agent Usage Refreshed");
    } catch (error) {
      console.error("Failed to refresh agent usage", error);
      await showHUD("Usage refresh failed — try again");
    } finally {
      refreshLock.current = false;
      setRefreshingTarget(null);
    }
  };

  // Show the clock time of the most recent fetch. A clock time is a fact that
  // doesn't need to tick, which suits a menu-bar command (it renders, settles,
  // and idles until the next background refresh). Em-dash until the first fetch
  // lands or while a refresh is mid-flight.
  const latestFetchedAt = latestTimestamp(visibleAgents.map((agent) => agent.lastFetchedAt));
  const updatedAt = !isLoading && !refreshingTarget && latestFetchedAt ? formatClock(latestFetchedAt) : "—";
  const refreshTitle = `Refresh All (Updated ${updatedAt})`;

  return (
    <MenuBarExtra icon="extension-icon.png" isLoading={isLoading || refreshingTarget !== null} tooltip="Agent Usage">
      <MenuBarExtra.Section>
        {visibleAgents.map((agent) => {
          const title = getMenuItemTitle(agent.name, agent.accessory.text, agent.isLoading, agent.isOpenCodeActive);
          const openDetails = () =>
            launchCommand({
              name: "agent-usage",
              type: LaunchType.UserInitiated,
              context: { selectedAgentId: agent.id },
            });

          if (agent.rateLimits !== undefined) {
            const provider = agent.id === "claude" || agent.id.startsWith("claude-") ? "claude" : "codex";
            const refreshUsage = () => handleRateLimitRefresh(agent, provider);
            const content = getMenuBarRateLimitContent(
              agent.rateLimits,
              percentageDisplayMode,
              agent.isLoading || refreshingTarget === provider || refreshingTarget === "all",
              agent.rateLimitError ?? null,
            );
            return (
              <MenuBarExtra.Submenu key={agent.id} icon={agent.icon} title={title}>
                <MenuBarExtra.Section title={content.title}>
                  {content.rows.map((row) => (
                    <MenuBarExtra.Item
                      key={row}
                      title={row}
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
                  {(content.status === "error" || content.status === "empty") && (
                    <MenuBarExtra.Item
                      title="Refresh Usage"
                      icon={Icon.ArrowClockwise}
                      onAction={!refreshingTarget ? refreshUsage : undefined}
                    />
                  )}
                  <MenuBarExtra.Item title="Open Details" icon={Icon.List} onAction={openDetails} />
                </MenuBarExtra.Section>
              </MenuBarExtra.Submenu>
            );
          }

          return (
            <MenuBarExtra.Item
              key={agent.id}
              icon={agent.icon}
              title={title}
              tooltip={getMenuItemTooltip(agent.accessory.tooltip)}
              onAction={openDetails}
            />
          );
        })}
      </MenuBarExtra.Section>
      <MenuBarExtra.Section>
        <MenuBarExtra.Item
          title={refreshTitle}
          icon={Icon.ArrowClockwise}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          onAction={!refreshingTarget ? handleRefresh : undefined}
        />
        <MenuBarExtra.Item
          title="Open Agent Usage"
          icon={Icon.List}
          shortcut={Keyboard.Shortcut.Common.Open}
          onAction={() => launchCommand({ name: "agent-usage", type: LaunchType.UserInitiated })}
        />
        <MenuBarExtra.Item title="Configure Command" icon={Icon.Gear} onAction={openCommandPreferences} />
      </MenuBarExtra.Section>
    </MenuBarExtra>
  );
}
