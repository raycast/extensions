import {
  Action,
  ActionPanel,
  Detail,
  environment,
  getPreferenceValues,
  Icon,
  launchCommand,
  LaunchType,
  List,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { HEARTBEAT_FILE, highlightDisplay, killStrayOverlays, stopHighlight } from "./lib/highlight";
import { enumerateScreens, Screen, sortScreens } from "./lib/screens";
import { screenshotFlowErrorMessage } from "./lib/screenshot-flow";

function ignoreFileSystemError(action: () => void): void {
  try {
    action();
  } catch {
    return;
  }
}

async function loadDisplays(): Promise<Screen[]> {
  await killStrayOverlays();
  return enumerateScreens();
}

export default function Command() {
  const { displayOrder = "arrangement", builtInLast = true } = getPreferenceValues<Preferences>();
  const isMounted = useRef(true);
  const singleCaptureStarted = useRef(false);
  const lastHighlightedDisplay = useRef<number | undefined>(undefined);
  const heartbeatInterval = useRef<ReturnType<typeof setInterval> | undefined>(undefined);

  const stopHeartbeat = useCallback(() => {
    if (heartbeatInterval.current !== undefined) {
      clearInterval(heartbeatInterval.current);
      heartbeatInterval.current = undefined;
    }

    ignoreFileSystemError(() => unlinkSync(HEARTBEAT_FILE));
  }, []);

  const startHeartbeat = useCallback(() => {
    if (heartbeatInterval.current !== undefined) {
      return;
    }

    const writeHeartbeat = () => {
      ignoreFileSystemError(() => writeFileSync(HEARTBEAT_FILE, String(Date.now())));
    };

    ignoreFileSystemError(() => mkdirSync(environment.supportPath, { recursive: true }));

    writeHeartbeat();
    heartbeatInterval.current = setInterval(writeHeartbeat, 200);
  }, []);

  const runCapture = useCallback(
    async (screen: Screen, displayLabel: number) => {
      try {
        stopHighlight();
        stopHeartbeat();
        await launchCommand({
          name: "capture-and-paste",
          type: LaunchType.UserInitiated,
          context: { displayNumber: screen.displayNumber },
        });
      } catch (error) {
        if (isMounted.current) {
          startHeartbeat();
          highlightDisplay(screen.displayNumber, displayLabel);
        }
        await showFailureToast(error, { title: "Failed to Start Capture" });
      }
    },
    [startHeartbeat, stopHeartbeat],
  );

  const {
    data: rawScreens,
    error: loadError,
    isLoading,
  } = usePromise(loadDisplays, [], {
    onError: (error) => {
      const message = screenshotFlowErrorMessage(error);
      void showFailureToast(new Error(message), { title: "Failed to Find Displays" });
    },
  });

  const screens = useMemo(() => {
    if (!rawScreens || rawScreens.length <= 1) {
      return undefined;
    }

    const order = displayOrder === "system" ? "system" : "arrangement";
    return sortScreens(rawScreens, order, builtInLast);
  }, [rawScreens, displayOrder, builtInLast]);

  useEffect(() => {
    isMounted.current = true;
    startHeartbeat();

    return () => {
      isMounted.current = false;
      stopHeartbeat();
    };
  }, [startHeartbeat, stopHeartbeat]);

  useEffect(() => {
    if (rawScreens?.length === 1 && !singleCaptureStarted.current) {
      singleCaptureStarted.current = true;
      void runCapture(rawScreens[0], 1);
    }
  }, [rawScreens, runCapture]);

  useEffect(() => {
    const displayNumber = screens?.[0]?.displayNumber;

    if (displayNumber !== undefined && lastHighlightedDisplay.current === undefined) {
      lastHighlightedDisplay.current = displayNumber;
      highlightDisplay(displayNumber, 1);
    }
  }, [screens]);

  useEffect(() => {
    return () => {
      stopHighlight();
    };
  }, []);

  if (loadError) {
    return <Detail markdown={screenshotFlowErrorMessage(loadError)} />;
  }

  return (
    <List
      isLoading={isLoading || !screens}
      searchBarPlaceholder="Search displays..."
      onSelectionChange={(id) => {
        if (!screens || id === null) {
          lastHighlightedDisplay.current = undefined;
          stopHighlight();
          return;
        }

        const displayNumber = Number(id);
        const index = screens.findIndex((screen) => screen.displayNumber === displayNumber);
        if (index >= 0 && lastHighlightedDisplay.current !== displayNumber) {
          lastHighlightedDisplay.current = displayNumber;
          highlightDisplay(displayNumber, index + 1);
        }
      }}
    >
      {screens?.map((screen, index) => (
        <List.Item
          id={String(screen.displayNumber)}
          key={screen.displayNumber}
          title={index + 1 + " · " + (screen.name || "Display " + (index + 1))}
          subtitle={`${screen.width}x${screen.height}`}
          icon={Icon.Desktop}
          actions={
            <ActionPanel>
              <Action title="Capture & Paste" icon={Icon.Camera} onAction={() => runCapture(screen, index + 1)} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
