import { Action, ActionPanel, Icon, List, open } from "@raycast/api";
import { VITALS_DOWNLOAD, VITALS_SITE, VitalsMissingError } from "./vitals";

/** What a list shows when Vitals can't answer: not installed, not running, or something it said. */
export function VitalsError({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  if (error instanceof VitalsMissingError) {
    return (
      <List.EmptyView
        icon={{ source: "icon.png" }}
        title="Vitals isn't installed"
        description="This extension asks the Vitals app, an Activity Monitor alternative for Mac. Get it, or try it free for 3 days."
        actions={
          <ActionPanel>
            <Action.OpenInBrowser title="Download Free Trial" url={VITALS_DOWNLOAD} />
            <Action.OpenInBrowser title="Visit Vitalsmac.com" url={VITALS_SITE} />
          </ActionPanel>
        }
      />
    );
  }
  const notRunning = /not running|didn't answer|isn't running|no reading/i.test(error.message);
  return (
    <List.EmptyView
      icon={Icon.ExclamationMark}
      title={notRunning ? "Vitals isn't answering" : "Vitals couldn't answer"}
      description={error.message}
      actions={
        <ActionPanel>
          {notRunning && <Action title="Open Vitals" icon={Icon.AppWindow} onAction={() => open("vitals://open")} />}
          {onRetry && <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />}
        </ActionPanel>
      }
    />
  );
}

/** A line saying how fresh the figures are, for a list's section subtitle. */
export function measuredText(seconds?: number): string {
  if (seconds === undefined) return "";
  if (seconds < 5) return "just now";
  if (seconds < 60) return `${seconds}s ago`;
  return `${Math.round(seconds / 60)}m ago`;
}
