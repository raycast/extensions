import { PipelineDefinition } from "./pipelines";
import { ToolPreset } from "./presets";
import { CATEGORY_LABELS, CommandCategoryId, CommandDefinition } from "./types";

export type CommandSectionInset = "zero" | "sm" | "md" | "lg";

export interface CommandBrowserSection {
  /** Optional stable section key, also used to keep item IDs unique across sections. */
  key?: string;
  /** Section heading. Falls back to the first command's category label when omitted. */
  title?: string;
  /** Optional section subtitle. Falls back to the section's command count. */
  subtitle?: string;
  /** Optional Grid.Section inset; ignored by List.Section. */
  inset?: CommandSectionInset;
  commands: readonly CommandDefinition[];
}

export type CommandBrowserCommands =
  | readonly CommandDefinition[]
  | readonly CommandBrowserSection[]
  | Readonly<Record<string, readonly CommandDefinition[]>>;

export interface NormalizedCommandSection {
  key: string;
  itemPrefix: string;
  title: string;
  subtitle: string;
  inset?: CommandSectionInset;
  commands: CommandDefinition[];
}

function isSectionLike(value: unknown): value is CommandBrowserSection {
  return Boolean(
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    "commands" in value &&
    Array.isArray((value as { commands?: unknown }).commands),
  );
}

function isRecordOfCommands(
  value: Exclude<CommandBrowserCommands, readonly CommandDefinition[] | readonly CommandBrowserSection[]>,
): value is Readonly<Record<string, readonly CommandDefinition[]>> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  return Object.values(value).every((entry) => Array.isArray(entry));
}

function uniqueKey(base: string, used: Set<string>): string {
  let key = base;
  let suffix = 2;
  while (used.has(key)) {
    key = `${base}-${suffix}`;
    suffix += 1;
  }
  used.add(key);
  return key;
}

/**
 * Accepts commands as a flat array, an array of section groups (matching List.Section / Grid.Section),
 * or a record keyed by section title. Every result contains unique section/item prefixes and non-empty commands.
 */
export function normalizeCommandSections(input: CommandBrowserCommands): NormalizedCommandSection[] {
  const usedKeys = new Set<string>();

  if (Array.isArray(input) && input.length > 0 && input.every(isSectionLike)) {
    return (input as readonly CommandBrowserSection[]).flatMap((section, index) => {
      const commands = [...section.commands];
      if (commands.length === 0) {
        return [];
      }
      const fallbackTitle = commands[0] ? CATEGORY_LABELS[commands[0].category] : "Commands";
      const title = section.title?.trim() || fallbackTitle;
      const key = uniqueKey(section.key?.trim() || `section:${index}`, usedKeys);
      return [
        {
          key,
          itemPrefix: `${key}:`,
          title,
          subtitle: section.subtitle ?? String(commands.length),
          ...(section.inset ? { inset: section.inset } : {}),
          commands,
        },
      ];
    });
  }

  if (!Array.isArray(input)) {
    if (isRecordOfCommands(input as Readonly<Record<string, readonly CommandDefinition[]>>)) {
      return Object.entries(input as Readonly<Record<string, readonly CommandDefinition[]>>).flatMap(
        ([title, entries], index) => {
          const commands = [...entries];
          if (commands.length === 0) {
            return [];
          }
          const key = uniqueKey(`section:${index}`, usedKeys);
          return [
            {
              key,
              itemPrefix: `${key}:`,
              title,
              subtitle: String(commands.length),
              commands,
            },
          ];
        },
      );
    }
    return [];
  }

  // Backwards-compatible flat array: group by category in first-seen order.
  const groups = new Map<CommandCategoryId, CommandDefinition[]>();
  for (const command of input as readonly CommandDefinition[]) {
    const list = groups.get(command.category) ?? [];
    list.push(command);
    groups.set(command.category, list);
  }
  return Array.from(groups.entries()).map(([category, commands]) => ({
    key: `category:${category}`,
    itemPrefix: "",
    title: CATEGORY_LABELS[category],
    subtitle: String(commands.length),
    commands,
  }));
}

/**
 * Deduplicates commands by command ID across sections during active search
 * so every tool appears at most once and list/grid selection never jumps.
 */
export function deduplicateCommandsForSearch(
  sections: readonly NormalizedCommandSection[],
): NormalizedCommandSection[] {
  const seen = new Set<string>();
  const result: NormalizedCommandSection[] = [];
  for (const section of sections) {
    const unique: CommandDefinition[] = [];
    for (const cmd of section.commands) {
      if (!seen.has(cmd.id)) {
        seen.add(cmd.id);
        unique.push(cmd);
      }
    }
    if (unique.length > 0) {
      result.push({
        ...section,
        subtitle: String(unique.length),
        commands: unique,
      });
    }
  }
  return result;
}

export interface CommandBrowserItemSection {
  itemPrefix: string;
  items: readonly { id: string }[];
}

export function getSectionItemId(section: { itemPrefix: string }, commandId: string): string {
  return `${section.itemPrefix}${commandId}`;
}

export function resolveSelectedItemId(
  sections: readonly CommandBrowserItemSection[],
  selectedItemId: string | null | undefined,
): string | undefined {
  if (!selectedItemId) {
    return undefined;
  }
  for (const section of sections) {
    if (section.items.some((item) => getSectionItemId(section, item.id) === selectedItemId)) {
      return selectedItemId;
    }
  }
  return undefined;
}

export function findCommandIdForItemId(
  sections: readonly CommandBrowserItemSection[],
  itemId: string | null | undefined,
): string | null {
  if (!itemId) {
    return null;
  }
  for (const section of sections) {
    const match = section.items.find((item) => getSectionItemId(section, item.id) === itemId);
    if (match) {
      return match.id;
    }
  }
  return null;
}

export function getPinSlotBadge(index: number): string {
  return `Pin #${index + 1}`;
}

export interface UnifiedSearchInput {
  query: string;
  commandSections: readonly NormalizedCommandSection[];
  presets: readonly ToolPreset[];
  pipelines: readonly PipelineDefinition[];
  commandsById: ReadonlyMap<string, CommandDefinition>;
  savedOnly?: boolean;
}

export interface UnifiedSearchResult {
  commandSections: NormalizedCommandSection[];
  presets: ToolPreset[];
  pipelines: PipelineDefinition[];
}

function matchesSearchQuery(haystackParts: readonly (string | undefined)[], lowerQuery: string): boolean {
  if (!lowerQuery) {
    return true;
  }
  const tokens = lowerQuery.split(/\s+/).filter(Boolean);
  const haystack = haystackParts.filter(Boolean).join(" ").toLowerCase();
  return tokens.every((tok) => haystack.includes(tok));
}

export function buildUnifiedSearchSections(input: UnifiedSearchInput): UnifiedSearchResult {
  const lowerQuery = input.query.trim().toLowerCase();
  const isSearching = lowerQuery.length > 0;
  const savedOnly = Boolean(input.savedOnly);

  const presets = input.presets.filter((preset) => {
    const cmd = input.commandsById.get(preset.commandId);
    return matchesSearchQuery(
      [
        preset.name,
        preset.commandId,
        cmd?.title,
        cmd ? CATEGORY_LABELS[cmd.category] : undefined,
        ...Object.entries(preset.params).flatMap(([k, v]) => [k, v]),
      ],
      lowerQuery,
    );
  });

  const pipelines = input.pipelines.filter((pipeline) =>
    matchesSearchQuery(
      [
        pipeline.name,
        pipeline.description,
        pipeline.id,
        ...pipeline.steps.flatMap((step) => [step.commandId, input.commandsById.get(step.commandId)?.title]),
      ],
      lowerQuery,
    ),
  );

  if (savedOnly) {
    return { commandSections: [], presets, pipelines };
  }

  const commandSections = isSearching
    ? deduplicateCommandsForSearch(input.commandSections)
    : [...input.commandSections];

  return { commandSections, presets, pipelines };
}
