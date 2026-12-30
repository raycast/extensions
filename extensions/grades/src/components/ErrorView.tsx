import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { CONNECT_URL } from "../lib/api";
import { PreferencesAction } from "./BusinessActions";

/** A failed load as an empty view with the message and the next steps. */
export function ErrorEmptyView(props: { error: Error; onRetry?: () => void }) {
  return (
    <List.EmptyView
      icon={Icon.Warning}
      title="Could Not Load From Grades.com"
      description={props.error.message}
      actions={
        <ActionPanel>
          {props.onRetry ? <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={props.onRetry} /> : null}
          <PreferencesAction />
          <Action.OpenInBrowser title="Create API Key" url={CONNECT_URL} />
        </ActionPanel>
      }
    />
  );
}

export function NoBusinessEmptyView() {
  return (
    <List.EmptyView
      icon={Icon.Building}
      title="No Businesses Yet"
      description="Your API key does not reach any business. Add or claim your business at my.grades.com, or create a key for your businesses."
      actions={
        <ActionPanel>
          <Action.OpenInBrowser title="Open Grades.com" url="https://my.grades.com" />
          <Action.OpenInBrowser title="Create API Key" url={CONNECT_URL} />
          <PreferencesAction />
        </ActionPanel>
      }
    />
  );
}
