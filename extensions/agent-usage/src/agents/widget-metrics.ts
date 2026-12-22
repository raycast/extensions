/**
 * Static catalog of the quota metrics each agent can show in the widget.
 * It drives the widget's "Agent 1/2/3" dropdowns in package.json (kept
 * in sync with `buildWidgetAgentDropdownData()`, enforced by a test) and the
 * keys returned by `widget-windows.ts`. Pure — no @raycast/api.
 */
import type { AgentId } from "./types.ts";

export interface WidgetMetricDefinition {
  /** Stable key stored in preferences as `<agentId>:<key>`. */
  key: string;
  /** Dropdown title, e.g. "5-Hour Window". */
  title: string;
  /** Short gauge label, matching the label `widget-windows.ts` returns, e.g. "5h". */
  label: string;
}

/** Every agent also offers its headline ("Tightest Limit"), stored as the bare agent id. */
export const WIDGET_METRICS: Record<AgentId, readonly WidgetMetricDefinition[]> = {
  aihubmix: [],
  amp: [
    { key: "free", title: "Amp Free", label: "Free" },
    { key: "other", title: "Subscription (Other)", label: "Other" },
    { key: "orb", title: "Subscription (Orb)", label: "Orb" },
  ],
  antigravity: [],
  claude: [
    { key: "5h", title: "5-Hour Window", label: "5h" },
    { key: "week", title: "Weekly Window", label: "Week" },
  ],
  clinepass: [
    { key: "5h", title: "5-Hour Window", label: "5h" },
    { key: "week", title: "Weekly Window", label: "Week" },
    { key: "month", title: "Monthly Window", label: "Month" },
  ],
  codex: [
    { key: "5h", title: "5-Hour Window", label: "5h" },
    { key: "week", title: "Weekly Window", label: "Week" },
    { key: "review", title: "Code Review", label: "Review" },
  ],
  copilot: [
    { key: "credits", title: "AI Credits", label: "Credits" },
    { key: "chat", title: "Chat", label: "Chat" },
  ],
  cursor: [
    { key: "total", title: "Total", label: "Total" },
    { key: "auto", title: "Auto", label: "Auto" },
    { key: "api", title: "API", label: "API" },
  ],
  deepseek: [],
  droid: [
    { key: "standard", title: "Standard", label: "Standard" },
    { key: "premium", title: "Premium", label: "Premium" },
  ],
  gemini: [
    { key: "pro", title: "Pro", label: "Pro" },
    { key: "flash", title: "Flash", label: "Flash" },
  ],
  grok: [{ key: "credits", title: "Credit Window", label: "Credits" }],
  kimi: [
    { key: "rate", title: "Rate Window", label: "Rate" },
    { key: "quota", title: "Quota", label: "Quota" },
  ],
  minimax: [
    { key: "5h", title: "5-Hour Window", label: "5h" },
    { key: "week", title: "Weekly Window", label: "Week" },
  ],
  minimaxcn: [
    { key: "5h", title: "5-Hour Window", label: "5h" },
    { key: "week", title: "Weekly Window", label: "Week" },
  ],
  mistral: [
    { key: "api", title: "API", label: "API" },
    { key: "studio", title: "Vibe & Studio", label: "Studio" },
  ],
  "opencode-go": [
    { key: "5h", title: "5-Hour Window", label: "5h" },
    { key: "week", title: "Weekly Window", label: "Week" },
    { key: "month", title: "Monthly Window", label: "Month" },
  ],
  openrouter: [],
  raycast: [],
  synthetic: [
    { key: "subscription", title: "Subscription", label: "Sub" },
    { key: "search", title: "Search (Hourly)", label: "Search" },
    { key: "tools", title: "Free Tool Calls", label: "Tools" },
  ],
  "vercel-token-pass": [
    { key: "5h", title: "5-Hour Window", label: "5h" },
    { key: "month", title: "Monthly Allowance", label: "Month" },
  ],
  zai: [
    { key: "short", title: "Short Window (5-Hour/Daily)", label: "Short" },
    { key: "week", title: "Weekly Window", label: "Week" },
    { key: "month", title: "Monthly Window", label: "Month" },
  ],
};

export const HEADLINE_METRIC = "headline";
export const HEADLINE_TITLE = "Tightest Limit";

export const WIDGET_AGENT_NAMES: Record<AgentId, string> = {
  aihubmix: "AIHubMix",
  amp: "Amp",
  antigravity: "Antigravity",
  claude: "Claude",
  clinepass: "ClinePass",
  codex: "Codex",
  copilot: "Copilot",
  cursor: "Cursor",
  deepseek: "DeepSeek",
  droid: "Droid",
  gemini: "Gemini",
  grok: "Grok",
  kimi: "Kimi",
  minimax: "MiniMax",
  minimaxcn: "MinimaxCN",
  mistral: "Mistral",
  "opencode-go": "OpenCode Go",
  openrouter: "OpenRouter",
  raycast: "Raycast",
  synthetic: "Synthetic",
  "vercel-token-pass": "Vercel Token Pass",
  zai: "z.ai",
};

/**
 * The options of each "Agent N" widget preference: Auto, None, then every
 * agent (alphabetically) followed by its metrics. Preference dropdowns are
 * static, so agent and metric are combined into one choice.
 */
export function buildWidgetAgentDropdownData(): { title: string; value: string }[] {
  const ids = (Object.keys(WIDGET_METRICS) as AgentId[]).sort((a, b) =>
    WIDGET_AGENT_NAMES[a].localeCompare(WIDGET_AGENT_NAMES[b]),
  );
  return [
    { title: "Auto (Next Visible Agent)", value: "auto" },
    { title: "None", value: "none" },
    ...ids.flatMap((id) => {
      const name = WIDGET_AGENT_NAMES[id];
      const metrics = WIDGET_METRICS[id];
      return [
        { title: metrics.length ? `${name} · ${HEADLINE_TITLE}` : name, value: id },
        ...metrics.map((metric) => ({ title: `${name} · ${metric.title}`, value: `${id}:${metric.key}` })),
      ];
    }),
  ];
}
