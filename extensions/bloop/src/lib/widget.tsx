import { Action, ActionPanel, Color, Icon, launchCommand, LaunchType, showHUD, Widget } from "@raycast/api";
import * as bloop from "./bloop";

/**
 * Widgets run in the background. Asking a closed Bloop would open it, so a widget only asks the one
 * that's open, and says so otherwise.
 */
export async function fromOpenBloop<T>(work: () => Promise<T>): Promise<T> {
  if (!(await bloop.isBloopRunning())) throw new bloop.BloopError("Bloop.email isn't open.", "unreachable");
  return work();
}

/** Opens one of the extension's commands, saying so when it can't, as when it's turned off. */
export async function launch(name: string, context?: Record<string, unknown>, args?: Record<string, string>) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated, context, arguments: args });
  } catch (error) {
    await showHUD(`Couldn't open it: ${error instanceof Error ? error.message : error}`);
  }
}

export const openBloopAction = (
  <Action
    title="Open Bloop.email"
    icon={Icon.AppWindow}
    onAction={() => bloop.openBloop().catch(() => showHUD("Couldn't open Bloop.email"))}
  />
);

/** What a widget shows when it has nothing to: Bloop closed, not set up, or a failed load. */
export function problemState(error: Error | undefined): { title: string; subtitle: string } | undefined {
  if (!error) return undefined;
  const problem = error instanceof bloop.BloopError ? error.problem : "failed";
  switch (problem) {
    case "not-installed":
      return { title: "Bloop.email isn't installed", subtitle: "Get it from bloop.email" };
    case "app-store":
      return { title: "Needs Bloop.email from bloop.email", subtitle: "The App Store copy can't connect to Raycast" };
    case "turned-off":
      return { title: "Let Raycast use your mail", subtitle: "Bloop.email → Settings → Command Line" };
    case "outdated":
      return { title: "Update Bloop.email", subtitle: "This needs a newer Bloop.email" };
    case "unreachable":
      return { title: "Bloop.email isn't open", subtitle: "Open it to see your mail here" };
    default:
      return { title: "Couldn't load your mail", subtitle: error.message };
  }
}

/** The actions on a widget that has a problem: open Bloop, the one thing that fixes most of them. */
export const problemActions = <ActionPanel>{openBloopAction}</ActionPanel>;

/**
 * The top row of a list whose last refresh failed. The rows under it are the ones loaded before,
 * so it says they're out of date and how to fix it, rather than letting them pass for current.
 */
export function staleRow(error: Error, retry: () => void) {
  const problem = problemState(error) ?? { title: "Couldn't refresh", subtitle: error.message };
  return (
    <Widget.List.Item
      key="stale"
      id="stale"
      icon={{
        value: { source: Icon.Warning, tintColor: Color.Orange },
        tooltip: `${problem.subtitle}. Below is what it showed last.`,
      }}
      title={problem.title}
      actions={
        <ActionPanel>
          {openBloopAction}
          <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={retry} />
        </ActionPanel>
      }
    />
  );
}

export { Widget };
