import { Color, Icon, type Image, List } from "@raycast/api";
import type { CodexThread } from "./app-server";
import { formatTimestampSeconds } from "./format";
import { getSystemSubagentKind } from "./threads";

export const agentColor = Color.Magenta;
export const maintenanceColor = Color.Orange;
export const automationColor = "#8B8CF5";

const capitalize = (value: string) =>
  value.charAt(0).toUpperCase() + value.slice(1);

const modelFamilyColors: Record<string, Color.ColorLike> = {
  astra: "#C99BE8",
  luna: "#9FB4E6",
  sol: "#F0B45A",
  terra: "#6FBF8C",
};

// Only xhigh reads wrong when simply capitalized.
const effortLabels: Record<string, string> = { xhigh: "XHigh" };

export function getModelTag(
  model: string,
  reasoningEffort: string | null,
): { text: string; color: Color.ColorLike } {
  const [, version, family] =
    /^gpt-(\d+(?:\.\d+)*)-([a-z]+)$/.exec(model) ?? [];
  const familyColor = Object.hasOwn(modelFamilyColors, family)
    ? modelFamilyColors[family]
    : undefined;
  const name = familyColor ? `${version} ${capitalize(family)}` : model;
  const effort = reasoningEffort
    ? (effortLabels[reasoningEffort] ?? capitalize(reasoningEffort))
    : null;

  return {
    text: effort ? `${name} ${effort}` : name,
    color: familyColor ?? Color.SecondaryText,
  };
}
export const subagentIcon = {
  source: { light: "subagent-light.svg", dark: "subagent-dark.svg" },
};
export const automationIcon = {
  source: { light: "automation-light.svg", dark: "automation-dark.svg" },
};

export type CodexSourceDescriptor = {
  icon: Image.Source;
  label: string;
  keywords: string[];
  tooltip: string;
  color: Color.ColorLike;
};

const staticSourceDescriptors = {
  cli: {
    icon: { light: "cli-light.svg", dark: "cli-dark.svg" },
    label: "CLI",
    keywords: ["cli"],
    tooltip: "Source: CLI",
    color: Color.Green,
  },
  desktop: {
    icon: { light: "codex-app-light.svg", dark: "codex-app-dark.svg" },
    label: "Codex App",
    keywords: ["codex", "codex app", "chatgpt"],
    tooltip: "Source: Codex App",
    color: Color.Blue,
  },
  editor: {
    icon: Icon.Code,
    label: "VS Code",
    keywords: ["vs code", "vscode"],
    tooltip: "Source: VS Code",
    color: Color.Blue,
  },
  exec: {
    icon: { light: "headless-light.svg", dark: "headless-dark.svg" },
    label: "Headless",
    keywords: ["exec", "headless"],
    tooltip: "Source: Headless",
    color: Color.Purple,
  },
  appServer: {
    icon: Icon.AppWindow,
    label: "App Server",
    keywords: ["app server", "appserver"],
    tooltip: "Source: App Server",
    color: Color.Blue,
  },
  unknown: {
    icon: Icon.ComputerChip,
    label: "Unknown",
    keywords: ["unknown"],
    tooltip: "Source: Unknown",
    color: Color.SecondaryText,
  },
} as const satisfies Record<string, CodexSourceDescriptor>;

const maintenanceSourceDescriptors: Record<
  "review" | "compact" | "memory_consolidation",
  Pick<CodexSourceDescriptor, "label" | "keywords" | "tooltip">
> = {
  review: {
    label: "Review",
    keywords: ["review", "code review"],
    tooltip: "Source: Codex code review",
  },
  compact: {
    label: "Compaction",
    keywords: ["compact", "compaction"],
    tooltip: "Source: Codex conversation compaction",
  },
  memory_consolidation: {
    label: "Memory",
    keywords: ["memory", "memory consolidation"],
    tooltip: "Source: Codex memory consolidation",
  },
};

export function getCodexSourceDescriptor({
  source,
  originator,
}: Pick<CodexThread, "source" | "originator">): CodexSourceDescriptor {
  // Codex uses the vscode source for several clients, including the terminal.
  if (source === "vscode") {
    switch (originator) {
      case "codex-tui":
        return staticSourceDescriptors.cli;
      case "Codex Desktop":
        return staticSourceDescriptors.desktop;
      case "codex_vscode":
        return staticSourceDescriptors.editor;
      default:
        return staticSourceDescriptors.unknown;
    }
  }

  if (typeof source === "string") {
    return staticSourceDescriptors[source] ?? staticSourceDescriptors.unknown;
  }

  if ("custom" in source) {
    return {
      icon: Icon.ComputerChip,
      label: `Custom: ${source.custom}`,
      keywords: ["custom", source.custom],
      tooltip: `Source: ${source.custom}`,
      color: Color.SecondaryText,
    };
  }

  const { subAgent } = source;

  if (typeof subAgent === "string") {
    return {
      ...maintenanceSourceDescriptors[subAgent],
      icon: Icon.Gear,
      color: maintenanceColor,
    };
  }

  if ("thread_spawn" in subAgent) {
    return {
      icon: subagentIcon.source,
      label: "Subagent",
      keywords: ["sub-agent", "subagent", "thread spawn"],
      tooltip: "Source: Subagent",
      color: agentColor,
    };
  }

  const systemKind = getSystemSubagentKind(source);
  if (systemKind === "guardian") {
    return {
      icon: { light: "guardian-light.svg", dark: "guardian-dark.svg" },
      label: "Guardian",
      keywords: ["guardian", "auto review", "approval"],
      tooltip: "Source: Codex Guardian approval review",
      color: Color.Yellow,
    };
  }
  if (systemKind === "automation") {
    return {
      icon: automationIcon.source,
      label: "Automation",
      keywords: ["automation", "agent job", "scheduled"],
      tooltip: "Source: Codex automation",
      color: automationColor,
    };
  }

  return {
    icon: subagentIcon.source,
    label: "Subagent",
    keywords: ["sub-agent", "subagent", subAgent.other],
    tooltip: `Source: Subagent (${subAgent.other})`,
    color: agentColor,
  };
}

export function getThreadIconAccessory(thread: CodexThread): {
  value: Image.ImageLike;
  tooltip: string;
} {
  const { icon, color, tooltip } = getCodexSourceDescriptor(thread);
  return { value: { source: icon, tintColor: color }, tooltip };
}

export function getBranchSubtitle(
  thread: CodexThread,
): { value: string; tooltip: string } | undefined {
  const branch = thread.gitInfo?.branch?.trim();
  if (!branch) {
    return undefined;
  }

  return {
    value: `${branch === "main" ? "⌂" : "⑂"} ${branch}`,
    tooltip: `Git branch: ${branch}`,
  };
}

export function getUpdatedAtAccessory(
  thread: CodexThread,
): List.Item.Accessory {
  return {
    date: new Date(thread.updatedAt * 1000),
    tooltip: `Updated ${formatTimestampSeconds(thread.updatedAt)}`,
  };
}
