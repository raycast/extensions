import { Color, Icon, closeMainWindow } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

import { AgentRow, execOrca, focusArgs, isUnseen, openOrca } from "./orca.ts";

/**
 * The icon is the row's state, whatever agent runs it: the agent has its own
 * tag on the right, and the state is what the list is read for.
 */
export function stateIcon(row: AgentRow): {
  value: { source: Icon; tintColor: Color };
  tooltip: string;
} {
  if (row.state === "waiting")
    return {
      value: { source: Icon.QuestionMarkCircle, tintColor: Color.Red },
      tooltip: "Waiting for input",
    };
  if (isUnseen(row))
    return {
      value: { source: Icon.CheckCircle, tintColor: Color.Green },
      tooltip: "Finished, not seen",
    };
  if (row.state === "working")
    return {
      value: { source: Icon.CircleProgress50, tintColor: Color.Blue },
      tooltip: "Working",
    };
  if (row.state === "done")
    return {
      value: { source: Icon.CheckCircle, tintColor: Color.SecondaryText },
      tooltip: "Finished",
    };
  return {
    value: { source: Icon.Terminal, tintColor: Color.SecondaryText },
    tooltip: row.agentIdentity ? "No state from Orca" : "Shell",
  };
}

/** "waiting 6m" reads better than a timestamp when the point is how long it has been stuck. */
export function waitedFor(since?: number): string | undefined {
  if (!since) return undefined;
  const minutes = Math.floor((Date.now() - since) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24
    ? `${hours}h ${minutes % 60}m`
    : `${Math.floor(hours / 24)}d`;
}

/** Says what `focusArgs` will do for the row. */
export function focusTitle(row: AgentRow): string {
  if (!row.chat) return "Switch to Terminal in Orca";
  const args = focusArgs(row);
  if (!args) return "Open Orca";
  return args[0] === "bot" ? "Open Chat in Orca" : "Open Worktree in Orca";
}

/** Shows the agent in Orca, brings the app to the front and closes Raycast. */
export async function focusRow(orcaPath: string, row: AgentRow) {
  try {
    const args = focusArgs(row);
    if (args) await execOrca(orcaPath, args);
    await openOrca();
    await closeMainWindow();
  } catch (error) {
    await showFailureToast(error, {
      title: row.chat
        ? "Could not open that chat"
        : "Could not switch to that terminal",
    });
  }
}

/**
 * Orca keeps the unread dot per worktree, so this clears it for every pane
 * there. Returns whether it worked, for the caller to reload.
 */
export async function markRowAsRead(
  orcaPath: string,
  row: AgentRow,
): Promise<boolean> {
  try {
    await execOrca(orcaPath, [
      "worktree",
      "set",
      "--worktree",
      `id:${row.worktreeId}`,
      "--read",
      "--json",
    ]);
    return true;
  } catch (error) {
    await showFailureToast(error, { title: "Could not mark as read" });
    return false;
  }
}
