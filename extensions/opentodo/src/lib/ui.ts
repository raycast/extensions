import { Color, confirmAlert, Icon, Image, type Keyboard } from "@raycast/api";
import type {
  TaskEnergyLevel,
  HabitDayState,
  Project,
  Task,
  TaskPriority,
  Workspace,
} from "../api/types";

export function confirmDailyCreation() {
  return confirmAlert({
    title: "Create or Restore Today’s Daily Note?",
    message:
      "OpenTodo uses your daily note settings, which may point to a different workspace. Raycast will only add text in the selected workspace.",
    primaryAction: { title: "Continue" },
  });
}

export function commandShortcut(
  key: Keyboard.KeyEquivalent,
  modifier?: "shift" | "opt",
): Keyboard.Shortcut {
  return {
    macOS: { key, modifiers: modifier ? ["cmd", modifier] : ["cmd"] },
    Windows: {
      key,
      modifiers: modifier
        ? ["ctrl", modifier === "opt" ? "alt" : "shift"]
        : ["ctrl"],
    },
  };
}

export const shortcutLabels =
  process.platform === "win32"
    ? { create: "Ctrl+N", dailyNote: "Ctrl+D", switchWorkspace: "Ctrl+Shift+W" }
    : { create: "⌘N", dailyNote: "⌘D", switchWorkspace: "⌘⇧W" };

export const PRIORITY_META: Record<
  TaskPriority,
  { label: string; short: string; color: Color; icon: Icon }
> = {
  1: {
    label: "Priority 1 (Highest)",
    short: "P1",
    color: Color.Red,
    icon: Icon.ExclamationMark,
  },
  2: {
    label: "Priority 2 (High)",
    short: "P2",
    color: Color.Orange,
    icon: Icon.Flag,
  },
  3: {
    label: "Priority 3 (Medium)",
    short: "P3",
    color: Color.Blue,
    icon: Icon.Flag,
  },
  4: {
    label: "Priority 4 (None)",
    short: "P4",
    color: Color.SecondaryText,
    icon: Icon.Circle,
  },
};

export const ENERGY_META: Record<
  TaskEnergyLevel,
  { label: string; color: Color; icon: Icon }
> = {
  deep: { label: "Deep", color: Color.Purple, icon: Icon.Bolt },
  medium: { label: "Medium", color: Color.Yellow, icon: Icon.BatteryCharging },
  low: { label: "Low", color: Color.Green, icon: Icon.Leaf },
  minimal: {
    label: "Minimal",
    color: Color.SecondaryText,
    icon: Icon.MinusCircle,
  },
};

export function resolveColor(
  hexOrName: string | null | undefined,
  fallback: Color = Color.Blue,
): Color.ColorLike {
  if (!hexOrName) return fallback;
  const trimmed = hexOrName.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) return trimmed;
  const lower = trimmed.toLowerCase();
  const map: Record<string, Color> = {
    red: Color.Red,
    orange: Color.Orange,
    yellow: Color.Yellow,
    green: Color.Green,
    emerald: Color.Green,
    blue: Color.Blue,
    purple: Color.Purple,
    magenta: Color.Magenta,
    pink: Color.Magenta,
    gray: Color.SecondaryText,
    slate: Color.SecondaryText,
  };
  return map[lower] ?? fallback;
}

export function getTaskCheckboxIcon(
  task: Task,
  isBlocked = false,
): Image.ImageLike {
  if (task.completed_at) {
    return { source: Icon.CheckCircle, tintColor: Color.Green };
  }
  if (isBlocked) {
    return { source: Icon.Lock, tintColor: Color.SecondaryText };
  }
  const priority = (task.priority ?? 4) as TaskPriority;
  const color = PRIORITY_META[priority]?.color ?? Color.SecondaryText;
  if (task.recurrence) {
    return { source: Icon.Repeat, tintColor: color };
  }
  return { source: Icon.Circle, tintColor: color };
}

export function getProjectIcon(project: Project): Image.ImageLike {
  const tintColor = resolveColor(project.color, Color.Blue);
  if (project.reusable) return { source: Icon.Cart, tintColor };
  if (project.flow_mode === "sequential")
    return { source: Icon.List, tintColor };
  if (project.flow_mode === "area") return { source: Icon.Layers, tintColor };
  if (project.archived)
    return { source: Icon.Box, tintColor: Color.SecondaryText };
  return { source: Icon.Folder, tintColor };
}

export function getWorkspaceIcon(workspace: Workspace): Image.ImageLike {
  const tintColor = resolveColor(
    workspace.color,
    workspace.default ? Color.Green : Color.Blue,
  );
  return {
    source: workspace.default ? Icon.PersonCircle : Icon.Building,
    tintColor,
  };
}

export function getHabitStateIcon(
  state: HabitDayState | "pending",
): Image.ImageLike {
  switch (state) {
    case "done":
      return { source: Icon.CheckCircle, tintColor: Color.Green };
    case "tiny":
      return { source: Icon.CheckCircle, tintColor: Color.Yellow };
    case "partial":
      return { source: Icon.CircleProgress50, tintColor: Color.Blue };
    case "skipped":
      return { source: Icon.Forward, tintColor: Color.SecondaryText };
    case "missed":
      return { source: Icon.XMarkCircle, tintColor: Color.Red };
    case "rest":
      return { source: Icon.Moon, tintColor: Color.SecondaryText };
    case "upcoming":
      return { source: Icon.Calendar, tintColor: Color.SecondaryText };
    case "pending":
    default:
      return { source: Icon.Circle, tintColor: Color.PrimaryText };
  }
}

export function habitStateGlyph(state: HabitDayState): string {
  switch (state) {
    case "done":
      return "●";
    case "tiny":
      return "◐";
    case "partial":
      return "◔";
    case "skipped":
      return "→";
    case "missed":
      return "×";
    case "rest":
      return "·";
    case "pending":
      return "○";
    case "upcoming":
      return " ";
  }
}

export function formatWorkspaceTitle(
  viewTitle: string,
  workspaceName: string | undefined,
  isAll = false,
): string {
  if (isAll) return `${viewTitle} · All Workspaces`;
  if (!workspaceName) return viewTitle;
  return `${viewTitle} · ${workspaceName}`;
}
