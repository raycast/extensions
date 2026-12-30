import { Action, ActionPanel, Icon, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { chooseWorkspace, listWorkspaces, Workspace } from "./api";

const label = (w: Workspace) =>
  w.own
    ? `${w.name} (Yours)`
    : w.role === "viewer"
      ? `${w.name} (View Only)`
      : w.name;

/**
 * The workspaces the account can work in, and the one in use. Most accounts
 * have only their own, and an API key only ever sees its own, so callers show
 * a choice only when there is more than one.
 *
 * Callers pass current.id to their reads (as the Workspace-Id header) and use
 * it in their cache keys, so each answer is cached under the workspace it came
 * from. current only changes once Fupi has confirmed a switch.
 */
export function useWorkspaces(onSwitched?: () => void) {
  const [switching, setSwitching] = useState(false);
  const { data, revalidate, mutate } = useCachedPromise(listWorkspaces, [], {
    keepPreviousData: true,
    // A nice-to-have: never let it get in the way of the links.
    onError: () => undefined,
  });
  const workspaces = data ?? [];
  const current = workspaces.find((w) => w.current);

  async function switchTo(w: Workspace) {
    if (w.current || switching) return;
    setSwitching(true);
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Switching to ${w.name}...`,
    });
    try {
      // Fupi keeps the choice for this sign-in, so widgets and AI tools follow.
      const chosen = await chooseWorkspace(w.own ? null : w.id);
      // Only now that Fupi has switched does the new workspace become current.
      await mutate(Promise.resolve(), {
        optimisticUpdate: (list) =>
          list?.map((x) => ({ ...x, current: x.id === chosen.id })),
        shouldRevalidateAfter: false,
      });
      toast.style = Toast.Style.Success;
      toast.title = `Now working in ${chosen.name}`;
      onSwitched?.();
    } catch (e) {
      await showFailureToast(e, { title: "Could not switch workspace" });
      revalidate();
    } finally {
      setSwitching(false);
    }
  }

  return {
    workspaces,
    current,
    /** True while a switch waits for Fupi. */
    switching,
    /** True when the account can choose between workspaces. */
    many: workspaces.length > 1,
    /** True when the account is a viewer here: it can read links but not change them. */
    viewOnly: current?.role === "viewer",
    /** Name of the workspace in use, when there is a choice to show. */
    currentName: workspaces.length > 1 ? current?.name : undefined,
    switchTo,
  };
}

export type Workspaces = ReturnType<typeof useWorkspaces>;

/** A Switch Workspace submenu, only for accounts in more than one workspace. */
export function SwitchWorkspaceAction({ ws }: { ws: Workspaces }) {
  if (!ws.many) return null;
  return (
    <ActionPanel.Submenu
      title="Switch Workspace"
      icon={Icon.TwoPeople}
      shortcut={{
        macOS: { modifiers: ["cmd", "shift"], key: "w" },
        Windows: { modifiers: ["ctrl", "shift"], key: "w" },
      }}
    >
      {ws.workspaces.map((w) => (
        <Action
          key={w.id}
          title={label(w)}
          icon={w.current ? Icon.CheckCircle : Icon.Circle}
          onAction={() => ws.switchTo(w)}
        />
      ))}
    </ActionPanel.Submenu>
  );
}
