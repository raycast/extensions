import { List, ActionPanel, Action, getPreferenceValues } from "@raycast/api";
import { useEffect, useState } from "react";
type Project = { id: string; name: string; platform: string };
type Row = {
  id: string;
  keyword: string;
  country: string;
  position: number | null;
  delta7d: number | null;
};
const base = "https://dashboard.applaunchflow.com";
async function api<T>(path: string, signal: AbortSignal): Promise<T> {
  const { apiKey } = getPreferenceValues<{ apiKey: string }>();
  const res = await fetch(base + "/api/v1/" + path, {
    signal,
    redirect: "error",
    headers: { Authorization: "Bearer " + apiKey.trim() },
  });
  if (!res.ok)
    throw Error("Check your API key and project access (" + res.status + ").");
  return ((await res.json()) as { data: T }).data;
}
function useItems<T>(path: string) {
  const [items, set] = useState<T[]>([]);
  const [error, fail] = useState("");
  const [loading, busy] = useState(true);
  useEffect(() => {
    const ctrl = new AbortController();
    async function load() {
      busy(true);
      fail("");
      set([]);
      let cursor: string | undefined;
      const all: T[] = [];
      do {
        const data: { projects?: T[]; rows?: T[]; nextCursor?: string } =
          await api(
            path + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
            ctrl.signal,
          );
        all.push(...(data.projects ?? data.rows ?? []));
        cursor = data.nextCursor;
      } while (cursor);
      if (!ctrl.signal.aborted) set(all);
    }
    load()
      .catch((e) => {
        if (!ctrl.signal.aborted) fail(e.message);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) busy(false);
      });
    return () => ctrl.abort();
  }, [path]);
  return { items, error, loading };
}
function Keywords({ project }: { project: Project }) {
  const [store, change] = useState("app_store");
  const { items, error, loading } = useItems<Row>(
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
      <List.EmptyView title={error || "No tracked keywords found"} />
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
  const { items, error, loading } = useItems<Project>("projects?limit=100");
  return (
    <List
      isLoading={loading}
      searchBarPlaceholder="Search AppLaunchFlow projects"
    >
      <List.EmptyView title={error || "No projects found"} />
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
