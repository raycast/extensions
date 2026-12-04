import { Action, ActionPanel, Icon, List, showToast, Toast } from "@raycast/api";
import { BloopError, openBloop as bringBloopForward } from "../lib/bloop";

const site = "https://bloop.email/";

/** The screen for when Bloop can't be asked: what's wrong, and the one thing that fixes it. */
export function SetupNeeded({ error, onRetry }: { error: BloopError; onRetry: () => void }) {
  const retry = <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={onRetry} />;
  const openBloop = <Action title="Open Bloop.email" icon={Icon.AppWindow} onAction={bringBloopForward} />;

  switch (error.problem) {
    case "not-installed":
      return (
        <List>
          <List.EmptyView
            icon={{ source: "icon.png" }}
            title="Bloop.email isn't installed"
            description="This extension reads and sends your mail through the Bloop.email app. Install it, then come back."
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Get Bloop.email" url={site} />
                {retry}
              </ActionPanel>
            }
          />
        </List>
      );
    case "app-store":
      return (
        <List>
          <List.EmptyView
            icon={{ source: "icon.png" }}
            title="Get Bloop.email from bloop.email"
            description="The Mac App Store's Bloop.email can't connect to Raycast: Apple doesn't let App Store apps include the command line this extension uses. The copy from bloop.email can."
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Get Bloop.email" url={site} />
                {retry}
              </ActionPanel>
            }
          />
        </List>
      );
    case "turned-off":
      return (
        <List>
          <List.EmptyView
            icon={Icon.Lock}
            title="Let Raycast use your mail"
            description="In Bloop.email, open Settings → Command Line and turn on “Let the command line use your mail”. Then try again."
            actions={
              <ActionPanel>
                {openBloop}
                {retry}
              </ActionPanel>
            }
          />
        </List>
      );
    case "outdated":
      return (
        <List>
          <List.EmptyView
            icon={Icon.Download}
            title="Update Bloop.email"
            description="This needs a newer Bloop.email. Choose Bloop.email → Check for Updates…, then try again."
            actions={
              <ActionPanel>
                {openBloop}
                {retry}
              </ActionPanel>
            }
          />
        </List>
      );
    default:
      return (
        <List>
          <List.EmptyView
            icon={Icon.Warning}
            title="Bloop.email isn't answering"
            description={error.message}
            actions={
              <ActionPanel>
                {retry}
                {openBloop}
              </ActionPanel>
            }
          />
        </List>
      );
  }
}

/** Whether an error is one the setup screen explains, rather than one a toast should. */
export function needsSetup(error: unknown): error is BloopError {
  return error instanceof BloopError && error.problem !== "failed";
}

/** For a list's `onError`: the setup screen shows setup problems, a toast everything else. */
export function toastUnlessSetup(title: string) {
  return (error: Error) => {
    if (!needsSetup(error)) showToast({ style: Toast.Style.Failure, title, message: error.message });
  };
}
