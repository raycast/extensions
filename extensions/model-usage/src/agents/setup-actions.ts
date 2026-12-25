import type { AgentId } from "./types.ts";

export const SIGN_IN_HINT =
  process.platform === "win32"
    ? "After signing in, run Check Again or Refresh."
    : "After signing in, press ⌘R to check again.";

/** How an agent that isn't connected gets connected, for its row's actions. */
export interface AgentSetup {
  /** The sign-in command to run in a terminal. */
  command?: string;
  /** Where to create a key or token. */
  keyUrl?: string;
  /** The preference that takes a key or token instead. */
  keyPreference?: string;
}

export const AGENT_SETUP: Record<AgentId, AgentSetup> = {
  claude: { command: "claude auth login" },
  codex: { command: "codex login" },
  antigravity: { command: "agy login" },
  cursor: { keyPreference: "Cursor Cookie Header" },
  devin: { command: "devin auth login", keyPreference: "Devin Token" },
  "opencode-go": {
    command: "opencode auth login",
    keyUrl: "https://opencode.ai/settings",
    keyPreference: "OpenCode Go API Key",
  },
  muse: {
    command:
      process.platform === "win32"
        ? 'cmd.exe /d /c "set TBH_CREDENTIAL_BACKEND=file&& muse login"'
        : "TBH_CREDENTIAL_BACKEND=file muse login",
    keyPreference: "Muse Code Login Token",
  },
  openrouter: { keyUrl: "https://openrouter.ai/settings/keys", keyPreference: "OpenRouter API Key" },
  ollama: {
    command: "ollama serve",
    keyUrl: "https://ollama.com/settings/keys",
    keyPreference: "Ollama Cloud API Key",
  },
  copilot: { command: "gh auth login", keyPreference: "GitHub Copilot Token" },
};
