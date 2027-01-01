import { contractHome } from "../lib/paths";
import type { Scope } from "../lib/scope";
import type { ConfigHealth } from "../lib/summary";

const DESCRIPTIONS: Record<Scope["kind"], string> = {
  global: "Applies to every project. Project config overrides it.",
  cli: "Terminal interface settings: theme, keybinds, scrolling and more. Only exists globally.",
  system: "Managed machine-wide config. It overrides user and project config and is read-only here.",
  project: "Project config. Overrides the global config for this folder and its subfolders.",
  "dot-dir": "Project config inside `.opencode/`. Overrides `opencode.json` files in this project.",
};

export function scopeMarkdown(
  scope: Scope,
  health: ConfigHealth | undefined,
  preset?: { name: string; status: string | undefined },
): string {
  const lines = [`## ${scope.title}`, "", DESCRIPTIONS[scope.kind], "", `\`${contractHome(scope.path)}\``, ""];
  if (preset) {
    lines.push(
      preset.status === "modified"
        ? `**Preset:** ${preset.name} — changed since it was applied`
        : `**Preset:** ${preset.name}`,
      "",
    );
  }
  if (!scope.exists) {
    lines.push("This file doesn't exist yet. OpenCode uses its defaults; it's created when you save a setting.");
    return lines.join("\n");
  }
  if (!health) return lines.join("\n");
  if (scope.duplicates.length > 0) {
    lines.push(
      `> ⚠️ Another config file sits next to this one: \`${scope.duplicates.map((d) => contractHome(d)).join("`, `")}\`. Keep only one.`,
      "",
    );
  }
  if (health.parseErrors.length > 0) {
    lines.push("### Syntax Errors", "", ...health.parseErrors.map((e) => `- ${e}`), "");
    return lines.join("\n");
  }
  if (health.outdated.length > 0) {
    lines.push(
      "### Outdated Keys",
      "",
      "These keys still work but are deprecated in OpenCode V2.",
      "",
      ...health.outdated.map(
        (u) => `- \`${u.label}\`${u.replacement ? ` → use \`${u.replacement}\`` : " (no direct replacement)"}`,
      ),
      "",
    );
  }
  if (health.issues.length > 0) {
    lines.push(
      "### Schema Problems",
      "",
      ...health.issues.slice(0, 20).map((i) => `- \`${i.label}\`: ${i.message}`),
      "",
    );
  }
  lines.push("### Settings in This File", "");
  lines.push(health.keys.length > 0 ? health.keys.map((k) => `\`${k}\``).join(" · ") : "_Empty_");
  if (!health.hasSchemaReference) lines.push("", "_Tip: add `$schema` to get autocomplete in your editor._");
  return lines.join("\n");
}
