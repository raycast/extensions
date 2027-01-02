import type { RaycastEntry } from "./feed";
import type { RaycastJob } from "./jobs-feed";

const labels: Record<string, string> = {
  "claude-code": "Claude Code",
  "claude-desktop": "Claude Desktop",
  claude: "Claude",
  codex: "Codex",
  cursor: "Cursor",
  antigravity: "Antigravity",
  windsurf: "Windsurf",
  gemini: "Gemini",
  cli: "CLI",
  vscode: "VS Code",
};

export function previewApps(entry: RaycastEntry) {
  const platforms = entry.mcpInstallTargets?.length
    ? entry.mcpInstallTargets
    : (entry.platformCompatibility ?? []);
  const names = platforms
    .map((v) => v.split(":")[0].trim())
    .filter(Boolean)
    .map((v) => labels[v.toLowerCase()] ?? v);
  return [...new Set(names)].slice(0, 3);
}

export function previewTitle(entry: Pick<RaycastEntry, "title" | "category">) {
  const title = entry.title.trim();
  const command =
    entry.category === "commands" && title.match(/^\/[a-z0-9-]+(?=\s|$)/i);
  if (command) return command[0];
  return (
    title
      .replace(
        /\s+[-–—]\s+(?:Claude Code Hooks?|CLAUDE\.md Rules for Claude Code|(?:Claude Code )?Statuslines?|Claude Code Agents?)$/i,
        "",
      )
      .replace(/\s+MCP Server for Claude$/i, "")
      .replace(/(Hook|Agent) for Claude(?: Code)?$/i, "$1") || title
  );
}

export function previewText(description: string, limit = 190) {
  const plain = description.replace(/\s+/g, " ").trim();
  const chars = Array.from(plain);
  const summary =
    chars.length > limit
      ? chars
          .slice(0, limit - 1)
          .join("")
          .replace(/\s+\S*$/, "") + "…"
      : plain;
  return summary.replace(/([\\`*_[\]<>#!|])/g, "\\$1");
}

export function entryOverview(entry: RaycastEntry) {
  return (
    "## " +
    previewText(previewTitle(entry), 84) +
    "\n\n" +
    previewText(entry.description)
  );
}

export function jobOverview(job: RaycastJob) {
  return (
    "## " + previewText(job.company, 70) + "\n\n" + previewText(job.description)
  );
}
