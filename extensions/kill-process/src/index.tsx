import {
  Action,
  ActionPanel,
  Alert,
  Cache,
  clearSearchBar,
  closeMainWindow,
  Color,
  confirmAlert,
  environment,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  LocalStorage,
  open,
  popToRoot,
  showToast,
  Toast,
} from "@raycast/api";
import { uptime } from "os";
import { useEffect, useMemo, useRef, useState } from "react";
import useInterval from "./hooks/use-interval";
import { Process } from "./types";
import { formatCpu, formatMemory, formatMemoryDetailed, formatUptime } from "./utils/format";
import { getFileIcon, getPlatformSpecificErrorHelp, hasRestartLaunchPath, isWindows } from "./utils/platform";
import { groupRelatedProcesses } from "./utils/process-grouping";
import {
  DisabledService,
  matchesDisabledService,
  MAX_SHOWN_DISABLED_SERVICES,
  parseDisabledServices,
  reconcileDisabledServices,
  recordDisabledService,
  removeDisabledService,
} from "./utils/disabled-services";
import { isCriticalProcess, KillResult, KillTarget } from "./utils/kill";
import { parseCachedProcesses, serializeProcesses } from "./utils/process-cache";
import { isSortBy, PAGE_SIZE, selectProcesses, SortBy, splitNotResponding, takePage } from "./utils/process-list";
import { shouldRefreshProcesses } from "./utils/refresh";
import { ignoreRequestTimeouts } from "./utils/render-timeout";
import {
  controlService,
  findOwningService,
  getAncestry,
  getServiceControl,
  hashServicePath,
  readServiceStatuses,
  ServiceAction,
  ServiceStartMode,
  WindowsService,
} from "./utils/windows-services";
import {
  fetchRunningProcesses,
  getEndedChildProcessIds,
  getKillTargets,
  killProcess as killSelectedProcess,
  killProcessesByName,
  killTargetsAsAdministrator,
  restartProcess as restartSelectedProcess,
} from "./utils/process";

ignoreRequestTimeouts();

const APP_GROUPING_STORAGE_KEY = "kill-process.app-grouping-enabled";
const DISABLED_SERVICES_STORAGE_KEY = "kill-process.disabled-services";
const SORT_BY_DROPDOWN_ID = "kill-process.sort-by";
const DEFAULT_SORT_BY: SortBy = "cpu";
const DEFAULT_APP_GROUPING_ENABLED = true;

const parseBooleanLike = (value: LocalStorage.Value | undefined): boolean | null => {
  if (value == null) {
    return null;
  }
  if (value === true || value === "true" || value === 1 || value === "1") {
    return true;
  }
  if (value === false || value === "false" || value === 0 || value === "0") {
    return false;
  }
  return null;
};

/**
 * Windows only: reading the process table takes a second or more there, so the list from
 * last time is shown while the first read is under way. macOS answers in a few milliseconds.
 */
const processCache = openProcessCache();
const PROCESS_CACHE_KEY = "processes";
const PROCESS_CACHE_INTERVAL_MS = 10_000;

/** `new Cache()` throws when its directory is missing; the command must still open then. */
function openProcessCache(): Cache | undefined {
  if (!isWindows) {
    return undefined;
  }
  try {
    return new Cache();
  } catch {
    return undefined;
  }
}

function readCachedProcesses(): Process[] {
  try {
    return parseCachedProcesses(processCache?.get(PROCESS_CACHE_KEY));
  } catch {
    return [];
  }
}

const CRITICAL_PROCESS_WARNING = isWindows
  ? "Windows depends on this process. Ending it can crash the system or sign you out, and unsaved work will be lost."
  : "macOS depends on this process. Ending it can crash the system or log you out, and unsaved work will be lost.";

/** How the messages name what is done to a service. */
/** How long a finished kill waits to learn whether a service started the process. */
const SERVICE_LOOKUP_TIMEOUT_MS = 4000;
/** A service as the actions need it; `startMode` is the mode to restore when enabling. */
type ServiceSubject = { name: string; displayName: string; startMode: ServiceStartMode; pathHash?: string };
/** Why nothing was changed, in the user's words. */
const SERVICE_REFUSALS = {
  gone: "The service no longer exists.",
  changed: "It is no longer the service that was confirmed, or no longer one that can be changed from here.",
  "needed-by-others": "Other running services depend on it.",
  "already-enabled": "It was enabled again by other means.",
} as const;
const SERVICE_VERBS: Record<ServiceAction, { now: string; ing: string; done: string }> = {
  stop: { now: "Stop", ing: "Stopping", done: "Stopped" },
  disable: { now: "Disable", ing: "Disabling", done: "Disabled" },
  enable: { now: "Enable", ing: "Enabling", done: "Enabled" },
};

/** One kill the user asked for: a process, a grouped app, or every process with a name. */
type KillJob = {
  /** What the messages call it, e.g. `Safari` or `All "node" Processes`. */
  subject: string;
  isPlural: boolean;
  kill: (force: boolean) => Promise<KillResult>;
  /** Takes the rows of the killed processes out of the list. */
  removeRows: () => void;
  /**
   * Windows: the process whose row this is, when a service started it. The lookup of that
   * service runs alongside the kill, and if it is still running afterwards the user is told
   * that the process will be back, with the remedy one key away.
   */
  startedByService?: { process: Process; lookup: Promise<WindowsService | undefined> };
};

/**
 * A toast is feedback, not part of the action. When Raycast is too busy to show one the
 * request fails, and the kill the user confirmed must go ahead regardless.
 */
async function showToastSafely(options: Toast.Options): Promise<Toast | undefined> {
  try {
    return await showToast(options);
  } catch {
    return undefined;
  }
}

export default function ProcessList() {
  const canRefreshProcesses = shouldRefreshProcesses(environment.launchType);
  const [fetchResult, setFetchResult] = useState<Process[]>(() => (canRefreshProcesses ? readCachedProcesses() : []));
  // True until the first real list replaces the one from last time. That list is a
  // placeholder: its process ids may belong to other processes by now, so it has no actions.
  const [isShowingCachedList, setIsShowingCachedList] = useState(() => fetchResult.length > 0);
  const isShowingCachedListRef = useRef(isShowingCachedList);
  const lastCachedAt = useRef(0);
  const [fetchError, setFetchError] = useState<string>();
  const [isLoadingProcesses, setIsLoadingProcesses] = useState(canRefreshProcesses);
  const [query, setQuery] = useState<string>("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const preferences = getPreferenceValues<Preferences>();
  const shouldSearchInPaths = preferences.shouldSearchInPaths;
  const shouldSearchInPid = preferences.shouldSearchInPid;
  const shouldPrioritizeAppsWhenFiltering = preferences.shouldPrioritizeAppsWhenFiltering;
  const shouldShowPID = preferences.shouldShowPID;
  const shouldShowPath = preferences.shouldShowPath;
  const refreshDuration = +preferences.refreshDuration;
  const closeWindowAfterKill = preferences.closeWindowAfterKill;
  const clearSearchBarAfterKill = preferences.clearSearchBarAfterKill;
  const goToRootAfterKill = preferences.goToRootAfterKill;
  const skipConfirmation = preferences.skipConfirmation;
  const [sortBy, setSortBy] = useState<SortBy>(DEFAULT_SORT_BY);
  const [isAppGroupingEnabled, setIsAppGroupingEnabled] = useState<boolean>(DEFAULT_APP_GROUPING_ENABLED);
  const isFetchingProcesses = useRef(false);
  // Changes to the stored list of disabled services, one after another.
  const disabledServicesQueue = useRef<Promise<unknown>>(Promise.resolve());
  // Lower-case names of the services acted on since this command opened.
  const servicesChangedHere = useRef(new Set<string>());
  // A ref, not state: moving the selection must not re-send the list.
  const selectedItemId = useRef<string | null>(null);
  const [disabledServices, setDisabledServices] = useState<DisabledService[]>([]);
  // A kill or restart changes the process table. A read that began before it finished shows
  // the table as it was (the killed process included), so its result is dropped and the
  // table is read again.
  const changeCount = useRef(0);
  const isRefreshQueued = useRef(false);

  useEffect(() => {
    const loadAppGrouping = async () => {
      const stored = await LocalStorage.getItem<LocalStorage.Value>(APP_GROUPING_STORAGE_KEY);
      if (typeof stored === "boolean") {
        setIsAppGroupingEnabled(stored);
        return;
      }

      const parsed = parseBooleanLike(stored);
      if (parsed == null) {
        return;
      }

      setIsAppGroupingEnabled(parsed);
      await LocalStorage.setItem(APP_GROUPING_STORAGE_KEY, parsed);
    };

    void loadAppGrouping();
  }, []);

  const readStoredDisabledServices = async (): Promise<DisabledService[]> => {
    const stored = await LocalStorage.getItem<string>(DISABLED_SERVICES_STORAGE_KEY);
    return parseDisabledServices(typeof stored === "string" ? stored : undefined);
  };

  /**
   * Changes the stored record, then the list on screen. It throws when the record cannot be
   * stored: disabling a service relies on that.
   *
   * Changes run one after another, and each reads the record again before it applies its
   * change. So a change is always made to the latest record, never to a copy from before
   * another change, whether that came from a service action or from the cleanup on open.
   */
  const updateDisabledServices = (
    update: (services: DisabledService[]) => DisabledService[],
  ): Promise<DisabledService[]> => {
    const change = disabledServicesQueue.current.then(async () => {
      let next: DisabledService[];
      try {
        const stored = await readStoredDisabledServices();
        next = update(stored);
        if (JSON.stringify(next) !== JSON.stringify(stored)) {
          await LocalStorage.setItem(DISABLED_SERVICES_STORAGE_KEY, JSON.stringify(next));
        }
      } catch {
        throw new Error("The list of disabled services could not be stored, so nothing was changed.");
      }
      // The same list again is not a change, and must not re-send the list to Raycast.
      setDisabledServices((shown) => (JSON.stringify(shown) === JSON.stringify(next) ? shown : next));
      return next;
    });
    disabledServicesQueue.current = change.catch(() => undefined);
    return change;
  };

  useEffect(() => {
    if (!isWindows) {
      return;
    }
    const loadDisabledServices = async () => {
      const stored = await readStoredDisabledServices();
      // The usual case: nothing stored, nothing to ask Windows, and no update of the list.
      if (stored.length === 0) {
        return;
      }
      // Windows has the last word. A service that was removed, or enabled again by other
      // means, is no longer one this extension keeps disabled. Its answer takes a moment, so
      // it is applied to the record as it is then, and not to services acted on meanwhile.
      const statuses = await readServiceStatuses(stored.map((service) => service.name)).catch(() => []);
      await updateDisabledServices((services) =>
        reconcileDisabledServices(services, statuses, servicesChangedHere.current),
      );
    };
    void loadDisabledServices().catch(() => undefined);
  }, []);

  /** Every state update re-sends the list to Raycast, so a refresh updates state once. */
  const loadProcesses = async () => {
    const changesBefore = changeCount.current;
    const processes = await fetchRunningProcesses();
    if (changesBefore !== changeCount.current) {
      isRefreshQueued.current = true;
      return;
    }
    isShowingCachedListRef.current = false;
    setFetchResult(processes);
    setIsShowingCachedList(false);

    if (processCache && Date.now() - lastCachedAt.current >= PROCESS_CACHE_INTERVAL_MS) {
      lastCachedAt.current = Date.now();
      try {
        processCache.set(PROCESS_CACHE_KEY, serializeProcesses(processes));
      } catch {
        // The cache only speeds up the next opening; failing to write it changes nothing now.
      }
    }
  };

  const fetchProcesses = (showErrorToast = false) => {
    if (isFetchingProcesses.current) {
      if (showErrorToast) {
        showToast({ title: "Refresh already in progress", style: Toast.Style.Animated });
      }

      return;
    }

    isFetchingProcesses.current = true;
    loadProcesses()
      .then(() => setFetchError(undefined))
      .catch((err) => {
        console.error("Failed to fetch processes:", err);
        const message = err instanceof Error ? err.message : "Unknown error";
        setFetchError(message);
        if (isShowingCachedListRef.current) {
          // Without a real list the placeholder would stay forever and hide the error.
          isShowingCachedListRef.current = false;
          setFetchResult([]);
          setIsShowingCachedList(false);
        }
        if (showErrorToast) {
          showToast({
            title: "Failed to fetch processes",
            style: Toast.Style.Failure,
            message,
          });
        }
      })
      .finally(() => {
        isFetchingProcesses.current = false;
        setIsLoadingProcesses(false);
        if (isRefreshQueued.current) {
          isRefreshQueued.current = false;
          fetchProcesses();
        }
      });
  };

  /** Call after ending or starting a process. `refresh` also reads the table again right away. */
  const noteProcessTableChanged = (refresh = false) => {
    changeCount.current += 1;
    if (!refresh) {
      return;
    }
    if (isFetchingProcesses.current) {
      isRefreshQueued.current = true;
    } else {
      fetchProcesses();
    }
  };

  useInterval(fetchProcesses, canRefreshProcesses ? refreshDuration : null);

  const groupedProcesses = useMemo(
    () => (isAppGroupingEnabled ? groupRelatedProcesses(fetchResult) : fetchResult),
    [fetchResult, isAppGroupingEnabled],
  );
  const matchingProcesses = useMemo(
    () =>
      selectProcesses(groupedProcesses, {
        query,
        sortBy,
        searchInPaths: shouldSearchInPaths,
        searchInPid: shouldSearchInPid,
        prioritizeApps: shouldPrioritizeAppsWhenFiltering,
      }),
    [groupedProcesses, query, sortBy, shouldSearchInPaths, shouldSearchInPid, shouldPrioritizeAppsWhenFiltering],
  );
  const { notResponding, others } = useMemo(() => splitNotResponding(matchingProcesses), [matchingProcesses]);
  // Creation times and names of the processes behind the rows on screen, grouped ones included.
  const listed = useMemo(
    () => ({
      startedAtById: new Map(fetchResult.map((item) => [item.id, item.startedAt])),
      nameById: new Map(fetchResult.map((item) => [item.id, item.processName])),
      parentById: new Map(fetchResult.map((item) => [item.id, item.pid])),
      pathById: new Map(fetchResult.map((item) => [item.id, item.path])),
    }),
    [fetchResult],
  );
  const page = takePage(others, visibleCount, (item) => String(item.id) === selectedItemId.current);
  // Services this extension disabled stay listed until they are enabled again: once a service
  // is off, there is no process row left to act on.
  const shownDisabledServices = disabledServices
    .filter((service) => matchesDisabledService(service, query))
    .slice(0, MAX_SHOWN_DISABLED_SERVICES);

  const fileIcon = (process: Process) => {
    return getFileIcon(process);
  };

  const handleKillError = (force: boolean) => {
    const errorHelp = getPlatformSpecificErrorHelp("kill", force);
    if (force && errorHelp.helpUrl) {
      confirmAlert({
        title: errorHelp.title,
        message: errorHelp.message,
        primaryAction: {
          title: "Open Help",
          onAction: () => open(errorHelp.helpUrl!),
        },
      });
    } else {
      showToast({
        title: errorHelp.title,
        message: errorHelp.message,
        style: Toast.Style.Failure,
      });
    }
  };

  const handleRestartError = (processName: string, error: unknown) => {
    showToast({
      title: `Failed to Restart ${processName}`,
      message: error instanceof Error ? error.message : "Unknown error",
      style: Toast.Style.Failure,
    });
  };

  const performPostKillActions = () => {
    if (closeWindowAfterKill) closeMainWindow();
    if (goToRootAfterKill) popToRoot({ clearSearchBar: clearSearchBarAfterKill });
    if (clearSearchBarAfterKill) clearSearchBar({ forceScrollToTop: true });
  };

  /** The names of every process a row stands for; a grouped app has several. */
  const namesOf = (process: Process): string[] => [
    process.processName,
    ...getEndedChildProcessIds(process).flatMap((id) => listed.nameById.get(id) ?? []),
  ];

  /**
   * Returns whether the user wants to go ahead. System processes get a warning that "Never
   * Ask for Confirmation" does not switch off.
   *
   * The message repeats what the title asks. Raycast for Windows before 0.64 draws the
   * alert's icon over the title, and the message is then the only readable part.
   */
  const confirmEnding = async (
    title: string,
    processNames: string[],
    message: string,
    proceedTitle: string,
  ): Promise<boolean> => {
    if (processNames.some((name) => isCriticalProcess(name))) {
      return confirmAlert({
        title,
        message: CRITICAL_PROCESS_WARNING,
        icon: { source: Icon.Warning, tintColor: Color.Red },
        primaryAction: { title: proceedTitle, style: Alert.ActionStyle.Destructive },
      });
    }
    return skipConfirmation || confirmAlert({ title, message, rememberUserChoice: true });
  };

  const runKill = async (job: KillJob, force: boolean, administratorTargets?: KillTarget[]) => {
    const toast = await showToastSafely({ title: `Killing ${job.subject}`, style: Toast.Style.Animated });
    const report = (style: Toast.Style, title: string, message?: string, primaryAction?: Toast.ActionOptions) => {
      if (!toast) {
        void showToastSafely({ style, title, message, primaryAction });
        return;
      }
      toast.style = style;
      toast.title = title;
      toast.message = message;
      toast.primaryAction = primaryAction;
    };
    const is = job.isPlural ? "Are" : "Is";

    try {
      const result = administratorTargets
        ? await killTargetsAsAdministrator(administratorTargets)
        : await job.kill(force);

      if (result.outcome === "killed" || result.outcome === "not-found") {
        noteProcessTableChanged();
        report(
          Toast.Style.Success,
          result.outcome === "killed" ? `Killed ${job.subject}` : `${job.subject} ${is} No Longer Running`,
        );
        job.removeRows();

        // A process that a running service started may be started again by it. Say so and
        // offer the remedy. The window stays open and the command stays in front in that one
        // case, whatever the "after killing" preferences say: closing either would take the
        // message and its action away. Clearing the search bar hides nothing, so it still happens.
        const service = result.outcome === "killed" ? await job.startedByService?.lookup : undefined;
        if (service?.isRunning && getServiceControl(service) === "allowed") {
          const { process } = job.startedByService!;
          report(
            Toast.Style.Success,
            `Killed ${job.subject}`,
            `It was started by the service ${service.displayName}, which may start it again.`,
            { title: "Stop Service", onAction: () => controlServiceOf(process, "stop", service) },
          );
          if (clearSearchBarAfterKill) clearSearchBar({ forceScrollToTop: true });
          return;
        }

        performPostKillActions();
        return;
      }

      if (result.outcome === "still-running") {
        report(
          Toast.Style.Failure,
          `${job.subject} ${is} Still Running`,
          "It was asked to close and did not. It may be waiting for you to save your work.",
          { title: "Force Kill", onAction: () => runKill(job, true) },
        );
      } else if (result.outcome === "cancelled") {
        report(Toast.Style.Failure, `Canceled Killing ${job.subject}`, "Administrator access was not granted.");
      } else if (administratorTargets) {
        report(
          Toast.Style.Failure,
          `${job.subject} ${is} Protected`,
          "Windows does not let this be ended, even by an administrator.",
        );
      } else {
        report(
          Toast.Style.Failure,
          `Failed to Kill ${job.subject}`,
          "Windows did not allow it. Administrator rights are needed.",
          // Only what is left, named by id and creation time: the prompt can stay open for long.
          { title: "Retry as Administrator", onAction: () => runKill(job, true, result.survivors) },
        );
      }
    } catch {
      await toast?.hide().catch(() => undefined);
      handleKillError(force);
    }
  };

  const killProcess = async (process: Process, force: boolean = false) => {
    // Taken now, from the list this row was drawn from: the confirmation can stay open for a
    // long time, and the list keeps refreshing underneath it.
    const targets = getKillTargets(process, listed.startedAtById);
    const processNames = namesOf(process);

    const processName = process.processName === "-" ? `process ${process.id}` : process.processName;
    const others = getEndedChildProcessIds(process).length;
    const message =
      others > 0
        ? `This ends ${processName} and its ${others} other ${others === 1 ? "process" : "processes"}.`
        : `This ends ${processName} (process ID ${process.id}).`;
    const title = `${force ? "Force " : ""}Kill ${processName}?`;
    if (!(await confirmEnding(title, processNames, message, "Kill Anyway"))) {
      void showToastSafely({ title: `Canceled Killing ${processName}`, style: Toast.Style.Failure });
      return;
    }

    const killedProcessIds = new Set(targets.map((target) => target.id));
    // Asked now, while the processes that lead up to the service are all still there.
    const ancestry = getServiceAncestry(process);
    await runKill(
      {
        subject: processName,
        isPlural: false,
        kill: (useForce) => killSelectedProcess(process, targets, useForce),
        removeRows: () => setFetchResult((prev) => prev.filter((p) => !killedProcessIds.has(p.id))),
        // Bounded: the kill must not wait on Windows answering a question about services.
        startedByService: ancestry
          ? {
              process,
              lookup: Promise.race([
                findOwningService(ancestry.slice(1), listed.startedAtById).catch(() => undefined),
                new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), SERVICE_LOOKUP_TIMEOUT_MS)),
              ]),
            }
          : undefined,
      },
      force,
    );
  };

  /**
   * Windows: the row's process and its ancestors, if they lead to a service that may be
   * stoppable from here. Decided from the list alone, so it costs nothing per row: services
   * are started by services.exe, and the ones hosted in svchost or run from the Windows
   * folder belong to Windows.
   *
   * This only decides whether the two service actions are offered on a row. Whether a
   * service is really touched is decided by Windows itself, at lookup and again in the
   * elevated script (see windows-services.ts). The Windows folder is taken from where
   * services.exe runs; when the list does not show that, the usual folder name is assumed,
   * and a wrong guess shows or hides an action, nothing more.
   */
  const getServiceAncestry = (process: Process): number[] | undefined => {
    if (!isWindows) {
      return undefined;
    }
    const ancestry = getAncestry(process.id, listed.parentById, listed.startedAtById);
    const servicesAt = ancestry.findIndex((id) => listed.nameById.get(id)?.toLowerCase() === "services");
    if (servicesAt < 1) {
      return undefined;
    }
    const host = ancestry[servicesAt - 1];
    const hostPath = (listed.pathById.get(host) ?? "").toLowerCase();
    const servicesPath = (listed.pathById.get(ancestry[servicesAt]) ?? "").toLowerCase();
    const windowsFolder = servicesPath.endsWith("\\system32\\services.exe")
      ? servicesPath.slice(0, -"system32\\services.exe".length)
      : undefined;
    const isInWindowsFolder = windowsFolder ? hostPath.startsWith(windowsFolder) : /^[a-z]:\\windows\\/.test(hostPath);
    if (listed.nameById.get(host)?.toLowerCase() === "svchost" || isInWindowsFolder) {
      return undefined;
    }
    return ancestry.slice(0, servicesAt);
  };

  /** Runs one service action through the administrator prompt and reports what came of it. */
  const runServiceAction = async (service: ServiceSubject, action: ServiceAction) => {
    const verb = SERVICE_VERBS[action];
    const toast = await showToastSafely({ title: `${verb.ing} ${service.displayName}`, style: Toast.Style.Animated });
    const report = (style: Toast.Style, title: string, message?: string, primaryAction?: Toast.ActionOptions) => {
      if (!toast) {
        void showToastSafely({ style, title, message, primaryAction });
        return;
      }
      toast.style = style;
      toast.title = title;
      toast.message = message;
      toast.primaryAction = primaryAction;
    };

    const forget = () => updateDisabledServices((services) => removeDisabledService(services, service.name));
    // From here on, what Windows said about this service earlier is out of date.
    servicesChangedHere.current.add(service.name.toLowerCase());

    try {
      // The way back is stored before anything is changed: whatever fails after this point,
      // the service is already listed under Disabled Services.
      let restoreTo = service.startMode;
      if (action === "disable") {
        const entry: DisabledService = {
          name: service.name,
          displayName: service.displayName,
          restoreTo: service.startMode,
          pathHash: service.pathHash,
        };
        const stored = await updateDisabledServices((services) =>
          recordDisabledService(services, entry, service.startMode),
        );
        restoreTo =
          stored.find((item) => item.name.toLowerCase() === service.name.toLowerCase())?.restoreTo ?? restoreTo;
      }

      const result = await controlService({ name: service.name, pathHash: service.pathHash }, action, restoreTo);
      const isDisabledNow = "startMode" in result && result.startMode === "Disabled";
      // A disable that did not happen leaves nothing to enable again, unless the service was
      // disabled before this attempt (then the entry is older than it and still right).
      if (action === "disable" && !isDisabledNow && service.startMode !== "Disabled") {
        await forget().catch(() => undefined);
      }

      if (result.outcome === "cancelled") {
        report(
          Toast.Style.Failure,
          `Canceled ${verb.ing} ${service.displayName}`,
          "Administrator access was not granted.",
        );
        return;
      }
      if (result.outcome === "refused") {
        // Nothing left to enable: Windows no longer has it, or it is enabled already.
        if (action === "enable" && (result.reason === "gone" || result.reason === "already-enabled")) {
          await forget().catch(() => undefined);
        }
        report(
          Toast.Style.Failure,
          `Did Not ${verb.now} ${service.displayName}`,
          `${SERVICE_REFUSALS[result.reason]} Nothing was changed.`,
        );
        noteProcessTableChanged(true);
        return;
      }
      if (result.outcome === "unchanged") {
        report(Toast.Style.Failure, `Failed to ${verb.now} ${service.displayName}`, "Windows did not allow it.");
        return;
      }

      if (action === "disable") {
        report(
          Toast.Style.Success,
          `Disabled ${service.displayName}`,
          result.isRunning
            ? "Windows has not stopped it yet, so it may run until the next restart. Enable it again under Disabled Services."
            : "Enable it again under Disabled Services.",
          {
            title: "Enable Again",
            onAction: () => runServiceAction({ ...service, startMode: restoreTo }, "enable"),
          },
        );
      } else if (action === "enable") {
        await forget().catch(() => undefined);
        report(
          Toast.Style.Success,
          `Enabled ${service.displayName}`,
          result.isRunning ? undefined : "It is set up as before, but it did not start now.",
        );
      } else {
        report(Toast.Style.Success, `Stopped ${service.displayName}`);
      }
      noteProcessTableChanged(true);
    } catch (error) {
      report(
        Toast.Style.Failure,
        `Failed to ${verb.now} ${service.displayName}`,
        error instanceof Error ? error.message : undefined,
      );
    }
  };

  /** Stop or disable the service that runs a process, found on demand unless already known. */
  const controlServiceOf = async (process: Process, action: "stop" | "disable", knownService?: WindowsService) => {
    const processName = process.processName;
    const verb = SERVICE_VERBS[action];
    let service = knownService;

    if (!service) {
      const toast = await showToastSafely({ title: "Looking for the Service", style: Toast.Style.Animated });
      try {
        service = await findOwningService(
          getAncestry(process.id, listed.parentById, listed.startedAtById),
          listed.startedAtById,
        );
      } catch {
        service = undefined;
      }
      await toast?.hide().catch(() => undefined);
    }

    if (!service) {
      void showToastSafely({ title: `${processName} Is Not Run by a Service`, style: Toast.Style.Failure });
      return;
    }
    const control = getServiceControl(service);
    if (control !== "allowed") {
      void showToastSafely({
        title: `Cannot ${verb.now} ${service.displayName}`,
        message:
          control === "part-of-windows"
            ? "It is part of Windows."
            : control === "shared-process"
              ? "It shares its process with other Windows services."
              : control === "needed-by-others"
                ? `These running services depend on it: ${service.runningDependents.join(", ")}.`
                : "Its name cannot be used in a command.",
        style: Toast.Style.Failure,
      });
      return;
    }

    const consequence =
      action === "stop"
        ? "Stopping it asks Windows to end the service. It stays off until something starts it again or Windows restarts."
        : "Disabling it asks Windows to end the service and not to start it again, until you enable it under Disabled Services.";
    const confirmed = await confirmAlert({
      title: `${verb.now} ${service.displayName}?`,
      message: `${processName} is run by the Windows service ${service.name}. ${consequence}`,
      icon: { source: Icon.Warning, tintColor: Color.Orange },
      primaryAction: { title: `${verb.now} Service`, style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) {
      void showToastSafely({ title: `Canceled ${verb.ing} ${service.displayName}`, style: Toast.Style.Failure });
      return;
    }

    // What was confirmed is this executable under this name; the elevated script checks both.
    await runServiceAction(
      {
        name: service.name,
        displayName: service.displayName,
        startMode: service.startMode,
        pathHash: hashServicePath(service.path),
      },
      action,
    );
  };

  const killAllProcesses = async (process: Process, force: boolean = false) => {
    const processName = process.processName;
    if (processName === "-") {
      void showToastSafely({ title: "Cannot Kill All for Unnamed Processes", style: Toast.Style.Failure });
      return;
    }

    const title = `${force ? "Force " : ""}Kill all "${processName}" processes?`;
    const message = `This ends every running process named "${processName}".`;
    if (!(await confirmEnding(title, [processName], message, "Kill Anyway"))) {
      void showToastSafely({ title: `Canceled Kill All ${processName}`, style: Toast.Style.Failure });
      return;
    }

    await runKill(
      {
        subject: `All "${processName}" Processes`,
        isPlural: true,
        kill: (useForce) => killProcessesByName(processName, useForce),
        removeRows: () => setFetchResult((prev) => prev.filter((p) => p.processName !== processName)),
      },
      force,
    );
  };

  const restartProcess = async (process: Process, force: boolean = false) => {
    const targets = getKillTargets(process, listed.startedAtById);
    const processNames = namesOf(process);

    const processName = process.processName === "-" ? `process ${process.id}` : process.processName;
    if (!hasRestartLaunchPath(process)) {
      handleRestartError(processName, new Error("A launchable executable or app bundle path is required."));
      return;
    }

    const title = `${force ? "Force " : ""}Restart ${processName}?`;
    const message = `This ends ${processName} and starts it again.`;
    if (!(await confirmEnding(title, processNames, message, "Restart Anyway"))) {
      void showToastSafely({ title: `Canceled Restarting ${processName}`, style: Toast.Style.Failure });
      return;
    }

    try {
      await restartSelectedProcess(process, targets, force);
      void showToastSafely({ title: `Restarted ${processName}`, style: Toast.Style.Success });
    } catch (error) {
      handleRestartError(processName, error);
    } finally {
      // Whether or not it came back, the process table is no longer what the list shows.
      noteProcessTableChanged(true);
    }
  };

  const subtitleString = (process: Process): string | undefined => {
    const subtitles: string[] = [];
    const title = process.processName?.trim() ?? "";
    const titleLower = title.toLowerCase();

    const pushSubtitle = (value: string | undefined | null) => {
      const trimmed = value?.trim();
      if (!trimmed) {
        return;
      }

      // If the subtitle would duplicate the row title, omit it entirely.
      if (trimmed.toLowerCase() === titleLower) {
        return;
      }

      // Prevent duplicates within the subtitle itself.
      if (subtitles.some((s) => s.toLowerCase() === trimmed.toLowerCase())) {
        return;
      }

      subtitles.push(trimmed);
    };

    if (process.type === "aggregatedApp") {
      pushSubtitle(process.appName);
      if (process.childProcessCount != null && process.childProcessCount > 0) {
        pushSubtitle(`${process.childProcessCount + 1} processes`);
      }
    }
    if (shouldShowPID) {
      pushSubtitle(process.id.toString());
    }
    if (shouldShowPath) {
      pushSubtitle(process.path);
    }

    return subtitles.length > 0 ? subtitles.join(" - ") : undefined;
  };

  const toggleAppGrouping = async () => {
    const nextValue = !isAppGroupingEnabled;
    await LocalStorage.setItem(APP_GROUPING_STORAGE_KEY, nextValue);
    setIsAppGroupingEnabled(nextValue);
    setVisibleCount(PAGE_SIZE);
    await showToast({ title: `${nextValue ? "Enabled" : "Disabled"} App Grouping` });
  };

  const processCount = groupedProcesses.length;
  const isShowingInitialLoadingState = isLoadingProcesses && (processCount === 0 || isShowingCachedList);

  const renderProcess = (process: Process) => {
    const canRestartProcess = hasRestartLaunchPath(process);
    const isRunByService = getServiceAncestry(process) !== undefined;
    const icon = fileIcon(process);
    const subtitle = subtitleString(process);
    return (
      <List.Item
        key={process.id}
        id={String(process.id)}
        title={process.processName}
        subtitle={{ value: subtitle, tooltip: subtitle }}
        icon={icon}
        accessories={[
          {
            text: formatCpu(process.cpu),
            icon: { source: "cpu.svg", tintColor: Color.PrimaryText },
            tooltip: `% CPU: ${process.cpu.toFixed(2)}%`,
          },
          {
            text: formatMemory(process.mem),
            icon: {
              source: "memorychip.svg",
              tintColor: Color.PrimaryText,
            },
            tooltip: `Memory: ${formatMemoryDetailed(process.mem)}`,
          },
          // GPU usage exists on Windows only, and only where the system has GPU counters.
          ...(process.gpu === undefined
            ? []
            : [
                {
                  text: formatCpu(process.gpu),
                  icon: { source: "gpu.svg", tintColor: Color.PrimaryText },
                  tooltip: `% GPU: ${process.gpu.toFixed(1)}%`,
                },
              ]),
        ]}
        actions={
          isShowingCachedList ? undefined : (
            <ActionPanel>
              <Action title="Kill" icon={Icon.XMarkCircle} onAction={() => killProcess(process)} />
              <Action title="Force Kill" icon={Icon.XMarkCircle} onAction={() => killProcess(process, true)} />
              {canRestartProcess ? (
                <Action
                  title="Restart"
                  icon={Icon.RotateAntiClockwise}
                  shortcut={{
                    macOS: { modifiers: ["cmd", "opt"], key: "r" },
                    Windows: { modifiers: ["ctrl", "alt"], key: "r" },
                  }}
                  onAction={() => restartProcess(process)}
                />
              ) : null}
              {canRestartProcess ? (
                <Action
                  title="Force Restart"
                  icon={Icon.RotateAntiClockwise}
                  shortcut={{
                    macOS: { modifiers: ["cmd", "opt", "shift"], key: "r" },
                    Windows: { modifiers: ["ctrl", "alt", "shift"], key: "r" },
                  }}
                  onAction={() => restartProcess(process, true)}
                />
              ) : null}
              <Action
                title="Kill All"
                icon={Icon.XMarkCircleFilled}
                shortcut={{ modifiers: ["opt"], key: "return" }}
                onAction={() => killAllProcesses(process)}
              />
              <Action
                title="Force Kill All"
                icon={Icon.XMarkCircleFilled}
                shortcut={{ modifiers: ["opt", "shift"], key: "return" }}
                onAction={() => killAllProcesses(process, true)}
              />
              {isRunByService ? (
                <Action title="Stop Service" icon={Icon.Stop} onAction={() => controlServiceOf(process, "stop")} />
              ) : null}
              {isRunByService ? (
                <Action
                  title="Disable Service"
                  icon={Icon.MinusCircle}
                  onAction={() => controlServiceOf(process, "disable")}
                />
              ) : null}
              {process.path == null ? null : (
                <Action.CopyToClipboard
                  title="Copy Path"
                  content={process.path}
                  shortcut={Keyboard.Shortcut.Common.CopyPath}
                />
              )}
              <Action
                title="Reload"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={() => fetchProcesses(true)}
              />
              <Action
                title={`${isAppGroupingEnabled ? "Disable" : "Enable"} App Grouping`}
                icon={Icon.AppWindow}
                shortcut={{ modifiers: ["shift"], key: "tab" }}
                onAction={toggleAppGrouping}
              />
            </ActionPanel>
          )
        }
      />
    );
  };

  return (
    <List
      isLoading={isShowingInitialLoadingState}
      searchBarPlaceholder="Filter by name"
      onSearchTextChange={(query) => {
        setQuery(query);
        setVisibleCount(PAGE_SIZE);
      }}
      onSelectionChange={(id) => {
        selectedItemId.current = id;
      }}
      pagination={{
        pageSize: PAGE_SIZE,
        hasMore: page.hasMore,
        onLoadMore: () => setVisibleCount((count) => count + PAGE_SIZE),
      }}
      searchBarAccessory={
        <List.Dropdown
          id={SORT_BY_DROPDOWN_ID}
          tooltip="Sort"
          storeValue={true}
          defaultValue={DEFAULT_SORT_BY}
          onChange={(newValue) => {
            if (!isSortBy(newValue)) {
              return;
            }
            setSortBy(newValue);
            setVisibleCount(PAGE_SIZE);
          }}
        >
          <List.Dropdown.Section title="Sort By">
            <List.Dropdown.Item title="CPU Usage" value="cpu" />
            <List.Dropdown.Item title="Memory Usage" value="memory" />
            {isWindows ? <List.Dropdown.Item title="GPU Usage" value="gpu" /> : null}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {fetchError ? <List.EmptyView title="Failed to Fetch Processes" description={fetchError} /> : null}
      {!fetchError && !isLoadingProcesses && processCount === 0 ? <List.EmptyView title="No Processes Found" /> : null}
      {notResponding.length > 0 ? (
        <List.Section title="Not Responding">{notResponding.map(renderProcess)}</List.Section>
      ) : null}
      <List.Section
        title="Processes"
        subtitle={isShowingCachedList ? "Updating…" : `${processCount} running · up ${formatUptime(uptime())}`}
      >
        {page.items.map(renderProcess)}
      </List.Section>
      {shownDisabledServices.length > 0 ? (
        <List.Section title="Disabled Services">
          {shownDisabledServices.map((service) => (
            <List.Item
              key={`service:${service.name.toLowerCase()}`}
              id={`service:${service.name.toLowerCase()}`}
              title={service.displayName}
              subtitle={service.name}
              icon={{ source: Icon.MinusCircle, tintColor: Color.SecondaryText }}
              accessories={[{ tag: "Disabled" }]}
              actions={
                <ActionPanel>
                  <Action
                    title="Enable Service"
                    icon={Icon.Play}
                    onAction={() =>
                      runServiceAction(
                        {
                          name: service.name,
                          displayName: service.displayName,
                          startMode: service.restoreTo,
                          pathHash: service.pathHash,
                        },
                        "enable",
                      )
                    }
                  />
                  <Action
                    title="Remove from List"
                    icon={Icon.Trash}
                    onAction={() =>
                      updateDisabledServices((services) => removeDisabledService(services, service.name)).catch(() =>
                        showToastSafely({ title: "Could Not Remove It from the List", style: Toast.Style.Failure }),
                      )
                    }
                  />
                </ActionPanel>
              }
            />
          ))}
        </List.Section>
      ) : null}
    </List>
  );
}
