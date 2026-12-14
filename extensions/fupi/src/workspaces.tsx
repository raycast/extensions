import { Action, ActionPanel, Icon, showToast, Toast } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { chooseWorkspace, listWorkspaces, Workspace } from "./api";

/**
 * For useCachedPromise: runs fn, taking the workspace id as an argument only so
 * each workspace keeps its own cache and one never shows another's data.
 */
export const perWorkspace =
  <T,>(fn: () => Promise<T>) =>
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  (_workspaceId: string) =>
    fn();

const label = (w: Workspace) => (w.own ? `${w.name} (Yours)` : w.name);

/**
 * The workspaces the account can work in, and the one in use. Most accounts
 * have only their own, and an API key only ever sees its own, so callers show
 * a choice only when there is more than one.
 */
export function useWorkspaces(onSwitched?: () => void) {
  const { data, revalidate, mutate } = useCachedPromise(listWorkspaces, [], {
    keepPreviousData: true,
    // A nice-to-have: never let it get in the way of the links.
    onError: () => undefined,
  });
  const workspaces = data ?? [];
  const current = workspaces.find((w) => w.current);

  async function switchTo(w: Workspace) {
    if (w.current) return;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: `Switching to ${w.name}...`,
    });
    try {
      // Fupi keeps the choice for this sign-in, so widgets and AI tools follow.
      await mutate(chooseWorkspace(w.own ? null : w.id), {
        optimisticUpdate: (list) =>
          list?.map((x) => ({ ...x, current: x.id === w.id })),
      });
      toast.style = Toast.Style.Success;
      toast.title = `Now working in ${w.name}`;
      onSwitched?.();
    } catch (e) {
      await showFailureToast(e, { title: "Could not switch workspace" });
      revalidate();
    }
  }

  return {
    workspaces,
    current,
    /** True when the account can choose between workspaces. */
    many: workspaces.length > 1,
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
