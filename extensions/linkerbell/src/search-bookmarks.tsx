import { Action, ActionPanel, closeMainWindow, Icon, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useMemo, useState } from "react";
import {
  browserIcon,
  callApi,
  isInstalled,
  listBookmarks,
  matchesAllWords,
  readState,
  type BrowserBookmark,
} from "./linkerbell";
import { ApiError, NotInstalled } from "./NotInstalled";

/** Enough to scroll through; typing narrows the rest down. Thousands of items make the launcher sluggish. */
const SHOWN = 300;

/** Search the bookmarks of all browser profiles and open one in its profile. */
export default function Command() {
  const [state] = useState(readState);
  const { data, isLoading, error, revalidate } = usePromise(listBookmarks, [], { onError: () => undefined }); // ApiError shows it, no toast
  const [search, setSearch] = useState("");
  const shown = useMemo(
    () => (data ?? []).filter((b) => matchesAllWords(search, [b.title, b.url, b.folder, b.profile])).slice(0, SHOWN),
    [data, search],
  );
  if (!isInstalled()) return <NotInstalled />;
  if (error && !isLoading) return <ApiError error={error} onRetry={revalidate} />;

  const openBookmark = async (b: BrowserBookmark, extra: Record<string, string> = {}) => {
    await closeMainWindow();
    await callApi("open", {
      url: b.url,
      ...(b.profileID ? { profile: b.profileID } : { browser: b.browser }),
      ...extra,
    });
  };

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Search bookmarks by title, address, folder or profile"
    >
      {shown.map((b, i) => (
        <List.Item
          key={`${i}|${b.browser}|${b.profileID ?? ""}|${b.folder}|${b.url}`}
          icon={browserIcon(state, b.browser, Icon.Bookmark)}
          title={b.title || b.host}
          subtitle={b.host}
          accessories={[{ text: b.folder }, ...(b.profile ? [{ tag: b.profile }] : [])]}
          actions={
            <ActionPanel>
              <Action title="Open in Its Profile" icon={Icon.Globe} onAction={() => openBookmark(b)} />
              <Action
                title="Open in New Window"
                icon={Icon.Window}
                shortcut={{ modifiers: ["cmd"], key: "return" }}
                onAction={() => openBookmark(b, { "new-window": "1" })}
              />
              <Action.CopyToClipboard title="Copy URL" content={b.url} />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
