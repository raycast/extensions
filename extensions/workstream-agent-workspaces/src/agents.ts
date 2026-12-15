import { homedir } from "node:os";
import { join } from "node:path";
import type { Application } from "@raycast/api";
import { execute, findExecutable } from "./workstream.ts";

export type AgentHarness =
  | "codex-app"
  | "codex-cli"
  | "claude-app"
  | "claude-cli"
  | "antigravity-app"
  | "antigravity-cli";

export const agentHarnesses: { id: AgentHarness; title: string }[] = [
  { id: "codex-app", title: "Codex (App)" },
  { id: "codex-cli", title: "Codex (CLI)" },
  { id: "claude-app", title: "Claude (App)" },
  { id: "claude-cli", title: "Claude (CLI)" },
  { id: "antigravity-app", title: "Antigravity (App)" },
  { id: "antigravity-cli", title: "Antigravity (CLI)" },
];

const cliBinaries: Partial<Record<AgentHarness, string>> = {
  "codex-cli": "codex",
  "claude-cli": "claude",
  "antigravity-cli": "agy",
};

export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

export function agentCliCommand(
  harness: AgentHarness,
  path: string,
): string | null {
  const bin = cliBinaries[harness];
  return bin ? `cd ${shellQuote(path)} && ${bin}` : null;
}

export function agentDeeplink(
  agent: "codex-app" | "claude-app" | "antigravity-app",
  path: string,
): string {
  switch (agent) {
    case "codex-app":
      return `codex://new?path=${encodeURIComponent(path)}`;
    case "claude-app":
      return `claude-cli://open?cwd=${encodeURIComponent(path)}`;
    case "antigravity-app":
      return `antigravity://file${encodeURI(path)}`;
  }
}

const terminalAgent = `
on run argv
  set directory to quoted form of item 1 of argv
  set cliBin to quoted form of item 2 of argv
  tell application id "com.apple.Terminal"
    do script "cd " & directory & " && exec " & cliBin
    activate
  end tell
end run
`;

async function launchCliInTerminal(
  cliName: string,
  path: string,
  applications: Application[],
): Promise<void> {
  const bin = await findExecutable(cliName, [
    join(homedir(), ".local", "bin", cliName),
    join(homedir(), ".npm-global", "bin", cliName),
  ]);
  if (!bin) {
    throw new Error(`Install the '${cliName}' CLI to work in ${cliName}.`);
  }
  const ghostty = applications.find(
    (app) => app.bundleId === "com.mitchellh.ghostty",
  );
  if (ghostty) {
    await execute("/usr/bin/open", [
      "-n",
      "-a",
      ghostty.path,
      "--args",
      `--working-directory=${path}`,
      "-e",
      bin,
    ]);
    return;
  }
  const { runAppleScript } = await import("@raycast/utils");
  await runAppleScript(terminalAgent, [path, bin]);
}

export async function workInAgent(
  harness: AgentHarness,
  path: string,
  applications: Application[],
): Promise<void> {
  switch (harness) {
    case "codex-cli":
      return launchCliInTerminal("codex", path, applications);
    case "claude-cli":
      return launchCliInTerminal("claude", path, applications);
    case "antigravity-cli":
      return launchCliInTerminal("agy", path, applications);
    case "codex-app": {
      const hasCodexApp = applications.some(
        (app) =>
          app.bundleId === "com.openai.codex" ||
          app.path.endsWith("/Codex.app"),
      );
      if (hasCodexApp) {
        await execute("/usr/bin/open", [agentDeeplink("codex-app", path)]);
        return;
      }
      const codexBin = await findExecutable("codex");
      if (!codexBin) {
        throw new Error(
          "Install the Codex desktop app or CLI to open in Codex App.",
        );
      }
      await execute(codexBin, ["app", path]);
      return;
    }
    case "claude-app":
      await execute("/usr/bin/open", [agentDeeplink("claude-app", path)]);
      return;
    case "antigravity-app": {
      const hasAntigravity = applications.some(
        (app) => app.bundleId === "com.google.antigravity",
      );
      if (!hasAntigravity) {
        throw new Error("Install Antigravity to open in Antigravity App.");
      }
      await execute("/usr/bin/open", [agentDeeplink("antigravity-app", path)]);
      return;
    }
  }
}
