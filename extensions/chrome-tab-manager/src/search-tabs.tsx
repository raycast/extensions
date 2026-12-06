import { Icon, List } from "@raycast/api";
import { useState } from "react";
import { useBookmarks } from "./sources/bookmarks";
import { useOpenTabs } from "./sources/open-tabs";
import { useSavedTabs } from "./sources/saved-tabs";

type Filter = "all" | "open" | "saved" | "bookmarks";

const PLACEHOLDERS: Record<Filter, string> = {
  all: "Search tabs, saved tabs, and bookmarks...",
  open: "Search open tabs...",
  saved: "Search saved tabs...",
  bookmarks: "Search bookmarks...",
};

export default function Command() {
  // ドロップダウンは storeValue で前回の選択を覚える。最初の描画では "all" になる
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const show = (f: Filter) => filter === "all" || filter === f;

  const saved = useSavedTabs({ enabled: show("saved"), query });
  const open = useOpenTabs({
    enabled: show("open"),
    query,
    onShowSaved: () => setFilter("saved"),
    onSavedChange: saved.revalidate,
  });
  const bookmarks = useBookmarks({ enabled: show("bookmarks"), query });

  const sources = { open, saved, bookmarks };
  const active = filter === "all" ? [open, saved, bookmarks] : [sources[filter]];
  const isLoading = active.some((s) => s.isLoading);
  const matched = active.reduce((sum, s) => sum + s.matched, 0);

  // 1 種類だけならその画面を出す。All では、読み込めなかったものがあればその理由を優先して出す
  const emptyView =
    filter !== "all"
      ? sources[filter].emptyView
      : isLoading
        ? null
        : (active.find((s) => s.failed)?.emptyView ?? (
            <List.EmptyView icon={Icon.MagnifyingGlass} title="No Results" />
          ));

  return (
    <List
      isLoading={isLoading}
      filtering={false}
      onSearchTextChange={setQuery}
      searchBarPlaceholder={PLACEHOLDERS[filter]}
      searchBarAccessory={
        <List.Dropdown tooltip="Filter" storeValue value={filter} onChange={(value) => setFilter(value as Filter)}>
          <List.Dropdown.Item title="All" value="all" icon={Icon.BulletPoints} />
          <List.Dropdown.Section>
            <List.Dropdown.Item title="Open Tabs" value="open" icon={Icon.AppWindow} />
            <List.Dropdown.Item title="Saved Tabs" value="saved" icon={Icon.Tray} />
            <List.Dropdown.Item title="Bookmarks" value="bookmarks" icon={Icon.Bookmark} />
          </List.Dropdown.Section>
        </List.Dropdown>
      }
    >
      {matched === 0 ? emptyView : null}
      {show("open") ? open.sections : null}
      {show("saved") ? saved.sections : null}
      {show("bookmarks") ? bookmarks.sections : null}
    </List>
  );
}
