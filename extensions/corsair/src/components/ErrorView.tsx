import { Action, ActionPanel, Color, Icon, List } from "@raycast/api";

import { hubLinks } from "../lib/apps";
import { errorMessage } from "../lib/format";
import { NeedsRepoError } from "../lib/mcp";
import { SignInRequiredError } from "../lib/oauth";
import { CorsairSection } from "./actions";

const signedOut = (error: unknown) => error instanceof SignInRequiredError;

/** A first load that failed, shown in the list so it isn't mistaken for "nothing here". */
export function ErrorEmptyView({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  if (error instanceof NeedsRepoError) {
    return (
      <List.EmptyView
        icon={Icon.Folder}
        title="Not on your Corsair account yet"
        description={errorMessage(error)}
        actions={
          <ActionPanel>
            <Action.OpenInBrowser title="Open Corsair" url={hubLinks.home} icon={Icon.Link} />
            <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />
            <CorsairSection />
          </ActionPanel>
        }
      />
    );
  }
  return (
    <List.EmptyView
      icon={{ source: Icon.Warning, tintColor: Color.Orange }}
      title={signedOut(error) ? "Signed out of Corsair" : "Couldn't reach Corsair"}
      description={errorMessage(error)}
      actions={
        <ActionPanel>
          <Action title={signedOut(error) ? "Sign in" : "Try Again"} icon={Icon.ArrowClockwise} onAction={onRetry} />
          <CorsairSection />
        </ActionPanel>
      }
    />
  );
}

/** The same for a detail view. */
export function errorMarkdown(error: unknown) {
  return `## ${signedOut(error) ? "Signed out of Corsair" : "Couldn't reach Corsair"}\n\n${errorMessage(error)}\n\nPress ⌘R to try again.`;
}

export function RetryAction({ onRetry }: { onRetry: () => void }) {
  return <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />;
}
