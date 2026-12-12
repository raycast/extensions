import { homedir } from "node:os";
import {
  clearDatabase,
  openStore,
  listDatabaseApps,
  type DatabaseListing,
  type DatabaseOptions,
  type DatabaseOutcome,
} from "./database.ts";
import { run, type Runner } from "./exec.ts";
import { identifierKey, resolveScope, type AppScope } from "./identifiers.ts";
import {
  prepareArchives,
  applyArchives,
  listRemoteSources,
  type RemoteListing,
  type RemoteOutcome,
} from "./remote-store.ts";
import {
  refreshNotificationServices,
  type ServicesOutcome,
} from "./services.ts";

/**
 * Inject store locations and subprocesses for repeatable tests. Production uses the
 * current user’s home.
 */
export type EngineOptions = {
  /** Home folder that holds the notification stores. Defaults to the user's. */
  home?: string;
  runner?: Runner;
  sqlite3Path?: string;
  busyTimeoutMs?: number;
  resolveLegacyDirectory?: () => Promise<string | null>;
};

/**
 * An explicit target takes precedence over saved protections. A cutoff restricts the
 * eligible set further.
 */
export type ClearOptions = EngineOptions & {
  /** Apps whose notifications are left alone. Ignored when `only` is given. */
  keep?: Iterable<unknown> | null;
  /** Clear these apps and nothing else. */
  only?: Iterable<unknown> | null;
  /** Where delivered archives are copied before they are emptied. */
  backupDir?: string;
  /** Set to false to leave the Notification Center agents running. */
  refreshServices?: boolean;
  /** Reuse warm background agents, but still invalidate changed UI state. */
  recentRefresh?: boolean;
  /** Runs after confirmed store writes and before the first refresh command. */
  onRefresh?: (snapshot: ClearReport) => void;
  /** UNIX milliseconds. Only whole apps strictly older than this are eligible. */
  before?: number;
  uid?: number;
  now?: () => Date;
};

/**
 * The independent outcomes of the SQL statement, archive replacements and optional
 * refresh, with elapsed milliseconds.
 */
export type ClearReport = {
  /** Whether the run covered every app, named apps only, or all but the kept apps. */
  scope: AppScope["mode"] | "older";
  database: DatabaseOutcome | { status: "skipped" };
  remote: RemoteOutcome;
  services: ServicesOutcome;
  timings: { preflightMs: number; databaseMs: number; archivesMs: number };
  durationMs: number;
};

/**
 * A merged sender from either store. Archive presence is evidence of delivery but cannot
 * supply a count.
 */
export type NotificationSource = {
  /** Empty for notifications the store cannot attribute to an app. */
  identifier: string;
  notifications: number;
  latest?: number;
  /** True when the app also has a non-empty delivered archive. */
  hasDeliveredArchive: boolean;
};

/**
 * One affected sender, sorted and combined across stores without counting the same app
 * twice.
 */
export type ClearedApp = {
  /** Empty for notifications the store cannot attribute to an app. */
  identifier: string;
  /** Zero when only a delivered archive was emptied: it carries no count. */
  notifications: number;
};

/**
 * Preserve both underlying results so callers can report partial reads alongside the
 * available rows.
 */
export type SourceListing = {
  database: DatabaseListing;
  remote: RemoteListing;
  sources: NotificationSource[];
};

/**
 * A user-facing outcome with a standalone title. The optional detail can be a warning on
 * an otherwise successful clear.
 */
export type Summary = {
  outcome:
    | "cancelled"
    | "cleared"
    | "empty"
    | "permission"
    | "busy"
    | "unsupported"
    | "failed";
  title: string;
  message?: string;
};

// Titles stand on their own: when the Raycast window is closed a toast is
// shown as a HUD, which has room for the title only.
const PERMISSION_TITLE =
  "Raycast needs Full Disk Access to clear notifications";
const FULL_DISK_ACCESS_HINT =
  "Turn it on under System Settings → Privacy & Security → Full Disk Access, then run this again.";
const BUSY_TITLE = "Notification database is busy, try again shortly";
const NO_STORES_HINT =
  "This version of macOS keeps notifications somewhere this extension does not know about.";

/**
 * Clears both private notification stores, then refreshes Notification
 * Center. Never throws for an expected condition: missing stores, missing
 * permission, and a busy database are all described by the report.
 */
export async function clearNotifications(
  options: ClearOptions = {},
): Promise<ClearReport> {
  const startedAt = performance.now();
  const runner = options.runner ?? run;
  const home = options.home ?? homedir();
  const scope = resolveScope(options);

  const db = databaseOptions(options, home, runner);
  const remoteOptions = {
    home,
    backupDir: options.backupDir,
    now: options.now,
  };
  const [opened, archives] = await Promise.all([
    openStore(db).catch((error) => ({
      status: "failed" as const,
      path: home,
      reason: errorMessage(error),
    })),
    prepareArchives(remoteOptions, scope, options.before !== undefined).catch(
      (error) => ({
        status: "failed" as const,
        path: home,
        reason: errorMessage(error),
      }),
    ),
  ]);
  const preparedAt = performance.now();
  const canProceed =
    archives.status === "absent" ||
    (archives.status === "ready" && !archives.untouched.failures.length);
  const age =
    options.before === undefined
      ? undefined
      : {
          before: options.before,
          archived: archives.status === "ready" ? archives.sources : [],
        };
  let database: ClearReport["database"];
  if (opened.status === "found") {
    database = canProceed
      ? await clearDatabase(db, opened, scope, age).catch(
          (error): DatabaseOutcome => ({
            status: "failed",
            path: home,
            reason: errorMessage(error),
          }),
        )
      : { status: "skipped" };
  } else if (age && opened.status === "absent") {
    database = {
      status: "unsupported",
      path: home,
      reason: "The notification database is required to check delivery dates.",
    };
  } else database = opened;

  const committedAt = performance.now();
  // Only replace archives after SQLite confirms its atomic statement succeeded.
  const proceed =
    canProceed && (database.status === "ok" || database.status === "absent");
  const remote =
    archives.status !== "ready"
      ? archives
      : !proceed || age
        ? archives.untouched
        : await applyArchives(archives, remoteOptions).catch(
            (error): RemoteOutcome => ({
              status: "failed",
              path: home,
              reason: errorMessage(error),
            }),
          );

  const storedAt = performance.now();
  // A fresh delivery must always invalidate the visible list.
  const changed =
    (database.status === "ok" &&
      (database.notifications > 0 || database.listRows > 0)) ||
    (remote.status === "ok" && remote.cleared.length > 0);
  const uid = options.uid ?? process.getuid?.();
  const reachedStore = database.status === "ok" || remote.status === "ok";
  const refresh =
    proceed &&
    reachedStore &&
    (changed || (!options.recentRefresh && !age && scope.mode !== "only"));
  const stores: ClearReport = {
    scope: age ? "older" : scope.mode,
    database,
    remote,
    services: { status: "skipped" },
    timings: {
      preflightMs: Math.round(preparedAt - startedAt),
      databaseMs: Math.round(committedAt - preparedAt),
      archivesMs: Math.round(storedAt - committedAt),
    },
    durationMs: Math.round(storedAt - startedAt),
  };
  if (!refresh || options.refreshServices === false || uid === undefined)
    return stores;
  options.onRefresh?.(stores);
  const services = await refreshNotificationServices({
    runner,
    uid,
    mode: options.recentRefresh ? "interface" : "full",
  });
  return {
    ...stores,
    services,
    durationMs: Math.round(performance.now() - startedAt),
  };
}

/** Lists apps that currently have notifications, without changing anything. */
export async function listNotificationSources(
  options: EngineOptions = {},
): Promise<SourceListing> {
  const runner = options.runner ?? run;
  const home = options.home ?? homedir();

  const [database, remote] = await Promise.all([
    listDatabaseApps(databaseOptions(options, home, runner)).catch(
      (error): DatabaseListing => ({
        status: "failed",
        path: home,
        reason: errorMessage(error),
      }),
    ),
    listRemoteSources({ home }).catch(
      (error): RemoteListing => ({
        status: "failed",
        path: home,
        reason: errorMessage(error),
      }),
    ),
  ]);

  const byKey = new Map<string, NotificationSource>();
  if (database.status === "ok") {
    for (const app of database.apps) {
      // Several unattributed senders share the empty identifier: add them up.
      const existing = byKey.get(identifierKey(app.identifier));
      if (existing) {
        existing.notifications += app.notifications;
        existing.latest =
          Math.max(existing.latest ?? 0, app.latest ?? 0) || undefined;
      } else {
        byKey.set(identifierKey(app.identifier), {
          ...app,
          hasDeliveredArchive: false,
        });
      }
    }
  }
  if (remote.status === "ok") {
    for (const identifier of remote.sources) {
      const existing = byKey.get(identifierKey(identifier));
      if (existing) existing.hasDeliveredArchive = true;
      else
        byKey.set(identifierKey(identifier), {
          identifier,
          notifications: 0,
          hasDeliveredArchive: true,
        });
    }
  }

  const sources = [...byKey.values()].sort(
    (left, right) =>
      right.notifications - left.notifications ||
      left.identifier.localeCompare(right.identifier),
  );
  return { database, remote, sources };
}

/** Turns a report into the one line (and optional detail) shown to the user. */
export function summarize(report: ClearReport): Summary {
  const { database, remote, services } = report;
  const notifications = database.status === "ok" ? database.notifications : 0;
  const remaining = database.status === "ok" ? database.remaining : 0;
  const listRows = database.status === "ok" ? database.listRows : 0;
  const archives = remote.status === "ok" ? remote.cleared : [];
  const remoteFailures = remote.status === "ok" ? remote.failures : [];

  const cleared = describeCleared(report, notifications, archives, listRows);
  const partial = cleared ? `${cleared}, but not everything.` : undefined;

  if (
    database.status === "denied" ||
    remote.status === "denied" ||
    remoteFailures.some((failure) => failure.denied)
  ) {
    return {
      outcome: "permission",
      title: PERMISSION_TITLE,
      message: `${partial ? `${partial} ` : ""}${FULL_DISK_ACCESS_HINT}`,
    };
  }

  if (database.status === "busy") {
    return { outcome: "busy", title: BUSY_TITLE, message: partial };
  }

  const failure =
    (database.status === "failed" || database.status === "unsupported"
      ? database.reason
      : undefined) ??
    (remote.status === "failed" ? remote.reason : undefined) ??
    remoteFailures[0]?.reason;
  if (failure) {
    return {
      outcome: database.status === "unsupported" ? "unsupported" : "failed",
      title: "Could not clear notifications",
      message: `${partial ? `${partial} ` : ""}${failure}`,
    };
  }

  if (database.status === "absent" && remote.status === "absent") {
    return {
      outcome: "unsupported",
      title: "No notification stores found",
      message: NO_STORES_HINT,
    };
  }

  // "Kept" only means something when a keep list was in force.
  const keptSuffix =
    report.scope === "keep" && remaining > 0 ? ` · kept ${remaining}` : "";
  const warning =
    services.status === "ran" && !services.refreshed
      ? services.steps.some((step) => step.ok)
        ? "Notification Center refreshed only partially"
        : "Notification Center could not be refreshed"
      : undefined;
  const message =
    [
      warning
        ? "Some notifications may remain visible. Check Notification Diagnostics."
        : undefined,
      remote.status === "ok" && remote.backupFailures > 0
        ? "One or more requested archive backups could not be saved."
        : undefined,
    ]
      .filter(Boolean)
      .join(" ") || undefined;
  const headline = (title: string) =>
    warning ? title + " · " + warning : title;

  if (!cleared)
    return {
      outcome: "empty",
      title: headline(
        report.scope === "older"
          ? "No eligible old notifications"
          : `No notifications to clear${keptSuffix}`,
      ),
      message,
    };
  return {
    outcome: "cleared",
    title: headline(`${cleared}${keptSuffix}`),
    message,
  };
}

/** The apps a run cleared, busiest first, each with how many notifications it lost. */
export function clearedApps(report: ClearReport): ClearedApp[] {
  const byKey = new Map<string, ClearedApp>();
  if (report.database.status === "ok") {
    for (const app of report.database.apps) {
      // Several unattributed senders share the empty identifier: add them up.
      const existing = byKey.get(identifierKey(app.identifier));
      if (existing) existing.notifications += app.notifications;
      else
        byKey.set(identifierKey(app.identifier), {
          identifier: app.identifier,
          notifications: app.notifications,
        });
    }
  }
  if (report.remote.status === "ok") {
    for (const identifier of report.remote.cleared) {
      if (!byKey.has(identifierKey(identifier)))
        byKey.set(identifierKey(identifier), { identifier, notifications: 0 });
    }
  }
  return [...byKey.values()].sort(
    (left, right) =>
      right.notifications - left.notifications ||
      left.identifier.localeCompare(right.identifier),
  );
}

/** Explains why the stores could not be listed, or returns nothing when they could. */
export function listingProblem(listing: SourceListing): Summary | undefined {
  const { database, remote } = listing;
  const unreadable = remote.status === "ok" ? remote.failures : [];

  if (
    database.status === "denied" ||
    remote.status === "denied" ||
    unreadable.some((failure) => failure.denied)
  ) {
    return {
      outcome: "permission",
      title: PERMISSION_TITLE,
      message: FULL_DISK_ACCESS_HINT,
    };
  }
  if (database.status === "absent" && remote.status === "absent") {
    return {
      outcome: "unsupported",
      title: "No notification stores found",
      message: NO_STORES_HINT,
    };
  }
  if (database.status === "busy") {
    return { outcome: "busy", title: BUSY_TITLE };
  }

  const reason =
    (database.status === "failed" || database.status === "unsupported"
      ? database.reason
      : undefined) ??
    (remote.status === "failed" ? remote.reason : undefined) ??
    unreadable[0]?.reason;
  if (reason) {
    return {
      outcome: database.status === "unsupported" ? "unsupported" : "failed",
      title: "Could not read every notification store",
      message: reason,
    };
  }
  return undefined;
}

/**
 * Choose wording that distinguishes counted rows, uncounted archives and
 * bookkeeping-only changes.
 */
function describeCleared(
  report: ClearReport,
  notifications: number,
  archives: string[],
  listRows: number,
): string | undefined {
  const apps = clearedApps(report).length;

  if (notifications > 0) {
    const from = apps > 1 ? ` from ${apps} apps` : "";
    return `Cleared ${notifications} ${notifications === 1 ? "notification" : "notifications"}${from}`;
  }
  if (archives.length > 0) {
    return `Cleared notifications from ${apps} ${apps === 1 ? "app" : "apps"}`;
  }
  return listRows > 0 ? "Cleared notifications" : undefined;
}

/** Forward the same filesystem and subprocess dependencies to listing and clearing. */
function databaseOptions(
  options: EngineOptions,
  home: string,
  runner: Runner,
): DatabaseOptions {
  return {
    home,
    runner,
    sqlite3Path: options.sqlite3Path,
    busyTimeoutMs: options.busyTimeoutMs,
    resolveLegacyDirectory: options.resolveLegacyDirectory,
  };
}

/**
 * Preserve an exception’s message while mapping an unexpected store failure into the
 * report.
 */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
