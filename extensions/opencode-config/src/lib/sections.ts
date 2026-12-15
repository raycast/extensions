import type { SchemaKind } from "./schema-store";
import type { RootSchema } from "./schema";

/**
 * Groups top-level config keys into the sections shown in the UI.
 *
 * Outdated (V1) keys are listed in the section of the key that replaces them, so users find them
 * next to the setting they should use instead. Any key in the schema that isn't listed here —
 * for example one OpenCode adds in a future release — lands in "Other", so nothing is ever hidden.
 */

export interface SectionDef {
  id: string;
  title: string;
  description: string;
  /** Name of a Raycast `Icon` member. */
  icon: string;
  keys: string[];
}

const OPENCODE_SECTIONS: SectionDef[] = [
  {
    id: "general",
    title: "General",
    description: "Default model and agent, shell, updates and sharing",
    icon: "Gear",
    keys: [
      "model",
      "small_model",
      "default_agent",
      "shell",
      "update",
      "autoupdate",
      "share",
      "autoshare",
      "username",
      "timezone",
      "snapshots",
      "snapshot",
      "automations",
      "layout",
    ],
  },
  {
    id: "providers",
    title: "Providers & Models",
    description: "Custom providers, model overrides and which providers are allowed",
    icon: "Network",
    keys: ["providers", "provider", "disabled_providers", "enabled_providers"],
  },
  {
    id: "mcp",
    title: "MCP Servers",
    description: "Local and remote Model Context Protocol servers",
    icon: "Plug",
    keys: ["mcp"],
  },
  {
    id: "agents",
    title: "Agents",
    description: "Built-in agent overrides and custom agents",
    icon: "Person",
    keys: ["agents", "agent", "mode"],
  },
  {
    id: "commands",
    title: "Commands",
    description: "Custom slash commands",
    icon: "Terminal",
    keys: ["commands", "command"],
  },
  {
    id: "permissions",
    title: "Permissions & Policies",
    description: "What agents may do without asking, and hard limits",
    icon: "Shield",
    keys: ["permissions", "permission", "tools", "policies"],
  },
  {
    id: "context",
    title: "Skills, Instructions & References",
    description: "Extra skills, rule files and reference repositories",
    icon: "Book",
    keys: ["skills", "instructions", "references", "reference"],
  },
  {
    id: "plugins",
    title: "Plugins",
    description: "Plugin packages and built-in plugin toggles",
    icon: "Box",
    keys: ["plugins", "plugin"],
  },
  {
    id: "code",
    title: "Formatters & LSP",
    description: "Code formatters and language servers",
    icon: "Code",
    keys: ["formatter", "lsp"],
  },
  {
    id: "advanced",
    title: "Advanced",
    description: "Compaction, warming, media, tool output, web search, worktrees",
    icon: "WrenchScrewdriver",
    keys: [
      "compaction",
      "warming",
      "watcher",
      "media",
      "attachment",
      "tool_output",
      "websearch",
      "worktree",
      "enterprise",
      "server",
      "logLevel",
      "subagent_depth",
    ],
  },
  {
    id: "experimental",
    title: "Experimental",
    description: "Features that may change or be removed at any time",
    icon: "Bolt",
    keys: ["experimental"],
  },
];

const CLI_SECTIONS: SectionDef[] = [
  {
    id: "appearance",
    title: "Appearance",
    description: "Theme, animations, cursor and release highlights",
    icon: "Brush",
    keys: ["theme", "animations", "cursor", "highlights"],
  },
  {
    id: "keybinds",
    title: "Keybinds",
    description: "Leader key and key bindings",
    icon: "Keyboard",
    keys: ["keybinds", "leader"],
  },
  {
    id: "session",
    title: "Sessions & Diffs",
    description: "Transcript, diffs, tabs, prompt and scrolling",
    icon: "Text",
    keys: ["session", "mini", "diffs", "tabs", "prompt", "scroll", "mouse"],
  },
  {
    id: "system",
    title: "Notifications & Terminal",
    description: "System notifications, sounds and terminal integration",
    icon: "Bell",
    keys: ["attention", "terminal"],
  },
  {
    id: "plugins",
    title: "TUI Plugins",
    description: "Plugins that only run in the terminal interface",
    icon: "Box",
    keys: ["plugins"],
  },
  {
    id: "advanced",
    title: "Advanced",
    description: "Debugging and experimental options",
    icon: "WrenchScrewdriver",
    keys: ["debug", "experimental"],
  },
];

/** Sections for a file kind, limited to keys the schema knows, plus "Other" for the rest. */
export function sectionsFor(kind: SchemaKind, schema: RootSchema): SectionDef[] {
  const known = new Set(Object.keys(schema.properties ?? {}).filter((k) => k !== "$schema"));
  const defs = kind === "cli" ? CLI_SECTIONS : OPENCODE_SECTIONS;
  const sections = defs
    .map((section) => ({ ...section, keys: section.keys.filter((k) => known.has(k)) }))
    .filter((section) => section.keys.length > 0);
  const assigned = new Set(sections.flatMap((s) => s.keys));
  const rest = [...known].filter((k) => !assigned.has(k));
  if (rest.length > 0) {
    sections.push({
      id: "other",
      title: "Other",
      description: "Settings not grouped elsewhere",
      icon: "Ellipsis",
      keys: rest,
    });
  }
  return sections;
}

/** The section a top-level key belongs to. */
export function sectionOfKey(kind: SchemaKind, schema: RootSchema, key: string): SectionDef | undefined {
  return sectionsFor(kind, schema).find((s) => s.keys.includes(key));
}
