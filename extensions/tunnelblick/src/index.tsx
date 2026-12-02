import { Action, ActionPanel, getPreferenceValues, Icon, Keyboard, List, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedState, useFrecencySorting, usePromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import { formatState, getAccessories, getDisplayKind, getIcon, PendingKind } from "./display";
import {
  CONNECTED,
  DISCONNECTED,
  disconnectAll,
  getConnections,
  isTransitional,
  isTunnelblickProcessRunning,
  launchTunnelblick,
  sendCommand,
  showVpnDetails,
} from "./tunnelblick";
import { Connection } from "./types/connection";

const POLL_INTERVAL_MS = 500;
// Slower polling while no operation is pending, for changes this command didn't start (e.g. connecting from
// Tunnelblick's menu) and for the traffic counters.
const IDLE_POLL_INTERVAL_MS = 2_000;
// Launching Tunnelblick can take a while, longer than a regular refresh is allowed to.
const STARTUP_TIMEOUT_MS = 30_000;
// Failed polls are retried quietly until this many fail in a row. Then polling stops until the next refresh.
const MAX_QUIET_FAILURES = 3;
// `connect` normally returns once the attempt has started (~2 s, already in "AUTH"). This is a safety net in
// case Tunnelblick still reports "EXITING" afterwards.
const CONNECT_START_TIMEOUT_MS = 10_000;
// Generous, because Tunnelblick may be waiting for a password or 2FA prompt.
const CONNECT_TIMEOUT_MS = 90_000;
const DISCONNECT_TIMEOUT_MS = 15_000;

/** A connect or disconnect started from this command, shared by every configuration it affects. */
type Operation = {
  kind: PendingKind;
  /** Completes the toast titles, e.g. "to Office" or "all VPN connections". */
  target: string;
  toast: Toast;
  /** When Tunnelblick accepted the command. Timeouts only count from then on. */
  startedAt?: number;
  /** Tunnelblick reported a connection stage, so going back to "EXITING" means the attempt failed. */
  sawProgress: boolean;
};

const MESSAGES = {
  connecting: { progress: "Connecting", success: "Connected", failure: "Couldn't connect" },
  disconnecting: { progress: "Disconnecting", success: "Disconnected", failure: "Couldn't disconnect" },
};

// Offered on failed operations: Tunnelblick's "VPN Details" window has the log that explains them.
const VPN_DETAILS_ACTION: Toast.ActionOptions = {
  title: "Open VPN Details",
  onAction: (toast) => {
    toast.hide();
    showVpnDetails().catch((error) => showFailureToast(error, { title: "Couldn't open Tunnelblick" }));
  },
};

/** Returns `undefined` while the operation is still running, otherwise its outcome. */
function checkOperation(operation: Operation, statuses: string[]): { error?: string } | undefined {
  // States read before Tunnelblick accepted the command don't tell anything about its outcome.
  if (operation.startedAt === undefined) {
    return undefined;
  }
  const elapsed = Date.now() - operation.startedAt;

  if (operation.kind === "disconnecting") {
    if (statuses.every((status) => status === DISCONNECTED)) {
      return {};
    }
    return elapsed > DISCONNECT_TIMEOUT_MS ? { error: "Tunnelblick is still disconnecting." } : undefined;
  }

  if (statuses.every((status) => status === CONNECTED)) {
    return {};
  }
  if (statuses.some(isTransitional)) {
    operation.sawProgress = true;
  } else if (operation.sawProgress || elapsed > CONNECT_START_TIMEOUT_MS) {
    return { error: "Tunnelblick could not connect or the connection was cancelled." };
  }
  return elapsed > CONNECT_TIMEOUT_MS
    ? { error: "Still connecting. Check Tunnelblick for pending prompts." }
    : undefined;
}

function withoutOperations(operations: Record<string, Operation>, finished: Set<Operation>) {
  return Object.fromEntries(Object.entries(operations).filter(([, operation]) => !finished.has(operation)));
}

/** Whether the list would look the same. Traffic only counts while it is shown. */
function isSameList(current: Connection[], next: Connection[], showTraffic: boolean): boolean {
  return (
    current.length === next.length &&
    current.every(
      (connection, i) =>
        connection.name === next[i].name &&
        connection.status === next[i].status &&
        (!showTraffic || (connection.bytesIn === next[i].bytesIn && connection.bytesOut === next[i].bytesOut)),
    )
  );
}

export default function Command() {
  // Kept outside usePromise, whose data is cleared whenever a single refresh fails.
  const [connections, setConnections] = useState<Connection[]>([]);
  const [operations, setOperations] = useState<Record<string, Operation>>({});
  const [isStarting, setIsStarting] = useState(false);
  const [isRunning, setIsRunning] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  // The last failed load, refresh or run of failed polls. Shown instead of the list, whose states are unknown
  // until a refresh succeeds; polling stops meanwhile.
  const [failure, setFailure] = useState<Error>();
  const failedPolls = useRef(0);
  // Configuration names from the previous run, in Tunnelblick's order. Shown until the first load, see below.
  const [cachedNames, setCachedNames] = useCachedState<string[]>("configuration-names", []);
  const [wasRunningAtOpen] = useState(isTunnelblickProcessRunning);
  // Only the first load and an explicit "Launch Tunnelblick" may launch it. Later refreshes don't, so quitting
  // Tunnelblick while the command is open (or still alive in the background) doesn't bring it back.
  const canLaunch = useRef(true);

  const { showTraffic, sortByUsage } = getPreferenceValues<Preferences>();

  const hasOperations = Object.keys(operations).length > 0;
  // Drives the loading indicator: something is being connected or disconnected.
  const isChanging = !failure && (hasOperations || connections.some((connection) => isTransitional(connection.status)));
  // After the first load, the list keeps itself up to date without the loading indicator.
  const isPolling = hasLoaded && !failure;

  /** Returns `undefined` when Tunnelblick isn't running and may not be launched. */
  async function loadConnections(): Promise<Connection[] | undefined> {
    const current = await getConnections();
    if (current || !canLaunch.current) {
      return current;
    }
    setIsStarting(true);
    // Stands in for the loading bar, which is off during startup (see the List below).
    const toast = await showToast({ style: Toast.Style.Animated, title: "Starting Tunnelblick…" });
    try {
      await launchTunnelblick();
      const result = await getConnections({ timeout: STARTUP_TIMEOUT_MS });
      if (!result) {
        throw new Error("Tunnelblick didn't start.");
      }
      await toast.hide();
      return result;
    } finally {
      setIsStarting(false);
    }
  }

  /** Takes in states read from Tunnelblick, by the first load, a refresh or the poller. */
  function handleData(data: Connection[] | undefined) {
    canLaunch.current = false;
    failedPolls.current = 0;
    setHasLoaded(true);
    setFailure(undefined);
    const names = data?.map(({ name }) => name);
    if (names && names.join("\n") !== cachedNames.join("\n")) {
      setCachedNames(names);
    }
    setIsRunning(data !== undefined);
    const next = data ?? [];
    // Keeping the current list when nothing visible changed spares a render.
    setConnections((current) => (isSameList(current, next, showTraffic) ? current : next));
    settleOperations(next);
  }

  async function handleFailure(error: Error) {
    setFailure(error);
    // Without fresh states, pending operations can't finish.
    setOperations({});
    await showFailureToast(error, { title: "Couldn't get VPN connections" });
  }

  /** Checks running operations against freshly read states, also when nothing changed, so timeouts still apply. */
  function settleOperations(current: Connection[]) {
    const finished = new Set<Operation>();

    for (const operation of new Set(Object.values(operations))) {
      const names = Object.keys(operations).filter((name) => operations[name] === operation);
      // A configuration that disappeared can't be connected anymore.
      const statuses = names.map(
        (name) => current.find((connection) => connection.name === name)?.status ?? DISCONNECTED,
      );
      const result = checkOperation(operation, statuses);
      const { toast } = operation;

      if (!result) {
        const stage = operation.kind === "connecting" ? statuses.find(isTransitional) : undefined;
        const message = stage && formatState(stage);
        if (toast.message !== message) {
          toast.message = message;
        }
        continue;
      }

      finished.add(operation);
      const messages = MESSAGES[operation.kind];
      toast.style = result.error ? Toast.Style.Failure : Toast.Style.Success;
      toast.title = `${result.error ? messages.failure : messages.success} ${operation.target}`;
      toast.message = result.error;
      if (result.error) {
        toast.primaryAction = VPN_DETAILS_ACTION;
      }
    }

    if (finished.size > 0) {
      setOperations((latest) => withoutOperations(latest, finished));
    }
  }

  const { isLoading, revalidate } = usePromise(loadConnections, [], {
    onData: handleData,
    onError: handleFailure,
  });

  // The poller outlives renders, so it reads the latest handlers from here.
  const latest = useRef({ handleData, handleFailure, interval: IDLE_POLL_INTERVAL_MS });
  latest.current = { handleData, handleFailure, interval: hasOperations ? POLL_INTERVAL_MS : IDLE_POLL_INTERVAL_MS };

  // A single poller keeps the list fresh, no matter who started a change. It reads Tunnelblick directly rather
  // than through usePromise, whose loading state would render the list on every read: Raycast warns about
  // renders that change nothing.
  useEffect(() => {
    if (!isPolling) {
      return;
    }
    let timer: NodeJS.Timeout | undefined;
    let isStopped = false;
    async function poll() {
      try {
        const data = await getConnections();
        if (!isStopped) {
          latest.current.handleData(data);
        }
      } catch (error) {
        failedPolls.current += 1;
        // Failed reads are retried quietly a few times in a row.
        if (!isStopped && failedPolls.current >= MAX_QUIET_FAILURES) {
          await latest.current.handleFailure(error as Error);
        }
      }
      if (!isStopped) {
        timer = setTimeout(poll, latest.current.interval);
      }
    }
    timer = setTimeout(poll, latest.current.interval);
    return () => {
      isStopped = true;
      clearTimeout(timer);
    };
  }, [isPolling]);

  // Until the first load, list the configurations from the previous run, without states or actions, so the list
  // doesn't start out empty. Only if Tunnelblick was running already: while it starts, the startup screen shows.
  const showsCachedNames = !hasLoaded && !isStarting && !failure && wasRunningAtOpen;
  const listed = showsCachedNames
    ? cachedNames.map((name) => ({ name, status: DISCONNECTED, bytesIn: 0, bytesOut: 0 }))
    : connections;

  // Configurations connected most often and most recently come first, unless turned off. Connects are recorded
  // either way, so turning it on later starts from the actual usage.
  const { data: frecencySorted, visitItem } = useFrecencySorting(listed, {
    namespace: "configurations",
    key: (connection) => connection.name,
  });

  async function startOperation(
    kind: PendingKind,
    names: string[],
    target: string,
    command: () => Promise<void>,
  ): Promise<void> {
    const toast = await showToast({ style: Toast.Style.Animated, title: `${MESSAGES[kind].progress} ${target}…` });
    const operation: Operation = { kind, target, toast, sawProgress: false };
    // A new operation on a configuration replaces the previous one (e.g. cancelling a pending connect).
    setOperations((current) => ({ ...current, ...Object.fromEntries(names.map((name) => [name, operation])) }));

    try {
      await command();
      operation.startedAt = Date.now();
    } catch (error) {
      setOperations((current) => withoutOperations(current, new Set([operation])));
      await showFailureToast(error, {
        title: `${MESSAGES[kind].failure} ${target}`,
        primaryAction: VPN_DETAILS_ACTION,
      });
    }
    revalidate();
  }

  const rows = (sortByUsage ? frecencySorted : listed).map((connection) => ({
    connection,
    kind: showsCachedNames ? "checking" : getDisplayKind(connection.status, operations[connection.name]?.kind),
  }));
  const activeNames = rows
    .filter((row) => row.kind !== "disconnected" && row.kind !== "checking")
    .map((row) => row.connection.name);

  const handleConnect = (connection: Connection) => {
    visitItem(connection);
    const { name } = connection;
    return startOperation("connecting", [name], `to ${name}`, () => sendCommand("connect", name));
  };

  const handleDisconnect = (name: string) =>
    startOperation("disconnecting", [name], `from ${name}`, () => sendCommand("disconnect", name));

  const handleDisconnectAll = () => startOperation("disconnecting", activeNames, "all VPN connections", disconnectAll);

  const refreshAction = (
    <Action
      title="Refresh"
      icon={Icon.ArrowClockwise}
      shortcut={Keyboard.Shortcut.Common.Refresh}
      onAction={revalidate}
    />
  );

  return (
    // Raycast hides a List.EmptyView while the list is loading, so the loading bar stays off during startup.
    <List isLoading={!isStarting && (isChanging || (isLoading && !isPolling))}>
      {isStarting ? (
        <List.EmptyView
          icon="logo.png"
          title="Starting Tunnelblick…"
          description="Your VPN configurations will appear as soon as Tunnelblick is ready."
        />
      ) : failure ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't get VPN connections"
          description={failure.message}
          actions={<ActionPanel>{refreshAction}</ActionPanel>}
        />
      ) : !isRunning ? (
        <List.EmptyView
          icon="logo.png"
          title="Tunnelblick isn't running"
          description="Launch it to see your VPN configurations."
          actions={
            <ActionPanel>
              <Action
                title="Launch Tunnelblick"
                icon={Icon.Power}
                onAction={() => {
                  canLaunch.current = true;
                  revalidate();
                }}
              />
              {refreshAction}
            </ActionPanel>
          }
        />
      ) : null}
      {(failure ? [] : rows).map(({ connection, kind }) => {
        return (
          <List.Item
            key={connection.name}
            id={connection.name}
            icon={getIcon(kind)}
            title={connection.name}
            accessories={getAccessories(connection, kind, showTraffic)}
            actions={
              <ActionPanel>
                {kind === "disconnected" ? (
                  <Action title="Connect" icon={Icon.Livestream} onAction={() => handleConnect(connection)} />
                ) : null}
                {kind === "connected" || kind === "connecting" ? (
                  <Action
                    title={kind === "connected" ? "Disconnect" : "Cancel Connecting"}
                    icon={kind === "connected" ? Icon.LivestreamDisabled : Icon.XMarkCircle}
                    onAction={() => handleDisconnect(connection.name)}
                  />
                ) : null}
                {refreshAction}
                {/* Only offered while something is active. Hidden on a row that is disconnecting, where it would
                    become the ⌘↩ action instead of Refresh. */}
                {activeNames.length > 0 && kind !== "disconnecting" ? (
                  <Action
                    title="Disconnect All"
                    icon={Icon.LivestreamDisabled}
                    shortcut={Keyboard.Shortcut.Common.RemoveAll}
                    onAction={handleDisconnectAll}
                  />
                ) : null}
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
