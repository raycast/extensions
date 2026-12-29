import {
  List,
  ActionPanel,
  Action,
  getPreferenceValues,
  openExtensionPreferences,
} from "@raycast/api";
import { requestError } from "./request-error";
import { useRef, useState } from "react";
import { usePromise } from "@raycast/utils";
type Project = { id: string; name: string; platform: string | null };
type Row = {
  id: string;
  keyword: string;
  country: string;
  position: number | null;
  delta7d: number | null;
};
const base = "https://dashboard.applaunchflow.com";
async function api<T>(path: string, signal: AbortSignal): Promise<T> {
  const { apiKey } = getPreferenceValues<Preferences>();
  const res = await fetch(base + "/api/v1/" + path, {
    signal,
    redirect: "error",
    headers: { Authorization: "Bearer " + apiKey.trim() },
  });
  if (!res.ok) throw await requestError(res);
  return ((await res.json()) as { data: T }).data;
}
function useItems<T>(path: string) {
  const abortable = useRef<AbortController | null>(null);
  const { data, error, isLoading, revalidate } = usePromise(
    async (endpoint: string) => {
      const all: T[] = [];
      let cursor: string | null = null;
      do {
        const batch: {
          projects?: T[];
          rows?: T[];
          nextCursor?: string | null;
        } = await api(
          endpoint + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
          abortable.current!.signal,
        );
        all.push(...(batch.projects ?? batch.rows ?? []));
        cursor = batch.nextCursor ?? null;
      } while (cursor);
      return all;
    },
    [path],
    { abortable, onError: () => undefined },
  );
  return {
    items: error || isLoading ? [] : (data ?? []),
    error: error?.message,
    loading: isLoading,
    revalidate,
  };
}
function Failure({ message, retry }: { message: string; retry: () => void }) {
  return (
    <List.EmptyView
      title={message.split("\n")[0]}
      description={message.split("\n")[1]}
      actions={
        <ActionPanel>
          <Action title="Retry" onAction={retry} />
          <Action
            title="Open Extension Preferences"
            onAction={openExtensionPreferences}
          />
        </ActionPanel>
      }
    />
  );
}
function Keywords({ project }: { project: Project }) {
  const [store, change] = useState(
    /android|google.play/i.test(project.platform ?? "")
      ? "google_play"
      : "app_store",
  );
  const { items, error, loading, revalidate } = useItems<Row>(
    "keywords?projectId=" +
      encodeURIComponent(project.id) +
      "&storeProvider=" +
      store,
  );
  return (
    <List
      navigationTitle={project.name}
      isLoading={loading}
      searchBarPlaceholder="Filter tracked keywords"
      searchBarAccessory={
        <List.Dropdown tooltip="Store" value={store} onChange={change}>
          <List.Dropdown.Item title="App Store" value="app_store" />
          <List.Dropdown.Item title="Google Play" value="google_play" />
        </List.Dropdown>
      }
    >
      {error ? (
        <Failure message={error} retry={revalidate} />
      ) : (
        <List.EmptyView title="No tracked keywords found" />
      )}
      {items.map((row) => (
        <List.Item
          key={row.id}
          title={row.keyword}
          subtitle={row.country}
          accessories={[
            {
              text:
                row.delta7d == null
                  ? ""
                  : (row.delta7d > 0 ? "+" : "") + row.delta7d + " in 7d",
            },
            { text: row.position ? "#" + row.position : "Unranked" },
          ]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser
                title="Open Intelligence"
                url={
                  base +
                  "/intelligence?projectId=" +
                  encodeURIComponent(project.id)
                }
              />
              <Action.CopyToClipboard
                title="Copy Keyword"
                content={row.keyword}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
export default function Projects() {
  const { items, error, loading, revalidate } =
    useItems<Project>("projects?limit=100");
  return (
    <List
      isLoading={loading}
      searchBarPlaceholder="Search AppLaunchFlow projects"
    >
      {error ? (
        <Failure message={error} retry={revalidate} />
      ) : (
        <List.EmptyView title="No projects found" />
      )}
      {items.map((p) => (
        <List.Item
          key={p.id}
          title={p.name || "Untitled"}
          subtitle={p.platform || ""}
          actions={
            <ActionPanel>
              <Action.Push
                title="Show Tracked Keywords"
                target={<Keywords project={p} />}
              />
              <Action.OpenInBrowser
                title="Open Project"
                url={base + "/app/" + encodeURIComponent(p.id)}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
