import {
  Action,
  ActionPanel,
  environment,
  Icon,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { useEffect, useState } from "react";
import { inspectWindowEligibility, listDisplays } from "swift:../swift";

interface Display {
  number: number;
  id: number;
  uuid: string;
  name: string;
  primary: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  workX: number;
  workY: number;
  workWidth: number;
  workHeight: number;
  pixelWidth: number;
  pixelHeight: number;
}

export default function Command() {
  const [displays, setDisplays] = useState<Display[]>([]);
  const [isLoading, setIsLoading] = useState(true);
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
    listDisplays()
      .then((raw) => {
        if (!cancelled) setDisplays(JSON.parse(raw));
      })
      .catch((error) => {
        if (!cancelled)
          void showToast({
            style: Toast.Style.Failure,
            title: "Unable to list displays",
            message: String(error),
          });
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);
  return (
    <List
      isLoading={isLoading}
      isShowingDetail
      searchBarPlaceholder="Find a display"
    >
      <List.EmptyView
        title="No Displays Available"
        description="Run this command inside Raycast in an active macOS desktop session."
        icon={Icon.Monitor}
      />
      {displays.map((display) => (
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
                      await showToast({
                        style: Toast.Style.Failure,
                        title: "Window inspection failed",
                        message: String(error),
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
