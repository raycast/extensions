import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { apiProblem, AUTOMATION_SETTINGS, STATE_PATH, WEBSITE } from "./linkerbell";

/** Friendly empty state when LinkerBell isn't installed or hasn't written its state yet. */
export function NotInstalled() {
  return (
    <List>
      <List.EmptyView
        icon={{ source: "icon.png" }}
        title="LinkerBell isn't running yet"
        description={`Install LinkerBell, the free browser picker for Mac, and start it once. It writes ${STATE_PATH.replace(/^\/Users\/[^/]+/, "~")}.`}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser title="Get LinkerBell" url={WEBSITE} icon={Icon.Download} />
          </ActionPanel>
        }
      />
    </List>
  );
}

const PROBLEMS = {
  automation: {
    icon: Icon.Lock,
    title: "Allow access to LinkerBell",
    description:
      "macOS asks once whether this launcher may control LinkerBell. Allow it in System Settings → Privacy & Security → Automation.",
  },
  timeout: {
    icon: Icon.Clock,
    title: "The browsers took too long",
    description: "A browser didn't answer LinkerBell in time. Try again in a moment.",
  },
  unreachable: {
    icon: Icon.ExclamationMark,
    title: "LinkerBell didn't answer",
    description: "Is LinkerBell running? Start it and try again.",
  },
};

/** Empty state for a failed AppleScript call to LinkerBell (tabs, bookmarks), with the way out. */
export function ApiError(props: { error: unknown; onRetry: () => void }) {
  const problem = apiProblem(props.error);
  return (
    <List>
      <List.EmptyView
        {...PROBLEMS[problem]}
        actions={
          <ActionPanel>
            {problem === "automation" && (
              <Action.Open title="Open Automation Settings" icon={Icon.Gear} target={AUTOMATION_SETTINGS} />
            )}
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={props.onRetry} />
          </ActionPanel>
        }
      />
    </List>
  );
}
