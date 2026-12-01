import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  List,
  launchCommand,
  popToRoot,
  showHUD,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { Unauthorized, type ApiWorkspace } from "./lib/api";
import { CommaActions } from "./actions";
import { runtime } from "./runtime";

type WorkspaceLoad =
  | { kind: "signed_out" }
  | { kind: "ready"; workspaces: ApiWorkspace[]; chosen: string | undefined };

const SEARCH_PLACEHOLDER = "Search Workspaces";

export default function SwitchWorkspace() {
  const { data, isLoading, error, revalidate } = usePromise(
    async (): Promise<WorkspaceLoad> => {
      const { api, store } = runtime();
      const session = await store.session();
      if (!session) return { kind: "signed_out" };
      const chosen = (await store.workspace())?.id;
      try {
        const workspaces = await api(session.token).workspaces();
        return { kind: "ready", workspaces, chosen };
      } catch (err) {
        if (err instanceof Unauthorized) {
          if (await store.clearSessionIfTokenMatches(session.token)) {
            return { kind: "signed_out" };
          }
          const replacement = await store.session();
          if (!replacement) return { kind: "signed_out" };
        }
        throw err;
      }
    },
    [],
    {
      onError: (err) => {
        void showFailureToast(err, { title: "Could not load Workspaces" });
      },
    },
  );

  const onDisconnected = () => {
    void revalidate();
  };

  if (data?.kind === "signed_out")
    return (
      <List searchBarPlaceholder={SEARCH_PLACEHOLDER}>
        <List.EmptyView
          icon={Icon.Link}
          title="Connect Comma first"
          description="Press Return to connect, then confirm in the Comma app."
          actions={
            <ActionPanel>
              <Action
                title="Connect Comma"
                icon={Icon.Link}
                onAction={async () => {
                  try {
                    await launchCommand({
                      name: "connect",
                      type: LaunchType.UserInitiated,
                    });
                  } catch (err) {
                    await showFailureToast(err, {
                      title: "Could not open Connect Comma",
                      message: "Make sure Connect Comma is enabled in Raycast.",
                    });
                  }
                }}
              />
              <CommaActions connected={false} />
            </ActionPanel>
          }
        />
      </List>
    );

  const workspaces = data?.kind === "ready" ? data.workspaces : [];
  const chosen = data?.kind === "ready" ? data.chosen : undefined;

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={SEARCH_PLACEHOLDER}
      actions={
        <ActionPanel>
          <CommaActions
            connected={data?.kind === "ready"}
            onDisconnected={onDisconnected}
          />
        </ActionPanel>
      }
    >
      {error && !isLoading && (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load Workspaces"
          description="Press Return to try again."
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                onAction={() => void revalidate()}
              />
              <CommaActions onDisconnected={onDisconnected} />
            </ActionPanel>
          }
        />
      )}
      {!error && !isLoading && workspaces.length === 0 && (
        <List.EmptyView
          icon={Icon.Building}
          title="No Workspaces found"
          actions={
            <ActionPanel>
              <CommaActions onDisconnected={onDisconnected} />
            </ActionPanel>
          }
        />
      )}
      {workspaces.map((workspace) => (
        <List.Item
          key={workspace.id}
          title={workspace.name}
          icon={workspace.id === chosen ? Icon.CheckCircle : Icon.Circle}
          actions={
            <ActionPanel>
              <Action
                title="Use This Workspace"
                icon={Icon.Building}
                onAction={async () => {
                  await runtime().store.setWorkspace(workspace);
                  await showHUD(`Comma uses ${workspace.name}`);
                  await popToRoot();
                }}
              />
              <CommaActions onDisconnected={onDisconnected} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
