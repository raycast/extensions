/**
 * Root Search runs widgets on its own schedule, including in Settings.
 * Reads never prompt or mutate data. Only callbacks in an ActionPanel write
 * widget preferences, open commands or present a confirmation.
 */
import {
  Alert,
  confirmAlert,
  environment,
  launchCommand,
  LaunchType,
  LocalStorage,
} from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import {
  installedApplications,
  type InstalledApplications,
} from "./applications.ts";
import { loadGroups } from "./groups.ts";
import { readKeepList } from "./keep-list.ts";
import {
  listNotificationSources,
  listingProblem,
  type NotificationSource,
} from "./lib/engine.ts";
import { identifierKey, normalizeIdentifiers } from "./lib/identifiers.ts";
import { withNotificationLock } from "./lib/lock.ts";
import {
  changeWidgetSettings,
  InvalidWidgetSettings,
  parseWidgetSettings,
  visibleSources,
  widgetTotals,
  type WidgetEdit,
  type WidgetSettings,
  type WidgetSource,
  type WidgetTotals,
} from "./lib/widget-settings.ts";
import type { AppGroup } from "./lib/groups.ts";

const KEY = "bellhop-widget-v1";

/** One pin-menu choice. Distinguish identically named apps by their exact identifiers. */
export interface WidgetApp {
  id: string;
  label: string;
  path?: string;
  pinned: boolean;
  hidden: boolean;
}

/**
 * A read-only snapshot and its display controls. Rows and totals use the same filtered
 * scope.
 */
export interface WidgetData {
  config: WidgetSettings;
  rows: WidgetSource[];
  totals: WidgetTotals;
  choices: WidgetApp[];
  groups: AppGroup[];
  missingGroup: boolean;
  nextExpiry: number;
}

/**
 * Short error copy safe to display automatically. Recovery is available only through a
 * user action.
 */
export interface WidgetIssue {
  title: string;
  subtitle: string;
  invalidFilter?: boolean;
  permission?: boolean;
}
/** Never publish stale sender rows alongside an error or an invalid privacy filter. */
type Snapshot =
  | { data: WidgetData; issue?: never }
  | { data?: never; issue: WidgetIssue };

/** Never reinterpret damaged or unavailable settings as permission to show all apps. */
export async function widgetSettings(): Promise<WidgetSettings> {
  return parseWidgetSettings(await LocalStorage.getItem<string>(KEY));
}

/**
 * Re-read under the same lock as commands. A delayed action can edit one
 * identifier without replacing a newer pin list or changing keep rules.
 */
export async function editWidget(
  edits: WidgetEdit[],
  refresh: () => Promise<unknown>,
): Promise<void> {
  await withNotificationLock(environment.supportPath, async () => {
    const config = edits.reduce(changeWidgetSettings, await widgetSettings());
    await LocalStorage.setItem(KEY, JSON.stringify(config));
  });
  await refresh();
}

/** Repair only a still-invalid widget value, never a transient storage failure. */
export async function resetWidget(
  refresh: () => Promise<unknown>,
): Promise<void> {
  if (
    !(await confirmAlert({
      title: "Reset widget display settings?",
      message:
        "Removes widget pins, hidden apps and filters. Notifications and app protection are unchanged.",
      primaryAction: {
        title: "Reset Widget",
        style: Alert.ActionStyle.Destructive,
      },
    }))
  )
    return;
  await withNotificationLock(environment.supportPath, async () => {
    try {
      await widgetSettings();
    } catch (error) {
      if (error instanceof InvalidWidgetSettings) {
        await LocalStorage.removeItem(KEY);
        return;
      }
      throw error;
    }
  });
  await refresh();
}

/** The widget's searchable action menu includes inactive and uninstalled pins. */
function appChoices(
  config: WidgetSettings,
  sources: NotificationSource[],
  installed: InstalledApplications,
): WidgetApp[] {
  const pins = new Set(config.pins.map(identifierKey));
  const hidden = new Set(config.hidden.map(identifierKey));
  const known = normalizeIdentifiers([
    ...config.pins,
    ...config.hidden,
    ...sources.map((s) => s.identifier),
    ...[...installed.values()].map((app) => app.bundleId),
  ]);
  const result = known.map((id) => {
    const key = identifierKey(id);
    const app = installed.get(key);
    return {
      id,
      label: app?.name ?? id,
      path: app?.path,
      pinned: pins.has(key),
      hidden: hidden.has(key),
    };
  });
  const used = new Set<string>(),
    duplicates = new Set<string>();
  for (const app of result) {
    if (used.has(app.label)) duplicates.add(app.label);
    used.add(app.label);
  }
  for (const app of result)
    if (duplicates.has(app.label)) app.label += " · " + app.id;
  return result.sort((a, b) => a.label.localeCompare(b.label));
}

/** Use read-only SQLite and archive metadata even for a hidden preview. */
export async function loadWidget(
  scope: "list" | "follow" | "pinned" | "all",
): Promise<Snapshot> {
  try {
    const [saved, listing, rules, installed, book] = await Promise.all([
      widgetSettings(),
      listNotificationSources(),
      readKeepList(),
      scope === "list" ? installedApplications() : new Map(),
      loadGroups().catch(() => undefined),
    ]);
    const issue = listingProblem(listing);
    if (issue)
      return {
        issue: {
          title:
            issue.outcome === "permission"
              ? "Full Disk Access needed"
              : "Notifications unavailable",
          subtitle: "Open Bellhop diagnostics",
          permission: issue.outcome === "permission",
        },
      };
    const config =
      scope === "list" || scope === "follow"
        ? saved
        : { ...saved, scope, groupId: undefined };
    const groups = book?.groups ?? [];
    const missingGroup =
      config.scope === "group" && !groups.some((g) => g.id === config.groupId);
    const rows = visibleSources(
      listing.sources,
      rules,
      groups,
      installed,
      config,
    );
    return {
      data: {
        config,
        rows,
        totals: widgetTotals(rows),
        choices:
          scope === "list"
            ? appChoices(config, listing.sources, installed)
            : [],
        groups,
        missingGroup,
        nextExpiry: Math.min(...rules.map((rule) => rule.until ?? Infinity)),
      },
    };
  } catch (error) {
    return {
      issue:
        error instanceof InvalidWidgetSettings
          ? {
              title: "Check widget settings",
              subtitle: "Reset from Actions",
              invalidFilter: true,
            }
          : {
              title: "Bellhop unavailable",
              subtitle: "Refresh or open diagnostics",
            },
    };
  }
}

/** Visible cards refresh on a bounded timer and on the next rule expiry. No background daemon. */
export function useWidgetData(
  scope: Parameters<typeof loadWidget>[0],
  frequency: string,
): {
  data?: WidgetData;
  issue?: WidgetIssue;
  isLoading: boolean;
  refresh: () => Promise<unknown>;
} {
  const { data, isLoading, revalidate } = usePromise(loadWidget, [scope], {
    onError: () => {},
  });
  const expiry = data?.data?.nextExpiry ?? Infinity;
  useEffect(() => {
    if (isLoading) return;
    const interval =
      frequency === "manual"
        ? Infinity
        : frequency === "60"
          ? 60_000
          : frequency === "30"
            ? 30_000
            : 15_000;
    const delay = Math.min(interval, Math.max(0, expiry - Date.now() + 100));
    if (!Number.isFinite(delay)) return;
    const timer = setTimeout(() => void revalidate(), delay);
    return () => clearTimeout(timer);
  }, [frequency, expiry, data, isLoading, revalidate]);
  return {
    data: data?.data,
    issue: data?.issue,
    isLoading,
    refresh: revalidate,
  };
}

/** Widget callbacks can navigate to views, never launch a clearing command. */
export function showView(
  name:
    | "clear-notifications-by-app"
    | "notification-diagnostics"
    | "notification-statistics"
    | "notification-groups",
  identifier?: string,
): Promise<void> {
  return launchCommand({
    name,
    type: LaunchType.UserInitiated,
    context: identifier ? { focusIdentifier: identifier } : undefined,
  });
}
