import {
  Action,
  ActionPanel,
  environment,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { inspectWindowEligibility, listDisplays } from "swift:../swift";
import { parseDisplays } from "./displays";

async function loadDisplays() {
  return parseDisplays(await listDisplays());
}

export default function Command() {
  const {
    data: displays = [],
    isLoading,
    error,
    revalidate,
  } = usePromise(loadDisplays, [], {
    failureToastOptions: { title: "Unable to List Displays" },
  });
  useEffect(() => {
    let cancelled = false;
    if (environment.isDevelopment) {
      void inspectWindowEligibility()
        .then((raw) => {
          if (!cancelled)
            console.info(`Window eligibility (read-only): ${raw}`);
        })
        .catch((error) => {
          if (!cancelled)
            console.warn(`Window inspection unavailable: ${String(error)}`);
        });
    }
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <List
      isLoading={isLoading}
      isShowingDetail={!error && displays.length > 0}
      searchBarPlaceholder="Find a display"
    >
      <List.EmptyView
        title={error ? "Unable to Load Displays" : "No Displays Available"}
        description={
          error
            ? "The display list could not be loaded. Try again using Retry."
            : "Run this command inside Raycast in an active macOS desktop session."
        }
        icon={error ? Icon.ExclamationMark : Icon.Monitor}
        actions={
          error ? (
            <ActionPanel>
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
            </ActionPanel>
          ) : undefined
        }
      />
      {(error ? [] : displays).map((display) => (
        <List.Item
          key={display.uuid || display.id}
          icon={Icon.Monitor}
          title={`${display.number}: ${display.name}`}
          accessories={[
            {
              text: display.primary
                ? "Primary"
                : `(${display.x}, ${display.y})`,
            },
          ]}
          detail={
            <List.Item.Detail
              markdown={`# ${display.name}\n\nDisplay **${display.number}**${display.primary ? " · Primary" : ""}\n\n- Logical size: ${display.width} × ${display.height} pt\n- Mode pixel size: ${display.pixelWidth} × ${display.pixelHeight}\n- Origin: (${display.x}, ${display.y}) pt\n- Work area: ${display.workWidth} × ${display.workHeight} pt at (${display.workX}, ${display.workY})\n- Session ID: ${display.id}\n- Display UUID: ${display.uuid || "Unavailable"}\n\nCoordinates start at the primary display’s top-left. Mode pixels describe the render buffer and can exceed the panel resolution under scaling. Negative coordinates are valid. Display numbers can change after reconnecting or rearranging displays. Mirrored outputs may appear as one logical display.`}
            />
          }
          actions={
            <ActionPanel>
              <Action.CopyToClipboard
                title="Copy Display Number"
                content={String(display.number)}
              />
              <Action.CopyToClipboard
                title="Copy Display UUID"
                content={display.uuid}
              />
              <Action
                title="Refresh Displays"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
                shortcut={Keyboard.Shortcut.Common.Refresh}
              />
              {environment.isDevelopment && (
                <Action
                  title="Inspect Window Eligibility"
                  icon={Icon.MagnifyingGlass}
                  shortcut={{ modifiers: ["cmd", "shift"], key: "i" }}
                  onAction={async () => {
                    try {
                      const raw = await inspectWindowEligibility();
                      console.info(`Window eligibility (read-only): ${raw}`);
                      await showToast({
                        style: Toast.Style.Success,
                        title: "Window inspection complete",
                        message:
                          "Read-only report is available in the extension logs.",
                      });
                    } catch (error) {
                      await showFailureToast(error, {
                        title: "Window Inspection Failed",
                      });
                    }
                  }}
                />
              )}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
