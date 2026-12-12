import {
  Alert,
  Cache,
  confirmAlert,
  LocalStorage,
  environment,
  getFrontmostApplication,
  getPreferenceValues,
  showHUD,
  showToast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import path from "node:path";
import { applicationNames } from "./applications.ts";
import { succeeded, toastOptions } from "./feedback.ts";
import { loadGroups } from "./groups.ts";
import { groupScope, type GroupReview } from "./lib/groups.ts";
import { readKeepList } from "./keep-list.ts";
import { panelContent } from "./lib/breakdown.ts";
import {
  clearedApps,
  clearNotifications,
  summarize,
  type ClearedApp,
  type ClearReport,
  type Summary,
} from "./lib/engine.ts";
import type { FinishPanel } from "./lib/panel.ts";
import { beginProgress, closeOptions, showDetailed } from "./summary-panel.ts";
import { canReuseRefresh } from "./lib/services.ts";
import { withNotificationLock } from "./lib/lock.ts";
import { frontmostIdentifier } from "./lib/rules.ts";
import { recordStatistics } from "./statistics.ts";

/**
 * Presentation-safe result containing counts, outcomes and optional warnings. No
 * notification bodies are loaded.
 */
export type ClearResult = Summary & { apps: ClearedApp[]; kept?: number };
/**
 * The command selected by Raycast. The interactive picker and group review supply
 * narrower identifiers separately.
 */
export type Target =
  | "all"
  | "current"
  | "except-current"
  | "older"
  | "favorite";

/** Scope-specific details for a clear that normally asks for confirmation. */
export interface ClearConfirmation {
  title: string;
  message: string;
  action:
    | "Clear Notifications"
    | "Clear Selected"
    | "Clear All"
    | "Clear Group";
}

/**
 * Options supplied by the entry points. An explicit empty selection must remain empty,
 * never mean all apps.
 */
interface Request {
  only?: string[];
  review?: GroupReview;
  confirmation?: ClearConfirmation;
  target?: Target;
  onRefresh?: (snapshot: ClearReport) => void;
  onStart?: () => void | Promise<void>;
}

const CONSENT_KEY = "clear-disclosure-v1";

/**
 * Require the versioned disclosure even when Always Clear is enabled. Only
 * an explicit opt-in skips later list prompts. Keep that preference separate
 * from consent so switching it off restores confirmations immediately.
 * Cancellation and storage errors stop before progress, locking or mutation.
 */
async function authorizeClear(
  alwaysClear: boolean,
  confirmation?: ClearConfirmation,
): Promise<boolean> {
  const first = (await LocalStorage.getItem<boolean>(CONSENT_KEY)) !== true;
  if (!first && (alwaysClear || !confirmation)) return true;
  const disclosure =
    "Bellhop edits macOS notification stores and restarts notification services. Raycast needs Full Disk Access.";
  const behavior = alwaysClear
    ? "Always Clear is on. Future notification clears run without asking, including direct clears of protected apps."
    : "Future hotkey clears skip this setup prompt.";
  if (
    await confirmAlert({
      title: confirmation?.title ?? "Allow Bellhop to clear notifications?",
      message: [
        first ? disclosure : undefined,
        first ? behavior : undefined,
        "Dismissals cannot be undone.",
        confirmation?.message,
      ]
        .filter(Boolean)
        .join("\n\n"),
      primaryAction: {
        title: !first && confirmation ? confirmation.action : "Allow and Clear",
        style: Alert.ActionStyle.Destructive,
      },
    })
  ) {
    if (first) await LocalStorage.setItem(CONSENT_KEY, true);
    return true;
  }
  return false;
}

const LAST_REFRESH = "completed-refresh";
/**
 * Reuse only a recent, successful full refresh. A broken or missing cache triggers a
 * conservative full refresh.
 */
function justRefreshed(): boolean {
  try {
    return canReuseRefresh(new Cache().get(LAST_REFRESH), Date.now());
  } catch {
    return false;
  }
}

/**
 * Keep the count of protected records distinct from unrelated records left by a targeted
 * clear.
 */
function clearResult(report: ClearReport): ClearResult {
  return {
    ...summarize(report),
    apps: clearedApps(report),
    kept:
      report.scope === "keep" && report.database.status === "ok"
        ? report.database.remaining
        : undefined,
  };
}

/** Serialize clearing, keep-list edits and aggregate updates across Raycast processes. */
export async function runClearNotifications(
  {
    only,
    target = "all",
    onRefresh,
    onStart,
    review,
    confirmation,
  }: Request = {},
  started = performance.now(),
): Promise<ClearResult> {
  const prefs = getPreferenceValues<Preferences>();
  const current =
    target === "current" || target === "except-current"
      ? frontmostIdentifier((await getFrontmostApplication()).bundleId)
      : undefined;
  const hours = Number(prefs.age ?? "24");
  if (target === "older" && ![1, 24, 168].includes(hours))
    throw new Error("Choose a valid age in extension preferences.");
  if (!(await authorizeClear(prefs.alwaysClear === true, confirmation)))
    return { outcome: "cancelled", title: "Clear cancelled", apps: [] };
  await onStart?.();
  return withNotificationLock(environment.supportPath, async () => {
    let selected = target === "current" && current ? [current] : only;
    if (target === "favorite" || review) {
      selected = groupScope(await loadGroups(), await readKeepList(), review);
      if (!selected.length)
        return {
          outcome: "empty",
          title: "No unprotected apps to clear",
          apps: [],
        };
    }
    const keep = selected
      ? []
      : (await readKeepList()).map((rule) => rule.identifier);
    if (target === "except-current" && current) keep.push(current);
    const report = await clearNotifications({
      keep,
      only: selected,
      before: target === "older" ? Date.now() - hours * 3_600_000 : undefined,
      recentRefresh: !prefs.alwaysRefresh && justRefreshed(),
      onRefresh,
      backupDir: prefs.archiveBackups
        ? path.join(environment.supportPath, "backups")
        : undefined,
    });
    const result = clearResult(report);
    if (report.services.status === "ran") {
      try {
        const cache = new Cache();
        if (!report.services.refreshed) cache.remove(LAST_REFRESH);
        else if (report.services.mode === "full")
          cache.set(LAST_REFRESH, String(Date.now()));
      } catch {
        /* Next run will refresh again if the cache is unavailable. */
      }
    }
    if (
      prefs.statistics !== false &&
      (succeeded(result) || result.apps.length)
    ) {
      try {
        await recordStatistics(
          result.apps,
          report,
          started,
          !succeeded(result) || Boolean(result.message),
        );
      } catch {
        result.message = [
          result.message,
          "Statistics could not be saved. Check Notification Statistics.",
        ]
          .filter(Boolean)
          .join(" ");
      }
    }
    if (environment.isDevelopment)
      console.log(
        JSON.stringify({
          target: report.scope,
          outcome: result.outcome,
          engineMs: report.durationMs,
          ...report.timings,
          refresh:
            report.services.status === "ran" ? report.services.mode : "skipped",
          serviceMs:
            report.services.status === "ran"
              ? report.services.steps.map((step) => step.durationMs)
              : [],
          commandMs: Math.round(performance.now() - started),
        }),
      );
    return result;
  });
}

/**
 * Coordinate the no-view command, delayed progress and final feedback. Presentation
 * failures never retry the mutation.
 */
export async function clearWithFeedback(target: Target): Promise<void> {
  const started = performance.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let finish: FinishPanel | undefined;
  try {
    const { feedback = "detailed" } = getPreferenceValues<Preferences>();
    const detailed = feedback === "detailed" || feedback === "private";
    let stores: ClearResult | undefined;
    let names = new Map<string, string>();
    /**
     * Defer progress until after confirmation. A slow service can show verified store
     * counts while the UI is still refreshing.
     */
    function startFeedback(): void {
      if (!detailed) return;
      // Avoid flashing a spinner on fast clears. When macOS is slow, the
      // verified counts can already be shown, with no claim of UI success.
      timer = setTimeout(() => {
        const committed = stores && succeeded(stores);
        const pending =
          stores && committed
            ? panelContent(stores, names)
            : { title: "Clearing notifications…", rows: [] };
        finish = beginProgress({
          ...pending,
          subtitle: committed ? "Refreshing Notification Center…" : undefined,
        });
      }, 220);
    }
    const [summary] = await Promise.all([
      runClearNotifications(
        {
          target,
          onStart: startFeedback,
          onRefresh: (report) => {
            stores = clearResult(report);
          },
        },
        started,
      ),
      feedback === "detailed"
        ? applicationNames().then((result) => {
            names = result;
          })
        : undefined,
    ]);
    clearTimeout(timer);
    if (summary.outcome === "cancelled") return;
    if (succeeded(summary) && detailed) {
      await showDetailed(panelContent(summary, names), finish);
    } else if (!succeeded(summary) || summary.message) {
      await finish?.();
      await showToast(toastOptions(summary));
    } else if (feedback !== "silent") {
      await showHUD(summary.title, closeOptions);
    }
    if (environment.isDevelopment)
      console.log(
        JSON.stringify({ feedbackMs: Math.round(performance.now() - started) }),
      );
  } catch (error) {
    clearTimeout(timer);
    await finish?.();
    await showFailureToast(error, {
      title:
        error instanceof Error
          ? error.message
          : "Could not clear notifications",
    });
  }
}

/** Default hotkey entry point. Apply saved protection and the configured feedback mode. */
export default async function Command(): Promise<void> {
  await clearWithFeedback("all");
}
