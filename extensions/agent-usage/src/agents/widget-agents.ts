import { getPreferenceValues } from "@raycast/api";

import { getAihubmixAccessory } from "../aihubmix/renderer.tsx";
import { getAmpAccessory } from "../amp/renderer.tsx";
import { getAntigravityAccessory } from "../antigravity/renderer.tsx";
import { getClaudeAccessory } from "../claude/renderer.tsx";
import { getClinePassAccessory } from "../clinepass/renderer.tsx";
import { getCodexAccessory } from "../codex/renderer.tsx";
import { getCopilotAccessory } from "../copilot/renderer.tsx";
import { getCursorAccessory } from "../cursor/renderer.tsx";
import { getDeepSeekAccessory } from "../deepseek/renderer.tsx";
import { getDroidAccessory } from "../droid/renderer.tsx";
import { getGeminiAccessory } from "../gemini/renderer.tsx";
import { getGrokAccessory } from "../grok/renderer.tsx";
import { getKimiAccessory } from "../kimi/renderer.tsx";
import { getMiniMaxAccessory } from "../minimax/renderer.tsx";
import { getMinimaxCNAccessory } from "../minimaxcn/renderer.tsx";
import { getMistralAccessory } from "../mistral/renderer.tsx";
import { getOpencodegoAccessory } from "../opencode-go/renderer.tsx";
import { getOpenRouterAccessory } from "../openrouter/renderer.tsx";
import { getRaycastAccessory } from "../raycast/renderer.tsx";
import { getSyntheticAccessory } from "../synthetic/renderer.tsx";
import { getVercelTokenPassAccessory } from "../vercel-token-pass/renderer.tsx";
import { getZaiAccessory } from "../zai/renderer.tsx";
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
} from "./provider-hooks.ts";
import type { Accessory, AgentId, AgentVisibilityPreferences } from "./types.ts";
import { WIDGET_AGENT_NAMES } from "./widget-metrics.ts";
import {
  getAmpWindows,
  getClaudeWindows,
  getCopilotWindows,
  getCursorWindows,
  getDroidWindows,
  getGeminiWindows,
  getMistralWindows,
  getSyntheticWindows,
  getClinePassWindows,
  getCodexWindows,
  getGrokWindows,
  getKimiWindows,
  getMiniMaxWindows,
  getMinimaxCNWindows,
  getOpencodegoWindows,
  getVercelTokenPassWindows,
  getZaiWindows,
} from "./widget-windows.ts";
import type { WidgetWindow, WidgetWindowsOf } from "./widget-windows.ts";

export interface WidgetAgentReading {
  accessory: Accessory;
  windows: WidgetWindow[];
  /** Account shown by a multi-account provider; its Agent Usage row id is `${agentId}-${accountId}`. */
  accountId?: string;
  accountKey?: string;
  accountLabel?: string;
  accountDisplayName?: string;
}

type Loader = (force: boolean) => Promise<WidgetAgentReading[]>;

interface WidgetAgentEntry {
  name: string;
  visibilityKey: keyof AgentVisibilityPreferences;
  load: Loader;
}

type SingleRefresh<TUsage, TError> = (
  force?: boolean,
  background?: boolean,
) => Promise<{ usage: TUsage | null; error: TError | null; timestamp: number }>;

type AccountsRefresh<TUsage, TError> = (
  force?: boolean,
  background?: boolean,
) => Promise<{
  usage: { accountId: string; accountKey?: string; label: string; usage: TUsage | null; error: TError | null }[] | null;
  timestamp: number;
}>;

function single<TUsage, TError>(
  refresh: SingleRefresh<TUsage, TError>,
  getAccessory: (usage: TUsage | null, error: TError | null, isLoading: boolean) => Accessory,
  getWindows?: WidgetWindowsOf<TUsage>,
): Loader {
  return async (force) => {
    const payload = await refresh(force, true);
    return [
      {
        accessory: getAccessory(payload.usage, payload.error, false),
        // Anchor relative countdowns to when the (possibly cached) usage was fetched.
        windows: payload.usage && !payload.error && getWindows ? getWindows(payload.usage, payload.timestamp) : [],
      },
    ];
  };
}

function accounts<TUsage, TError>(
  refresh: AccountsRefresh<TUsage, TError>,
  getAccessory: (usage: TUsage | null, error: TError | null, isLoading: boolean) => Accessory,
  getWindows: WidgetWindowsOf<TUsage>,
  getAccountDisplayName?: (usage: TUsage) => string | undefined,
): Loader {
  return async (force) => {
    const payload = await refresh(force, true);
    if (!payload.usage?.length) return [{ accessory: getAccessory(null, null, false), windows: [] }];
    return payload.usage.map((row) => ({
      accessory: getAccessory(row.usage, row.error, false),
      windows: row.usage && !row.error ? getWindows(row.usage, payload.timestamp) : [],
      accountId: row.accountId,
      accountKey: row.accountKey,
      // The hooks supply a placeholder row when no accounts are configured.
      accountLabel: row.accountId === "none" ? undefined : row.label,
      accountDisplayName: row.usage ? getAccountDisplayName?.(row.usage) : undefined,
    }));
  };
}

export const WIDGET_AGENTS: Record<AgentId, WidgetAgentEntry> = {
  aihubmix: {
    name: WIDGET_AGENT_NAMES["aihubmix"],
    visibilityKey: "showAihubmix",
    load: single(useAihubmixUsage.refresh, getAihubmixAccessory),
  },
  amp: {
    name: WIDGET_AGENT_NAMES["amp"],
    visibilityKey: "showAmp",
    load: single(useAmpUsage.refresh, getAmpAccessory, getAmpWindows),
  },
  antigravity: {
    name: WIDGET_AGENT_NAMES["antigravity"],
    visibilityKey: "showAntigravity",
    load: single(useAntigravityUsage.refresh, getAntigravityAccessory),
  },
  claude: {
    name: WIDGET_AGENT_NAMES["claude"],
    visibilityKey: "showClaude",
    load: accounts(useClaudeAccounts.refresh, getClaudeAccessory, getClaudeWindows),
  },
  clinepass: {
    name: WIDGET_AGENT_NAMES["clinepass"],
    visibilityKey: "showClinePass",
    load: accounts(useClinePassAccounts.refresh, getClinePassAccessory, getClinePassWindows, (usage) => usage.account),
  },
  codex: {
    name: WIDGET_AGENT_NAMES["codex"],
    visibilityKey: "showCodex",
    load: accounts(useCodexAccounts.refresh, getCodexAccessory, getCodexWindows, (usage) => usage.displayName),
  },
  copilot: {
    name: WIDGET_AGENT_NAMES["copilot"],
    visibilityKey: "showCopilot",
    load: accounts(useCopilotAccounts.refresh, getCopilotAccessory, getCopilotWindows),
  },
  cursor: {
    name: WIDGET_AGENT_NAMES["cursor"],
    visibilityKey: "showCursor",
    load: single(useCursorUsage.refresh, getCursorAccessory, getCursorWindows),
  },
  deepseek: {
    name: WIDGET_AGENT_NAMES["deepseek"],
    visibilityKey: "showDeepSeek",
    load: single(useDeepSeekUsage.refresh, getDeepSeekAccessory),
  },
  droid: {
    name: WIDGET_AGENT_NAMES["droid"],
    visibilityKey: "showDroid",
    load: single(useDroidUsage.refresh, getDroidAccessory, getDroidWindows),
  },
  gemini: {
    name: WIDGET_AGENT_NAMES["gemini"],
    visibilityKey: "showGemini",
    load: single(useGeminiUsage.refresh, getGeminiAccessory, getGeminiWindows),
  },
  grok: {
    name: WIDGET_AGENT_NAMES["grok"],
    visibilityKey: "showGrok",
    load: single(useGrokUsage.refresh, getGrokAccessory, getGrokWindows),
  },
  kimi: {
    name: WIDGET_AGENT_NAMES["kimi"],
    visibilityKey: "showKimi",
    load: accounts(useKimiAccounts.refresh, getKimiAccessory, getKimiWindows),
  },
  minimax: {
    name: WIDGET_AGENT_NAMES["minimax"],
    visibilityKey: "showMinimax",
    load: single(useMiniMaxUsage.refresh, getMiniMaxAccessory, getMiniMaxWindows),
  },
  minimaxcn: {
    name: WIDGET_AGENT_NAMES["minimaxcn"],
    visibilityKey: "showMinimaxCN",
    load: single(useMinimaxCNUsage.refresh, getMinimaxCNAccessory, getMinimaxCNWindows),
  },
  mistral: {
    name: WIDGET_AGENT_NAMES["mistral"],
    visibilityKey: "showMistral",
    load: single(useMistralUsage.refresh, getMistralAccessory, getMistralWindows),
  },
  "opencode-go": {
    name: WIDGET_AGENT_NAMES["opencode-go"],
    visibilityKey: "showOpencodeGo",
    load: single(useOpencodegoUsage.refresh, getOpencodegoAccessory, getOpencodegoWindows),
  },
  openrouter: {
    name: WIDGET_AGENT_NAMES["openrouter"],
    visibilityKey: "showOpenRouter",
    load: single(useOpenRouterUsage.refresh, getOpenRouterAccessory),
  },
  raycast: {
    name: WIDGET_AGENT_NAMES["raycast"],
    visibilityKey: "showRaycast",
    load: single(useRaycastUsage.refresh, getRaycastAccessory),
  },
  synthetic: {
    name: WIDGET_AGENT_NAMES["synthetic"],
    visibilityKey: "showSynthetic",
    load: accounts(useSyntheticAccounts.refresh, getSyntheticAccessory, getSyntheticWindows),
  },
  "vercel-token-pass": {
    name: WIDGET_AGENT_NAMES["vercel-token-pass"],
    visibilityKey: "showVercelTokenPass",
    load: single(useVercelTokenPassUsage.refresh, getVercelTokenPassAccessory, getVercelTokenPassWindows),
  },
  zai: {
    name: WIDGET_AGENT_NAMES["zai"],
    visibilityKey: "showZai",
    load: accounts(useZaiAccounts.refresh, getZaiAccessory, getZaiWindows),
  },
};

export function isAgentVisible(id: AgentId): boolean {
  const prefs = getPreferenceValues<AgentVisibilityPreferences>();
  return prefs[WIDGET_AGENTS[id].visibilityKey] !== false;
}
