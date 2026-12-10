/**
 * Static catalog of the quota metrics each agent can show in the widget.
 * It drives the widget's "Agent 1/2/3" dropdowns in package.json (kept in
 * sync by `scripts/sync-widget-preferences.ts`, checked by a test) and the
 * keys returned by `widget-windows.ts`. Pure — no @raycast/api.
 */
import type { AgentId } from "./types.ts";

export interface WidgetMetricDefinition {
  /** Stable key stored in preferences as `<agentId>:<key>`. */
  key: string;
  /** Dropdown title, e.g. "5-Hour Window". */
  title: string;
}

/** Every agent also offers its headline ("Tightest Limit"), stored as the bare agent id. */
export const WIDGET_METRICS: Record<AgentId, readonly WidgetMetricDefinition[]> = {
  aihubmix: [],
  amp: [
    { key: "free", title: "Amp Free" },
    { key: "other", title: "Subscription (Other)" },
    { key: "orb", title: "Subscription (Orb)" },
  ],
  antigravity: [],
  claude: [
    { key: "5h", title: "5-Hour Window" },
    { key: "week", title: "Weekly Window" },
  ],
  clinepass: [
    { key: "5h", title: "5-Hour Window" },
    { key: "week", title: "Weekly Window" },
    { key: "month", title: "Monthly Window" },
  ],
  codex: [
    { key: "5h", title: "5-Hour Window" },
    { key: "week", title: "Weekly Window" },
  ],
  copilot: [
    { key: "credits", title: "AI Credits" },
    { key: "chat", title: "Chat" },
  ],
  cursor: [
    { key: "total", title: "Total" },
    { key: "auto", title: "Auto" },
    { key: "api", title: "API" },
  ],
  deepseek: [],
  droid: [
    { key: "standard", title: "Standard" },
    { key: "premium", title: "Premium" },
  ],
  gemini: [
    { key: "pro", title: "Pro" },
    { key: "flash", title: "Flash" },
  ],
  grok: [{ key: "credits", title: "Credit Window" }],
  kimi: [
    { key: "rate", title: "Rate Window" },
    { key: "quota", title: "Quota" },
  ],
  minimax: [
    { key: "5h", title: "5-Hour Window" },
    { key: "week", title: "Weekly Window" },
  ],
  minimaxcn: [
    { key: "5h", title: "5-Hour Window" },
    { key: "week", title: "Weekly Window" },
  ],
  mistral: [
    { key: "api", title: "API" },
    { key: "studio", title: "Vibe & Studio" },
  ],
  "opencode-go": [
    { key: "5h", title: "5-Hour Window" },
    { key: "week", title: "Weekly Window" },
    { key: "month", title: "Monthly Window" },
  ],
  openrouter: [],
  raycast: [],
  synthetic: [
    { key: "subscription", title: "Subscription" },
    { key: "search", title: "Search (Hourly)" },
    { key: "tools", title: "Free Tool Calls" },
  ],
  zai: [
    { key: "5h", title: "5-Hour Window" },
    { key: "week", title: "Weekly Window" },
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
