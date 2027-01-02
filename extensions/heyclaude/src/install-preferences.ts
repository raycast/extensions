import os from "node:os";
import path from "node:path";
import {
  resolveMcpJsonConfigPath,
  type McpInstallTargetId,
} from "./mcp-installer";

export type InstallPreferences = {
  claudeProject?: string;
  libraryPath?: string;
  preferredApp?: string;
  claudeCli?: string;
  codexCli?: string;
  cursorConfig?: string;
  antigravityConfig?: string;
  claudeSkills?: string;
  codexSkills?: string;
};

export function configuredPath(value?: string) {
  const raw = value?.trim();
  if (!raw) return;
  const full = raw.startsWith("~/")
    ? path.join(os.homedir(), raw.slice(2))
    : raw;
  if (
    !path.isAbsolute(full) ||
    Array.from(full).some((c) => c.charCodeAt(0) < 32)
  )
    throw new Error("Use an absolute path or ~/ in HeyClaude preferences.");
  return path.normalize(full);
}

export async function mcpDestination(
  id: McpInstallTargetId,
  prefs: InstallPreferences,
) {
  if (id === "claude-code" || id === "codex") {
    const cliPath = configuredPath(
      id === "claude-code" ? prefs.claudeCli : prefs.codexCli,
    );
    const command = id === "claude-code" ? "claude" : "codex";
    if (cliPath && path.basename(cliPath) !== command)
      throw new Error(
        `Choose the ${command} executable in HeyClaude preferences.`,
      );
    return { cliPath };
  }
  const requested = configuredPath(
    id === "cursor" ? prefs.cursorConfig : prefs.antigravityConfig,
  );
  if (requested && !requested.endsWith(".json"))
    throw new Error("Choose a JSON config file in HeyClaude preferences.");
  return { configPath: requested ?? (await resolveMcpJsonConfigPath(id)) };
}

export const skillTargets = [
  { id: "claude-code", label: "Claude Code" },
  { id: "codex", label: "Codex" },
] as const;
export type SkillTarget = (typeof skillTargets)[number]["id"];

export function skillRoot(id: SkillTarget, prefs: InstallPreferences) {
  const claude = id === "claude-code";
  const custom = configuredPath(
    claude ? prefs.claudeSkills : prefs.codexSkills,
  );
  const root =
    custom ?? path.join(os.homedir(), claude ? ".claude" : ".agents", "skills");
  if (root === path.parse(root).root)
    throw new Error("Choose a skills folder in HeyClaude preferences.");
  return root;
}

export function preferredFirst<T extends { id: string }>(
  targets: readonly T[],
  preferred?: string,
) {
  return [...targets].sort(
    (a, b) => Number(b.id === preferred) - Number(a.id === preferred),
  );
}
