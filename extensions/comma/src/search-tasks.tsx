import {
  Action,
  ActionPanel,
  Icon,
  LaunchType,
  List,
  launchCommand,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import { searchQuery } from "./lib/api";
import { taskLink } from "./lib/links";
import { loadTaskPage, type TaskCursor, type TaskRow } from "./lib/search";
import { CommaActions } from "./actions";
import { runtime } from "./runtime";

type Gate = "ready" | "signed_out" | "choose_workspace";

const SEARCH_PLACEHOLDER = "Search your Tasks";

async function openCommand(name: string, label: string) {
  try {
    await launchCommand({ name, type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, {
      title: `Could not open ${label}`,
      message: `Make sure ${label} is enabled in Raycast.`,
    });
  }
}

export default function SearchTasks() {
  const [searchText, setSearchText] = useState("");
  const [gate, setGate] = useState<Gate>("ready");
  const query = searchQuery(searchText);

  const { data, isLoading, error, pagination, revalidate } = useCachedPromise(
    (activeQuery: string) =>
      async (options: { page: number; cursor?: TaskCursor }) => {
        const { api, store } = runtime();
        const outcome = await loadTaskPage(
          { store, api },
          activeQuery,
          options.cursor,
        );
        if (outcome.kind === "signed_out") {
          setGate("signed_out");
          return { data: [] as TaskRow[], hasMore: false };
        }
        if (outcome.kind === "choose_workspace") {
          setGate("choose_workspace");
          return { data: [] as TaskRow[], hasMore: false };
        }
        setGate("ready");
        return {
          data: outcome.rows,
          hasMore: outcome.hasMore,
          cursor: outcome.cursor,
        };
      },
    [query],
    {
      keepPreviousData: true,
      onError: (err) => {
        void showFailureToast(err, {
          title: query ? "Could not search Tasks" : "Could not load Tasks",
        });
      },
    },
  );

  const onDisconnected = () => {
    setGate("signed_out");
    void revalidate();
  };

  if (gate === "signed_out")
    return (
      <List searchBarPlaceholder={SEARCH_PLACEHOLDER}>
        <List.EmptyView
          icon={Icon.Link}
          title="Connect Comma to see your Tasks"
          description="Press Return to connect, then confirm in the Comma app."
          actions={
            <ActionPanel>
              <Action
                title="Connect Comma"
                icon={Icon.Link}
                onAction={() => void openCommand("connect", "Connect Comma")}
              />
              <CommaActions connected={false} />
            </ActionPanel>
          }
        />
      </List>
    );

  if (gate === "choose_workspace")
    return (
      <List searchBarPlaceholder={SEARCH_PLACEHOLDER}>
        <List.EmptyView
          icon={Icon.Building}
          title="Choose a Workspace"
          description="Press Return to choose the Workspace."
          actions={
            <ActionPanel>
              <Action
                title="Switch Workspace"
                icon={Icon.Building}
                onAction={() =>
                  void openCommand("switch-workspace", "Switch Workspace")
                }
              />
              <CommaActions onDisconnected={onDisconnected} />
            </ActionPanel>
          }
        />
      </List>
    );

  const hasError = Boolean(error) && !isLoading;
  const rows = error ? [] : (data ?? []);
  const { scheme } = runtime();

  return (
    <List
      isLoading={isLoading}
      searchBarPlaceholder={SEARCH_PLACEHOLDER}
      onSearchTextChange={setSearchText}
      throttle
      pagination={query ? undefined : pagination}
      actions={
        <ActionPanel>
          <CommaActions
            connected={!isLoading || rows.length > 0}
            onDisconnected={onDisconnected}
          />
        </ActionPanel>
      }
    >
      {hasError && (
        <List.EmptyView
          icon={Icon.Warning}
          title={query ? "Could not search Tasks" : "Could not load Tasks"}
          description="Press Return to try again."
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <CommaActions onDisconnected={onDisconnected} />
            </ActionPanel>
          }
        />
      )}
      {!hasError && !isLoading && query && rows.length === 0 && (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No Tasks found"
          actions={
            <ActionPanel>
              <CommaActions onDisconnected={onDisconnected} />
            </ActionPanel>
          }
        />
      )}
      {!hasError && !isLoading && !query && rows.length === 0 && (
        <List.EmptyView
          icon={Icon.Tray}
          title="No Tasks yet"
          description="Use Ask Comma or open Comma to start one."
          actions={
            <ActionPanel>
              <CommaActions onDisconnected={onDisconnected} />
            </ActionPanel>
          }
        />
      )}
      {rows.map((row) =>
        row.kind === "hit" ? (
          <List.Item
            key={row.hit.conversationId}
            title={row.hit.title}
            subtitle={
              row.hit.matchedField === "content" && row.hit.snippet
                ? row.hit.snippet
                : undefined
            }
            actions={
              <ActionPanel>
                <Action.Open
                  title="Open in Comma"
                  icon={Icon.AppWindow}
                  target={taskLink(scheme, {
                    workspaceId: row.workspace.id,
                    groupId: row.hit.groupId,
                    conversationId: row.hit.conversationId,
                  })}
                />
                <CommaActions onDisconnected={onDisconnected} />
              </ActionPanel>
            }
          />
        ) : (
          <List.Item
            key={row.task.conversationId}
            title={row.task.title}
            accessories={
              row.task.status
                ? [{ tag: row.task.status.replaceAll("_", " ") }]
                : []
            }
            actions={
              <ActionPanel>
                <Action.Open
                  title="Open in Comma"
                  icon={Icon.AppWindow}
                  target={taskLink(scheme, {
                    workspaceId: row.workspace.id,
                    groupId: row.task.groupId,
                    conversationId: row.task.conversationId,
                  })}
                />
                <CommaActions onDisconnected={onDisconnected} />
              </ActionPanel>
            }
          />
        ),
      )}
    </List>
  );
}
