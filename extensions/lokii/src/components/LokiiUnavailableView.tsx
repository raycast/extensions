import {
  Action,
  ActionPanel,
  Icon,
  Keyboard,
  List,
  Toast,
  showToast,
} from "@raycast/api";
import { LOKII_BREW_COMMAND, LOKII_RELEASES_URL } from "../lib/lokii-handoff";
import { StartLokiiOutcome } from "../lib/search-session";

interface LokiiUnavailableViewProps {
  reason: "not-running" | "not-installed";
  onStartLokii: (mode: "background" | "visible") => Promise<StartLokiiOutcome>;
  onRetry: () => void;
}

export function LokiiUnavailableView({
  reason,
  onStartLokii,
  onRetry,
}: LokiiUnavailableViewProps) {
  const handleLaunch = async (
    mode: "background" | "visible",
    labels: {
      animatedTitle: string;
      timeoutTitle: string;
      timeoutMessage: string;
      failTitle: string;
    },
  ) => {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: labels.animatedTitle,
    });
    const outcome = await onStartLokii(mode);
    if (outcome.ok) {
      toast.style = Toast.Style.Success;
      toast.title = "Lokii Is Ready";
      return;
    }
    toast.style = Toast.Style.Failure;
    if (outcome.reason === "timeout") {
      toast.title = labels.timeoutTitle;
      toast.message = labels.timeoutMessage;
    } else if (outcome.reason === "not-installed") {
      toast.title = "Lokii Is Not Installed";
      toast.message = "Install the Lokii macOS app and retry.";
    } else {
      toast.title = labels.failTitle;
      toast.message = outcome.message;
    }
  };

  if (reason === "not-running") {
    return (
      <List.EmptyView
        icon={Icon.Power}
        title="Lokii Is Not Running"
        description="Start Lokii in the background to enable sub-millisecond file search in Raycast."
        actions={
          <ActionPanel>
            <Action
              title="Start Lokii in Background"
              icon={Icon.Play}
              onAction={() =>
                handleLaunch("background", {
                  animatedTitle: "Starting Lokii…",
                  timeoutTitle: "Timed Out Waiting for Lokii",
                  timeoutMessage:
                    "Lokii is taking longer to start. Open Lokii directly or retry.",
                  failTitle: "Failed to Start Lokii",
                })
              }
            />
            <Action
              title="Open Lokii"
              icon={Icon.Window}
              onAction={() =>
                handleLaunch("visible", {
                  animatedTitle: "Opening Lokii…",
                  timeoutTitle: "Lokii Opened, Socket Not Ready Yet",
                  timeoutMessage:
                    "Press Retry Connection once indexing finishes initializing.",
                  failTitle: "Failed to Open Lokii",
                })
              }
            />
            <Action
              title="Retry Connection"
              icon={Icon.ArrowClockwise}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              onAction={onRetry}
            />
          </ActionPanel>
        }
      />
    );
  }

  return (
    <List.EmptyView
      icon="icon.png"
      title="Lokii Is Not Installed"
      description="Install the Lokii macOS app to search local, external, and network volumes in milliseconds."
      actions={
        <ActionPanel>
          <Action.OpenInBrowser
            title="Download Lokii"
            url={LOKII_RELEASES_URL}
          />
          <Action.CopyToClipboard
            title="Copy Homebrew Install Command"
            content={LOKII_BREW_COMMAND}
          />
          <Action
            title="Retry Connection"
            icon={Icon.ArrowClockwise}
            shortcut={Keyboard.Shortcut.Common.Refresh}
            onAction={onRetry}
          />
        </ActionPanel>
      }
    />
  );
}
