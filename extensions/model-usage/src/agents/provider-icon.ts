import type { AgentId, UsageState } from "./types.ts";

type Appearance = "light" | "dark";
export interface ProviderIcon {
  source: string;
  tintColor?: string;
}

// Active marks use the original artwork. Only use theme variants supplied for that logo.
// Gradient logos ship as 64px PNGs rendered from design/logos: macOS menus can't draw SVG gradients or <use>,
// so in the menu bar those SVGs came out black or blank.
const logos: Record<AgentId, string | Record<Appearance, string>> = {
  claude: "claude-icon.svg",
  codex: "codex-mark.png",
  antigravity: "antigravity-color.png",
  cursor: "cursor-color.svg",
  devin: "devin-color.svg",
  "opencode-go": { light: "opencode-go-color-light.svg", dark: "opencode-go-color-dark.svg" },
  muse: "muse-color.png",
  openrouter: { light: "openrouter-color-light.svg", dark: "openrouter-color-dark.svg" },
  ollama: { light: "ollama-icon.svg", dark: "ollama-icon@dark.svg" },
  copilot: { light: "copilot-mark.svg", dark: "copilot-mark@dark.svg" },
};

type Connection = Pick<UsageState<unknown, unknown>, "usage" | "error" | "credentialStatus">;

export function isAgentActive(state: Connection): boolean {
  return state.usage != null && !state.error && state.credentialStatus !== "unverified";
}

export function providerIcon(id: AgentId, active: boolean, appearance: Appearance): ProviderIcon {
  const logo = logos[id];
  const source = typeof logo === "string" ? logo : logo[appearance];
  if (active) return { source };
  return {
    source: id === "copilot" ? source : `${id}-icon.svg`,
    tintColor: appearance === "dark" ? "#898C99" : "#7C7F8B",
  };
}
