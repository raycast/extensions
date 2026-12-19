import { stat } from "node:fs/promises";
import { useMemo } from "react";
import {
  Action,
  ActionPanel,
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
  apiBase,
  authHeaders,
  isAnyReply,
  isExclusionResponse,
  isExclusionsResponse,
  isSourcesResponse,
  networkErrorMessage,
  preferencesIssue,
  shareUrl,
  Suggestion,
} from "./lib";
import { localPath } from "./mount";
import { SetupView } from "./setup-view";

interface Preferences {
  apiUrl?: string;
  apiToken?: string;
}

export default function Command() {
  const { apiUrl = "", apiToken = "" } = getPreferenceValues<Preferences>();
  const prefsIssue = preferencesIssue(apiUrl, apiToken);
  const { data, isLoading, error, revalidate } = useFetch(`${apiBase(apiUrl)}/api/v1/exclusions`, {
    headers: prefsIssue ? {} : authHeaders(apiToken),
    execute: !prefsIssue,
    parseResponse: (res) => parseApi(res, apiUrl, isExclusionsResponse),
    onError: () => undefined, // shown as the setup screen below
  });

  const { data: sourceList } = useFetch(`${apiBase(apiUrl)}/api/v1/sources`, {
    headers: prefsIssue ? {} : authHeaders(apiToken),
    execute: !prefsIssue,
    parseResponse: (res) => parseApi(res, apiUrl, isSourcesResponse),
    onError: () => undefined,
  });
  const sources = useMemo(
    () => (sourceList ? new Map(sourceList.sources.map((s) => [s.name, s])) : undefined),
    [sourceList],
  );

  /** Review before deciding: a folder opens in Finder showing its contents, a file is revealed. */
  async function openInFinder(source: string, path: string) {
    try {
      if (!sources) throw new Error("Still loading the server's list of shares: try again in a moment");
      const known = sources.get(source);
      const local = await localPath(source, shareUrl(source, known, apiUrl), path, known?.mountRoot);
      if ((await stat(local)).isDirectory()) await open(local);
      else await showInFinder(local);
    } catch (e) {
      await showFailureToast(e, { title: "Couldn't open in Finder" });
    }
  }

  function FinderAction({ source, path }: { source: string; path: string }) {
    return (
      <Action
        title="Open in Finder"
        icon={Icon.Finder}
        shortcut={{ modifiers: ["cmd"], key: "return" }}
        onAction={() => openInFinder(source, path)}
      />
    );
  }

  if (prefsIssue) return <SetupView issue={prefsIssue} />;
  if (error) {
    const issue =
      error instanceof ApiError
        ? { title: "The server answered with an error", detail: error.message }
        : { title: "Can't reach the server", detail: networkErrorMessage(apiUrl, error) };
    return <SetupView issue={issue} onRetry={revalidate} />;
  }

  async function run(title: string, action: () => Promise<unknown>, done: string) {
    try {
      await action();
      await showToast({ style: Toast.Style.Success, title: done });
      revalidate();
    } catch (e) {
      await showFailureToast(e, { title });
    }
  }

  /** No confirmation: undo is one step (the toast's Undo, or Index Again, puts it back for review). */
  async function exclude(s: Suggestion) {
    try {
      const { exclusion } = await apiSend(apiUrl, apiToken, "POST", "/api/v1/exclusions", isExclusionResponse, {
        source: s.source,
        path: s.path,
      });
      revalidate();
      await showToast({
        style: Toast.Style.Success,
        title: "Excluded",
        message: `${s.documents} documents hidden from results`,
        primaryAction: {
          title: "Undo",
          onAction: (toast) => {
            void toast.hide();
            void run(
              "Couldn't undo",
              () => apiSend(apiUrl, apiToken, "DELETE", `/api/v1/exclusions/${exclusion.id}`, isExclusionResponse),
              "Back in review",
            );
          },
        },
      });
    } catch (e) {
      await showFailureToast(e, { title: "Couldn't exclude" });
    }
  }

  const suggestions = data?.suggestions ?? [];
  const exclusions = data?.exclusions ?? [];
  return (
    <List isLoading={isLoading} searchBarPlaceholder="Filter folders and files">
      {!isLoading && suggestions.length === 0 && exclusions.length === 0 && (
        <List.EmptyView
          icon={Icon.CheckCircle}
          title="Nothing excluded"
          description={'Use "Don\'t Index…" (⌃X) on a search result to leave a file or folder out.'}
        />
      )}
      <List.Section title="Suggested" subtitle="code-heavy folders that still hold documents">
        {suggestions.map((s) => (
          <List.Item
            key={`${s.source}/${s.path}`}
            icon={Icon.LightBulb}
            title={s.path}
            subtitle={s.source}
            accessories={[{ text: `${s.documents} documents` }, { tag: `${Math.round(s.codeShare * 100)}% code` }]}
            actions={
              <ActionPanel>
                <Action title="Don't Index This Folder" icon={Icon.EyeDisabled} onAction={() => exclude(s)} />
                <FinderAction source={s.source} path={s.path} />
                <Action.CopyToClipboard
                  title="Copy Path"
                  content={`${s.source}/${s.path}`}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                />
                <Action
                  title="Dismiss Suggestion"
                  icon={Icon.XMarkCircle}
                  onAction={() =>
                    run(
                      "Couldn't dismiss",
                      () =>
                        apiSend(apiUrl, apiToken, "POST", "/api/v1/suggestions/dismiss", isAnyReply, {
                          source: s.source,
                          path: s.path,
                        }),
                      "Dismissed",
                    )
                  }
                />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
      <List.Section title="Not Indexed" subtitle="hidden from results; removed at each source's next scan">
        {exclusions.map((e) => (
          <List.Item
            key={e.id}
            icon={Icon.EyeDisabled}
            title={e.path}
            subtitle={e.source}
            accessories={[{ date: new Date(e.created * 1000), tooltip: "Excluded on" }]}
            actions={
              <ActionPanel>
                <Action
                  title="Index Again"
                  icon={Icon.Eye}
                  onAction={() =>
                    run(
                      "Couldn't include again",
                      () => apiSend(apiUrl, apiToken, "DELETE", `/api/v1/exclusions/${e.id}`, isExclusionResponse),
                      "Back in results",
                    )
                  }
                />
                <FinderAction source={e.source} path={e.path} />
              </ActionPanel>
            }
          />
        ))}
      </List.Section>
    </List>
  );
}
