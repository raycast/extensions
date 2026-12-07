export type MenuBarSectionType =
  | "running-timer"
  | "focused-task"
  | "today"
  | "inbox"
  | "upcoming"
  | "anytime"
  | "someday"
  | "sectors"
  | "habits"
  | "project"
  | "label"
  | "saved-view"
  | "custom-filter"
  | "workspace-switcher"
  | "quick-commands";

export interface MenuBarSectionConfig {
  id: string;
  type: MenuBarSectionType;
  title: string;
  enabled: boolean;
  /** Maximum items shown in this section (for task/habit sections) */
  limit?: number;
  /** Project ID, Label ID, or Saved View ID for dynamic sections */
  targetId?: string;
  /** OpenTodo filter query for custom-filter sections */
  query?: string;
  /** Optional workspace scope hint */
  workspaceId?: string;
  /** Built-in sections can be toggled/moved, custom sections can also be deleted */
  builtin?: boolean;
}

export interface MenuBarConfig {
  sections: MenuBarSectionConfig[];
  /** Section ID used for the menu bar count / "show next task" title (null = first enabled task/habit section) */
  countSectionId: string | null;
}

export const COUNTABLE_SECTION_TYPES: ReadonlySet<MenuBarSectionType> = new Set(
  [
    "today",
    "inbox",
    "upcoming",
    "anytime",
    "someday",
    "sectors",
    "habits",
    "project",
    "label",
    "saved-view",
    "custom-filter",
  ],
);

export function isCountableSection(section: MenuBarSectionConfig): boolean {
  return COUNTABLE_SECTION_TYPES.has(section.type);
}

export function getDefaultMenuBarConfig(): MenuBarConfig {
  return {
    countSectionId: "today",
    sections: [
      {
        id: "running-timer",
        type: "running-timer",
        title: "Running Timer / Focus",
        enabled: true,
        builtin: true,
      },
      {
        id: "focused-task",
        type: "focused-task",
        title: "Pinned Focus Task",
        enabled: true,
        builtin: true,
      },
      {
        id: "today",
        type: "today",
        title: "Today",
        enabled: true,
        limit: 12,
        builtin: true,
      },
      {
        id: "inbox",
        type: "inbox",
        title: "Inbox",
        enabled: false,
        limit: 10,
        builtin: true,
      },
      {
        id: "upcoming",
        type: "upcoming",
        title: "Upcoming (7 Days)",
        enabled: false,
        limit: 10,
        builtin: true,
      },
      {
        id: "anytime",
        type: "anytime",
        title: "Anytime (Available)",
        enabled: false,
        limit: 10,
        builtin: true,
      },
      {
        id: "sectors",
        type: "sectors",
        title: "Time Sectors",
        enabled: false,
        limit: 10,
        builtin: true,
      },
      {
        id: "someday",
        type: "someday",
        title: "Someday",
        enabled: false,
        limit: 8,
        builtin: true,
      },
      {
        id: "habits",
        type: "habits",
        title: "Pending Habits",
        enabled: true,
        limit: 8,
        builtin: true,
      },
      {
        id: "workspace-switcher",
        type: "workspace-switcher",
        title: "Workspace Switcher",
        enabled: true,
        builtin: true,
      },
      {
        id: "quick-commands",
        type: "quick-commands",
        title: "Open Commands",
        enabled: true,
        builtin: true,
      },
    ],
  };
}

export function normalizeMenuBarConfig(
  raw: Partial<MenuBarConfig> | null | undefined,
): MenuBarConfig {
  const defaults = getDefaultMenuBarConfig();
  if (!raw || !Array.isArray(raw.sections) || raw.sections.length === 0) {
    return defaults;
  }

  const seen = new Set<string>();
  const validSections: MenuBarSectionConfig[] = [];
  for (const s of raw.sections) {
    if (
      !s ||
      typeof s.id !== "string" ||
      typeof s.type !== "string" ||
      seen.has(s.id)
    )
      continue;
    seen.add(s.id);
    validSections.push({
      ...s,
      enabled: Boolean(s.enabled),
      title: s.title || s.id,
    });
  }

  // Ensure any newly introduced built-in sections are present (disabled by default if added later)
  for (const def of defaults.sections) {
    if (!seen.has(def.id)) {
      validSections.push({ ...def, enabled: false });
    }
  }

  const countSectionId =
    raw.countSectionId && validSections.some((s) => s.id === raw.countSectionId)
      ? raw.countSectionId
      : null;

  return {
    sections: validSections,
    countSectionId,
  };
}

export function toggleMenuBarSection(
  config: MenuBarConfig,
  sectionId: string,
): MenuBarConfig {
  return {
    ...config,
    sections: config.sections.map((s) =>
      s.id === sectionId ? { ...s, enabled: !s.enabled } : s,
    ),
  };
}

export function moveMenuBarSection(
  config: MenuBarConfig,
  sectionId: string,
  direction: "up" | "down",
): MenuBarConfig {
  const idx = config.sections.findIndex((s) => s.id === sectionId);
  if (idx === -1) return config;
  const targetIdx = direction === "up" ? idx - 1 : idx + 1;
  if (targetIdx < 0 || targetIdx >= config.sections.length) return config;

  const next = [...config.sections];
  const [item] = next.splice(idx, 1);
  next.splice(targetIdx, 0, item);
  return { ...config, sections: next };
}

export function addMenuBarSection(
  config: MenuBarConfig,
  section: Omit<MenuBarSectionConfig, "enabled"> & { enabled?: boolean },
): MenuBarConfig {
  const existingIdx = config.sections.findIndex((s) => s.id === section.id);
  if (existingIdx !== -1) {
    return {
      ...config,
      sections: config.sections.map((s, i) =>
        i === existingIdx
          ? { ...s, ...section, enabled: section.enabled ?? true }
          : s,
      ),
    };
  }

  const nextSection: MenuBarSectionConfig = {
    limit: 10,
    ...section,
    enabled: section.enabled ?? true,
  };

  // Insert right before workspace-switcher / quick-commands so task lists stay grouped near top
  const insertIdx = config.sections.findIndex(
    (s) => s.type === "workspace-switcher" || s.type === "quick-commands",
  );
  const next = [...config.sections];
  if (insertIdx === -1) {
    next.push(nextSection);
  } else {
    next.splice(insertIdx, 0, nextSection);
  }
  return { ...config, sections: next };
}

export function removeMenuBarSection(
  config: MenuBarConfig,
  sectionId: string,
): MenuBarConfig {
  const target = config.sections.find((s) => s.id === sectionId);
  if (!target || target.builtin) return config;
  return {
    sections: config.sections.filter((s) => s.id !== sectionId),
    countSectionId:
      config.countSectionId === sectionId ? null : config.countSectionId,
  };
}

export function setMenuBarCountSection(
  config: MenuBarConfig,
  sectionId: string | null,
): MenuBarConfig {
  if (sectionId === null) {
    return { ...config, countSectionId: null };
  }
  // Ensure the chosen count section is enabled
  return {
    countSectionId: sectionId,
    sections: config.sections.map((s) =>
      s.id === sectionId ? { ...s, enabled: true } : s,
    ),
  };
}

export function setMenuBarSectionLimit(
  config: MenuBarConfig,
  sectionId: string,
  limit: number,
): MenuBarConfig {
  const clamped = Math.max(1, Math.min(30, Math.round(limit)));
  return {
    ...config,
    sections: config.sections.map((s) =>
      s.id === sectionId ? { ...s, limit: clamped } : s,
    ),
  };
}

/**
 * Quick-switches the active primary list/view in the Menu Bar (used from inline menu bar submenu):
 * Enables & sets as count source the chosen section, and disables other task-list sections
 * while preserving timer, focused task, habits, workspace switcher, and commands.
 */
export function selectPrimaryMenuBarView(
  config: MenuBarConfig,
  section: Omit<MenuBarSectionConfig, "enabled">,
): MenuBarConfig {
  const withSection = addMenuBarSection(config, { ...section, enabled: true });
  const taskViewTypes = new Set<MenuBarSectionType>([
    "today",
    "inbox",
    "upcoming",
    "anytime",
    "someday",
    "sectors",
    "project",
    "label",
    "saved-view",
    "custom-filter",
  ]);
  return {
    countSectionId: section.id,
    sections: withSection.sections.map((s) => {
      if (s.id === section.id) return { ...s, enabled: true };
      if (taskViewTypes.has(s.type)) return { ...s, enabled: false };
      return s;
    }),
  };
}
