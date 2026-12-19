import { useMemo, useState } from "react";
import {
  Action,
  ActionPanel,
  Alert,
  closeMainWindow,
  confirmAlert,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  open,
  showInFinder,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, useFetch } from "@raycast/utils";

import { ApiError, apiSend, parseApi } from "./api";
import {
  ALL_SOURCES,
  apiBase,
  authHeaders,
  excludeTargets,
  fileSmbUrl,
  fileType,
  formatSize,
  Hit,
  networkErrorMessage,
  parentDir,
  preferencesIssue,
  SearchResponse,
  searchUrl,
  shareUrl,
  Source,
} from "./lib";
import { localPath } from "./mount";
import { SetupView } from "./setup-view";

interface Preferences {
  apiUrl?: string;
  apiToken?: string;
}

async function dontIndex(hit: Hit, target: { title: string; path: string }, onDone: () => void) {
  const { apiUrl = "", apiToken = "" } = getPreferenceValues<Preferences>();
  const what = target.title === "This File" ? `"${hit.name}"` : `everything in "${target.path}/"`;
  const confirmed = await confirmAlert({
    title: `Don't index ${what}?`,
    message:
      `It disappears from results now, and the next scan of ${hit.source} removes it from the index. ` +
      "Undo it in Manage Exclusions.",
    primaryAction: { title: "Don't Index", style: Alert.ActionStyle.Destructive },
  });
  if (!confirmed) return;
  try {
    await apiSend(apiUrl, apiToken, "POST", "/api/v1/exclusions", { source: hit.source, path: target.path });
    await showToast({ style: Toast.Style.Success, title: "Excluded", message: `${hit.source}/${target.path}` });
    onDone();
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't exclude" });
  }
}

function HitActions({ hit, sources, onExcluded }: { hit: Hit; sources: Map<string, Source>; onExcluded: () => void }) {
  const { apiUrl = "" } = getPreferenceValues<Preferences>();
  const share = shareUrl(hit.source, sources.get(hit.source), apiUrl);
  const smbUrl = hit.smbUrl ?? (share ? fileSmbUrl(share, hit.relPath) : null);

  async function withLocalPath(title: string, run: (path: string) => Promise<void>) {
    try {
      await run(await localPath(hit.source, share, hit.relPath, hit.mountPath));
    } catch (error) {
      await showFailureToast(error, { title });
    }
  }

  return (
    <ActionPanel>
      <Action
        title={hit.kind === "video" ? "Play" : "Open"}
        icon={hit.kind === "video" ? Icon.Play : Icon.Document}
        onAction={() =>
          withLocalPath("Couldn't open", async (path) => {
            await open(path);
            await closeMainWindow();
          })
        }
      />
      <Action
        title="Show in Finder"
        icon={Icon.Finder}
        shortcut={{ modifiers: ["cmd"], key: "return" }}
        onAction={() => withLocalPath("Couldn't show in Finder", (path) => showInFinder(path))}
      />
      <ActionPanel.Section>
        {hit.mountPath && (
          <Action.CopyToClipboard title="Copy Path" content={hit.mountPath} shortcut={Keyboard.Shortcut.Common.Copy} />
        )}
        {smbUrl && (
          <Action.CopyToClipboard
            title="Copy SMB URL"
            content={smbUrl}
            shortcut={{ modifiers: ["cmd", "shift"], key: "u" }}
          />
        )}
        <Action.CopyToClipboard title="Copy Name" content={hit.name} shortcut={Keyboard.Shortcut.Common.CopyName} />
      </ActionPanel.Section>
      <ActionPanel.Section>
        <ActionPanel.Submenu title="Don't Index…" icon={Icon.EyeDisabled} shortcut={{ modifiers: ["ctrl"], key: "x" }}>
          {excludeTargets(hit.relPath).map((target) => (
            <Action
              key={target.path}
              title={target.title}
              icon={target.title === "This File" ? Icon.Document : Icon.Folder}
              onAction={() => dontIndex(hit, target, onExcluded)}
            />
          ))}
        </ActionPanel.Submenu>
      </ActionPanel.Section>
    </ActionPanel>
  );
}

export default function Command() {
  const { apiUrl = "", apiToken = "" } = getPreferenceValues<Preferences>();
  const prefsIssue = preferencesIssue(apiUrl, apiToken);
  const headers = prefsIssue ? {} : authHeaders(apiToken);
  const [query, setQuery] = useState("");
  const [source, setSource] = useState(ALL_SOURCES);

  // The sources call doubles as the connection check: its failures show the setup screen.
  const {
    data: sourceList,
    error: connectError,
    revalidate: recheck,
  } = useFetch(`${apiBase(apiUrl)}/api/v1/sources`, {
    headers,
    execute: !prefsIssue,
    parseResponse: (res) => parseApi<{ sources: Source[] }>(res),
    onError: () => undefined,
  });
  const sources = useMemo(() => new Map((sourceList?.sources ?? []).map((s) => [s.name, s])), [sourceList]);

  const searching = query.trim() !== "";
  const {
    data,
    isLoading,
    revalidate: research,
  } = useFetch(searchUrl(apiUrl, query, source), {
    headers,
    execute: searching && !prefsIssue && !connectError,
    keepPreviousData: true,
    parseResponse: (res) => parseApi<SearchResponse>(res),
    onError: (error) => {
      const shown = error instanceof ApiError ? error : new Error(networkErrorMessage(apiUrl, error));
      void showFailureToast(shown, { title: "Search failed" });
    },
  });
  const hits = searching ? (data?.hits ?? []) : [];

  if (prefsIssue) return <SetupView issue={prefsIssue} />;
  if (connectError) {
    const issue =
      connectError instanceof ApiError
        ? { title: "The server answered with an error", detail: connectError.message }
        : { title: "Can't reach the server", detail: networkErrorMessage(apiUrl, connectError) };
    return <SetupView issue={issue} onRetry={recheck} />;
  }

  return (
    <List
      isLoading={searching && isLoading}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search videos and documents (typos, 日本語 and s02e05 work)"
      throttle
      searchBarAccessory={
        <List.Dropdown tooltip="Filter" storeValue onChange={setSource}>
          <List.Dropdown.Item title="All Files" value={ALL_SOURCES} />
          <List.Dropdown.Section title="Kind">
            <List.Dropdown.Item title="Videos" icon={Icon.FilmStrip} value="kind:video" />
            <List.Dropdown.Item title="Documents" icon={Icon.Book} value="kind:document" />
          </List.Dropdown.Section>
          <List.Dropdown.Section title="Source">
            {(sourceList?.sources ?? []).map((s) => (
              <List.Dropdown.Item key={s.name} title={s.name} icon={Icon.HardDrive} value={`source:${s.name}`} />
            ))}
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {!searching ? (
        <List.EmptyView icon={Icon.MagnifyingGlass} title="Search your videos and documents" />
      ) : (
        <>
          <List.EmptyView icon={Icon.MagnifyingGlass} title={isLoading ? "Searching…" : "Nothing found"} />
          <List.Section title="Results" subtitle={data ? `${data.estimatedTotalHits}` : undefined}>
            {hits.map((hit) => (
              <List.Item
                key={hit.id}
                icon={hit.kind === "video" ? Icon.FilmStrip : Icon.Book}
                title={hit.name}
                subtitle={parentDir(hit.relPath)}
                accessories={[
                  ...(hit.hasAss ? [{ icon: Icon.Text, tooltip: "Has .ass subtitles" }] : []),
                  ...(hit.kind === "video" ? [] : [{ text: fileType(hit.relPath) }]),
                  { text: formatSize(hit.sizeBytes) },
                  { tag: hit.source },
                ]}
                actions={<HitActions hit={hit} sources={sources} onExcluded={research} />}
              />
            ))}
          </List.Section>
        </>
      )}
    </List>
  );
}
