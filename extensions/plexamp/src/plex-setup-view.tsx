import { Action, ActionPanel, Color, Icon, List, Toast, open, showToast } from "@raycast/api";
import { useCallback, useEffect, useRef, useState } from "react";

import { isPendingAuthPinExpired } from "./pending-auth-pin";
import {
  checkPlexAuthPin,
  clearManagedConfiguration,
  clearPendingAuthPin,
  createPlexAuthPin,
  discoverPlexServers,
  getMusicSections,
  getMusicSectionsForServer,
  getPendingAuthPin,
  getPlexSetupStatus,
  resolveSelectedLibrary,
  saveManagedAuthToken,
  savePendingAuthPin,
  saveSelectedLibrary,
  saveSelectedServer,
} from "./plex";
import { isRequestStatusError } from "./plex-request";
import { PreferencesAction } from "./shared-ui";
import type { LibrarySection, PlexAuthPin, PlexServerResource, PlexSetupStatus } from "./types";

type SetupStage = "loading" | "auth" | "waiting-auth" | "library-selection" | "plexamp";

interface ServerLibraries {
  server: PlexServerResource;
  libraries: LibrarySection[];
  connectionUri: string;
}

interface PlexSetupViewProps {
  navigationTitle: string;
  problem?: string;
  onConfigured?: () => void | Promise<void>;
  forceLibrarySelection?: boolean;
}

interface SetupState {
  isLoading: boolean;
  stage: SetupStage;
  status?: PlexSetupStatus;
  serverLibraries: ServerLibraries[];
  problem?: string;
}

function visibleProblem(problem?: string): string | undefined {
  return problem === "Sign in to Plex to continue." ? undefined : problem;
}

function setupDescription(status?: PlexSetupStatus, problem?: string): string {
  const details = [
    "Choose a Plex music library from the discovered servers after sign-in.",
    `Plexamp defaults to ${status?.plexampUrl ?? "http://127.0.0.1:32500"} and can be overridden in extension settings.`,
  ];

  return [problem, ...details].filter(Boolean).join("\n\n");
}

function isInvalidPinError(error: unknown): boolean {
  return isRequestStatusError(error, 401) || isRequestStatusError(error, 403) || isRequestStatusError(error, 404);
}

export function PlexSetupView(props: PlexSetupViewProps) {
  const [authPin, setAuthPin] = useState<PlexAuthPin>();
  const authPinRef = useRef<PlexAuthPin | undefined>(undefined);
  const authEpochRef = useRef(0);
  const reloadSequenceRef = useRef(0);
  const claimedPinIdsRef = useRef(new Set<string>());
  const isMountedRef = useRef(true);

  const [state, setState] = useState<SetupState>({
    isLoading: true,
    stage: "loading",
    serverLibraries: [],
    problem: props.problem,
  });

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const updateAuthPin = useCallback((pin?: PlexAuthPin) => {
    authPinRef.current = pin;
    setAuthPin(pin);
  }, []);

  const completePinSignIn = useCallback(
    async (pin: PlexAuthPin, authToken: string, expectedEpoch: number): Promise<"saved" | "stale"> => {
      if (authEpochRef.current !== expectedEpoch || claimedPinIdsRef.current.has(pin.id)) {
        return "stale";
      }
      claimedPinIdsRef.current.add(pin.id);
      await saveManagedAuthToken(authToken);
      if (authEpochRef.current !== expectedEpoch) {
        return "stale";
      }
      if (isMountedRef.current) {
        updateAuthPin(undefined);
      }
      await showToast({
        style: Toast.Style.Success,
        title: "Signed in to Plex",
      });
      return "saved";
    },
    [updateAuthPin],
  );

  const reload = useCallback(async () => {
    const reloadId = ++reloadSequenceRef.current;
    const epochAtStart = authEpochRef.current;
    const isStaleReload = () => !isMountedRef.current || reloadSequenceRef.current !== reloadId;
    const isStalePinCheck = (pinId: string) =>
      isStaleReload() ||
      authEpochRef.current !== epochAtStart ||
      (authPinRef.current !== undefined && authPinRef.current.id !== pinId);

    setState((current) => ({
      ...current,
      isLoading: true,
      problem: props.problem,
    }));

    try {
      // Check any pending sign-in PIN first so both initial sign-in and "Sign in Again" resume
      // cleanly if the Raycast window closed while authenticating in the browser.
      const pendingPin = authPinRef.current ?? (await getPendingAuthPin());
      if (isStaleReload()) {
        return;
      }

      if (pendingPin && authEpochRef.current === epochAtStart) {
        if (isPendingAuthPinExpired(pendingPin)) {
          await clearPendingAuthPin();
          if (isStalePinCheck(pendingPin.id)) {
            return;
          }
          updateAuthPin(undefined);
          const status = await getPlexSetupStatus();
          if (isStaleReload()) {
            return;
          }
          setState({
            isLoading: false,
            stage: "auth",
            status,
            serverLibraries: [],
            problem: "The Plex sign-in session expired before it completed. Start the sign-in again.",
          });
          return;
        }

        try {
          const authToken = await checkPlexAuthPin(pendingPin);
          if (isStalePinCheck(pendingPin.id)) {
            return;
          }

          if (authToken) {
            const result = await completePinSignIn(pendingPin, authToken, epochAtStart);
            if (result === "stale" || isStaleReload()) {
              return;
            }
          } else {
            updateAuthPin(pendingPin);
            const status = await getPlexSetupStatus();
            if (isStaleReload()) {
              return;
            }
            setState({
              isLoading: false,
              stage: "waiting-auth",
              status,
              serverLibraries: [],
              problem: props.problem,
            });
            return;
          }
        } catch (pinError) {
          if (isStalePinCheck(pendingPin.id)) {
            return;
          }

          if (isInvalidPinError(pinError)) {
            await clearPendingAuthPin();
            if (isStalePinCheck(pendingPin.id)) {
              return;
            }
            updateAuthPin(undefined);
            const status = await getPlexSetupStatus();
            if (isStaleReload()) {
              return;
            }
            setState({
              isLoading: false,
              stage: "auth",
              status,
              serverLibraries: [],
              problem: "The Plex sign-in session is no longer valid. Start the sign-in again.",
            });
            return;
          }

          // Keep authPin active so automatic polling continues across transient failures.
          updateAuthPin(pendingPin);
          const status = await getPlexSetupStatus();
          if (isStaleReload()) {
            return;
          }
          setState({
            isLoading: false,
            stage: "waiting-auth",
            status,
            serverLibraries: [],
            problem: pinError instanceof Error ? pinError.message : String(pinError),
          });
          return;
        }
      }

      const status = await getPlexSetupStatus();
      if (isStaleReload()) {
        return;
      }

      if (!status.hasEffectiveToken) {
        setState({
          isLoading: false,
          stage: "auth",
          status,
          serverLibraries: [],
          problem: props.problem,
        });
        return;
      }

      if (props.forceLibrarySelection || !status.hasEffectiveServer) {
        setState({
          isLoading: true,
          stage: "library-selection",
          status,
          serverLibraries: [],
          problem: undefined,
        });

        const servers = await discoverPlexServers();
        if (isStaleReload()) {
          return;
        }

        // Sort local servers first so they appear sooner
        const sortedServers = [...servers].sort((a, b) => {
          const aLocal = a.preferredConnection?.localNetwork ? 0 : 1;
          const bLocal = b.preferredConnection?.localNetwork ? 0 : 1;
          return aLocal - bLocal;
        });

        // Stream results in as each server resolves, preserving sort order
        const results: (ServerLibraries | null)[] = new Array(sortedServers.length).fill(null);
        let remaining = sortedServers.length;

        await Promise.all(
          sortedServers.map(async (server, index) => {
            try {
              const { libraries, connectionUri } = await getMusicSectionsForServer(server);
              if (isStaleReload()) {
                return;
              }
              if (libraries.length > 0) {
                results[index] = { server, libraries, connectionUri };
                setState((current) => ({
                  ...current,
                  isLoading: remaining > 1,
                  serverLibraries: results.filter((r): r is ServerLibraries => r !== null),
                }));
              }
            } catch {
              // Server unreachable or has no music — skip
            } finally {
              remaining--;
            }
          }),
        );

        if (isStaleReload()) {
          return;
        }

        const serverLibraries = results.filter((r): r is ServerLibraries => r !== null);
        const selectableLibraries = serverLibraries.flatMap((entry) =>
          entry.libraries.map((library) => ({ server: entry.server, library, connectionUri: entry.connectionUri })),
        );

        if (!props.forceLibrarySelection && selectableLibraries.length === 1) {
          await saveSelectedServer(selectableLibraries[0].server, selectableLibraries[0].connectionUri);
          await saveSelectedLibrary(selectableLibraries[0].library);
          await props.onConfigured?.();
          if (isStaleReload()) {
            return;
          }
          setState({
            isLoading: true,
            stage: "loading",
            status: await getPlexSetupStatus(),
            serverLibraries: [],
            problem: undefined,
          });
          return;
        }

        setState({
          isLoading: false,
          stage: "library-selection",
          status,
          serverLibraries,
          problem: props.problem,
        });
        return;
      }

      setState({
        isLoading: true,
        stage: "library-selection",
        status,
        serverLibraries: [],
        problem: undefined,
      });

      const libraries = await getMusicSections();
      if (isStaleReload()) {
        return;
      }
      const selectedLibrary = await resolveSelectedLibrary(libraries);
      if (isStaleReload()) {
        return;
      }

      if (!selectedLibrary) {
        if (libraries.length === 1) {
          await saveSelectedLibrary(libraries[0]);
          await props.onConfigured?.();
          if (isStaleReload()) {
            return;
          }
          setState({
            isLoading: true,
            stage: "loading",
            status: await getPlexSetupStatus(),
            serverLibraries: [],
            problem: undefined,
          });
          return;
        }

        setState({
          isLoading: false,
          stage: "library-selection",
          status,
          serverLibraries: status.hasEffectiveServer
            ? [
                {
                  server: {
                    name: status.selectedServerName ?? "Selected Plex Server",
                    clientIdentifier: "selected-server",
                    owned: true,
                    connections: [],
                  },
                  libraries,
                  connectionUri: "",
                },
              ]
            : [],
          problem: props.problem,
        });
        return;
      }

      await props.onConfigured?.();
      if (isStaleReload()) {
        return;
      }
      setState({
        isLoading: true,
        stage: "loading",
        status,
        serverLibraries: [],
        problem: undefined,
      });
    } catch (error) {
      if (isStaleReload()) {
        return;
      }
      const message = error instanceof Error ? error.message : String(error);
      const status = await getPlexSetupStatus();
      if (isStaleReload()) {
        return;
      }
      const nextStage = !status.hasEffectiveToken || isRequestStatusError(error, 401) ? "auth" : "plexamp";

      setState({
        isLoading: false,
        stage: nextStage,
        status,
        serverLibraries: [],
        problem: message,
      });
    }
  }, [completePinSignIn, props.forceLibrarySelection, props.onConfigured, props.problem, updateAuthPin]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (!authPin) {
      return;
    }

    let unmounted = false;
    let stopped = false;
    let isPolling = false;
    const epochAtStart = authEpochRef.current;
    const expiresAt = authPin.expiresAt ?? Date.now() + (authPin.expiresIn ?? 300) * 1000;

    const isStalePoll = () => unmounted || stopped || authEpochRef.current !== epochAtStart;

    const interval = setInterval(() => {
      if (isStalePoll() || isPolling) {
        return;
      }

      if (Date.now() >= expiresAt) {
        stopped = true;
        clearInterval(interval);
        void clearPendingAuthPin().finally(() => {
          if (unmounted || authEpochRef.current !== epochAtStart) {
            return;
          }
          updateAuthPin(undefined);
          setState((current) => ({
            ...current,
            stage: "auth",
            problem: "The Plex sign-in session expired before it completed. Start the sign-in again.",
          }));
        });
        return;
      }

      isPolling = true;
      void checkPlexAuthPin(authPin)
        .then(async (authToken) => {
          if (!authToken || isStalePoll()) {
            return;
          }

          stopped = true;
          clearInterval(interval);
          const result = await completePinSignIn(authPin, authToken, epochAtStart);
          if (result === "saved" && isMountedRef.current && authEpochRef.current === epochAtStart) {
            await reload();
          }
        })
        .catch((error) => {
          if (isStalePoll()) {
            return;
          }
          if (isInvalidPinError(error)) {
            stopped = true;
            clearInterval(interval);
            void clearPendingAuthPin().finally(() => {
              if (unmounted || authEpochRef.current !== epochAtStart) {
                return;
              }
              updateAuthPin(undefined);
              setState((current) => ({
                ...current,
                stage: "auth",
                problem: error instanceof Error ? error.message : String(error),
              }));
            });
          } else {
            // Keep polling on transient errors so browser completion still succeeds automatically.
            setState((current) => ({
              ...current,
              problem: error instanceof Error ? error.message : String(error),
            }));
          }
        })
        .finally(() => {
          isPolling = false;
        });
    }, 1500);

    return () => {
      unmounted = true;
      clearInterval(interval);
    };
  }, [authPin, completePinSignIn, reload, updateAuthPin]);

  const startSignIn = useCallback(async () => {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Starting Plex sign-in...",
    });

    const previousPin = authPinRef.current;
    const epochAtStart = ++authEpochRef.current;
    let pinActivated = false;

    try {
      const pin = await createPlexAuthPin();
      if (authEpochRef.current !== epochAtStart) {
        return;
      }
      await savePendingAuthPin(pin);
      if (authEpochRef.current !== epochAtStart) {
        return;
      }
      updateAuthPin(pin);
      pinActivated = true;
      setState((current) => ({
        ...current,
        stage: "waiting-auth",
        problem: undefined,
      }));
      await open(pin.authUrl);
      toast.style = Toast.Style.Success;
      toast.title = "Finish Plex sign-in in your browser";
    } catch (error) {
      if (!pinActivated && isMountedRef.current && authEpochRef.current === epochAtStart && previousPin) {
        if (isPendingAuthPinExpired(previousPin)) {
          await clearPendingAuthPin();
          if (isMountedRef.current && authEpochRef.current === epochAtStart) {
            updateAuthPin(undefined);
            setState((current) => ({
              ...current,
              stage: "auth",
              problem: "The Plex sign-in session expired before it completed. Start the sign-in again.",
            }));
          }
        } else {
          // Clone to restart the polling effect under the current authEpochRef so checks resume.
          updateAuthPin({ ...previousPin });
        }
      }
      toast.style = Toast.Style.Failure;
      toast.title = "Could not start Plex sign-in";
      toast.message = error instanceof Error ? error.message : String(error);
    }
  }, [updateAuthPin]);

  const cancelSignIn = useCallback(async () => {
    authEpochRef.current += 1;
    await clearPendingAuthPin();
    updateAuthPin(undefined);
    await reload();
  }, [reload, updateAuthPin]);

  const resetSetup = useCallback(async () => {
    authEpochRef.current += 1;
    await clearManagedConfiguration();
    updateAuthPin(undefined);
    await reload();
  }, [reload, updateAuthPin]);

  const chooseLibrary = useCallback(
    async (library: LibrarySection, server?: PlexServerResource, connectionUri?: string) => {
      const toast = await showToast({
        style: Toast.Style.Animated,
        title: `Saving ${library.title}...`,
      });

      try {
        if (server?.connections.length) {
          await saveSelectedServer(server, connectionUri);
        }
        await saveSelectedLibrary(library);
        toast.style = Toast.Style.Success;
        toast.title = `${library.title} selected`;

        if (props.onConfigured) {
          await props.onConfigured();
        } else {
          await reload();
        }
      } catch (error) {
        toast.style = Toast.Style.Failure;
        toast.title = "Could not save music library";
        toast.message = error instanceof Error ? error.message : String(error);
      }
    },
    [props.onConfigured, reload],
  );

  if (state.stage === "library-selection") {
    return (
      <List
        isLoading={state.isLoading}
        navigationTitle={props.navigationTitle}
        searchBarPlaceholder="Choose a Plex music library"
      >
        {state.isLoading && state.serverLibraries.length === 0 ? (
          <List.EmptyView icon={Icon.MagnifyingGlass} title="Searching for libraries, please wait" />
        ) : state.serverLibraries.length === 0 ? (
          <List.EmptyView
            icon={Icon.Network}
            title="No Plex Libraries Found"
            description={setupDescription(state.status, state.problem)}
            actions={
              <ActionPanel>
                <Action title="Refresh Libraries" icon={Icon.ArrowClockwise} onAction={() => void reload()} />
                <Action title="Sign in Again" icon={Icon.Person} onAction={() => void startSignIn()} />
                <PreferencesAction />
              </ActionPanel>
            }
          />
        ) : null}
        {state.serverLibraries.map(({ server, libraries, connectionUri }) => (
          <List.Section key={server.clientIdentifier} title={server.name} subtitle={connectionUri}>
            {libraries.map((library) => (
              <List.Item
                key={`${server.clientIdentifier}:${library.key}`}
                icon={Icon.Music}
                title={library.title}
                accessories={[
                  ...(state.status?.selectedLibrary === library.key
                    ? [
                        {
                          icon: {
                            source: Icon.CheckCircle,
                            tintColor: Color.Green,
                          },
                        },
                      ]
                    : []),
                  ...(library.totalSize !== undefined ? [{ text: `${library.totalSize} artists` }] : []),
                ]}
                actions={
                  <ActionPanel>
                    <Action
                      title="Use This Library"
                      icon={Icon.CheckCircle}
                      onAction={() => void chooseLibrary(library, server, connectionUri)}
                    />
                    <Action title="Refresh Libraries" icon={Icon.ArrowClockwise} onAction={() => void reload()} />
                    <Action title="Reset Setup" icon={Icon.Trash} onAction={() => void resetSetup()} />
                    <PreferencesAction />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ))}
      </List>
    );
  }

  const title =
    state.stage === "waiting-auth"
      ? "Waiting for Plex Sign-In"
      : state.stage === "plexamp"
        ? "Check Plexamp Connection"
        : "Sign in to Plex";
  const description =
    state.stage === "waiting-auth"
      ? [
          visibleProblem(state.problem),
          "Finish signing in to Plex in your browser, then return here. Plexamp checks automatically, or press return to check now.",
        ]
          .filter(Boolean)
          .join("\n\n")
      : state.stage === "auth"
        ? [visibleProblem(state.problem), "Press return to sign in to Plex"].filter(Boolean).join("\n\n")
        : setupDescription(state.status, visibleProblem(state.problem));

  return (
    <List isLoading={state.isLoading} navigationTitle={props.navigationTitle}>
      <List.EmptyView
        icon={state.stage === "plexamp" ? Icon.Warning : Icon.Person}
        title={title}
        description={description}
        actions={
          <ActionPanel>
            {state.stage === "waiting-auth" ? (
              <>
                <Action title="Check Sign-In Status" icon={Icon.ArrowClockwise} onAction={() => void reload()} />
                <Action
                  title="Open Plex Sign-In in Browser"
                  icon={Icon.Globe}
                  onAction={() => authPin && void open(authPin.authUrl)}
                />
                <Action title="Start New Sign-In" icon={Icon.Person} onAction={() => void startSignIn()} />
                <Action title="Cancel Sign-In" icon={Icon.XMarkCircle} onAction={() => void cancelSignIn()} />
              </>
            ) : (
              <>
                <Action title="Sign in to Plex" icon={Icon.Person} onAction={() => void startSignIn()} />
                <Action title="Refresh Setup" icon={Icon.ArrowClockwise} onAction={() => void reload()} />
              </>
            )}
            <Action title="Reset Saved Setup" icon={Icon.Trash} onAction={() => void resetSetup()} />
            <PreferencesAction />
          </ActionPanel>
        }
      />
    </List>
  );
}
