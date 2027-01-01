import { useMemo, useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List, getPreferenceValues } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ErrorEmptyView, RuTrackerCommonSection } from "./components/CommonActions";
import { ForumTopicsView } from "./components/ForumTopicsView";
import { formatCount, formatRelativeAge, modShortcut } from "./lib/format";
import { getForumTree } from "./lib/service";
import type { ExtensionPreferences, ForumTreeItem } from "./lib/types";
import { useSessionVersion } from "./lib/use-session-version";

export default function BrowseForumsCommand() {
  const abortable = useRef<AbortController | undefined>(undefined);
  const sessionVersion = useSessionVersion();
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [refreshEpoch, setRefreshEpoch] = useState(0);

  const { data, error, isLoading } = usePromise(
    async (epoch: number, _sv: number) => {
      void _sv;
      const prefs = getPreferenceValues<ExtensionPreferences>();
      return getForumTree(prefs, {
        forceRefresh: epoch > 0,
        signal: abortable.current?.signal,
      });
    },
    [refreshEpoch, sessionVersion],
    {
      abortable,
      failureToastOptions: { title: "Failed to Load RuTracker Forums" },
    },
  );

  const handleRefresh = () => setRefreshEpoch((e) => e + 1);

  const tree = data?.tree;
  const parentNameById = useMemo(() => {
    const map = new Map<number, string>();
    for (const f of tree?.forums ?? []) {
      map.set(f.id, f.name);
    }
    return map;
  }, [tree]);

  const groupedSections = useMemo(() => {
    if (!tree) return [];
    const catFilterId = selectedCategory !== "all" ? Number(selectedCategory) : undefined;
    const byCat = new Map<number, ForumTreeItem[]>();
    for (const f of tree.forums) {
      if (catFilterId !== undefined && f.category_id !== catFilterId) continue;
      const list = byCat.get(f.category_id);
      if (list) list.push(f);
      else byCat.set(f.category_id, [f]);
    }

    return tree.categories
      .filter((c) => (catFilterId === undefined || c.id === catFilterId) && (byCat.get(c.id)?.length ?? 0) > 0)
      .map((c) => ({
        category: c,
        forums: byCat.get(c.id) ?? [],
      }));
  }, [tree, selectedCategory]);

  const cacheSubtitleNote = data?.fromCache && data.cachedAt ? ` · Cached (${formatRelativeAge(data.cachedAt)})` : "";

  return (
    <List
      isLoading={isLoading}
      filtering={true}
      searchBarPlaceholder="Search RuTracker forums and subforums by name or ID..."
      searchBarAccessory={
        <List.Dropdown tooltip="Filter by Category" value={selectedCategory} onChange={setSelectedCategory}>
          <List.Dropdown.Item
            title={tree ? `All Categories (${tree.categories.length})` : "All Categories"}
            value="all"
          />
          {tree && tree.categories.length > 0 && (
            <List.Dropdown.Section title="Categories">
              {tree.categories.map((cat) => (
                <List.Dropdown.Item key={cat.id} title={cat.title} value={String(cat.id)} />
              ))}
            </List.Dropdown.Section>
          )}
        </List.Dropdown>
      }
    >
      {error && !tree ? (
        <ErrorEmptyView error={error} onRefresh={handleRefresh} />
      ) : !isLoading && groupedSections.length === 0 ? (
        <List.EmptyView
          icon={Icon.Folder}
          title="No Forums Available"
          description="Unable to find any RuTracker forums in the selected category."
          actions={
            <ActionPanel>
              <RuTrackerCommonSection onRefresh={handleRefresh} primaryRefresh={true} />
            </ActionPanel>
          }
        />
      ) : (
        groupedSections.map((group, idx) => (
          <List.Section
            key={group.category.id}
            title={group.category.title}
            subtitle={`${formatCount(group.forums.length)} forums${idx === 0 ? cacheSubtitleNote : ""}`}
          >
            {group.forums.map((forum) => {
              const parentName = forum.parent_id ? parentNameById.get(forum.parent_id) : undefined;
              const isSubforum = forum.depth > 0;
              return (
                <List.Item
                  key={forum.id}
                  icon={isSubforum ? Icon.Folder : { source: Icon.Folder, tintColor: Color.Blue }}
                  title={isSubforum ? `↳ ${forum.name}` : forum.name}
                  subtitle={parentName}
                  keywords={[String(forum.id), group.category.title, parentName ?? ""]}
                  accessories={[{ tag: { value: `#${forum.id}`, color: Color.SecondaryText } }]}
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Forum">
                        <Action.Push
                          title="Open Forum"
                          icon={Icon.Folder}
                          target={<ForumTopicsView forumId={forum.id} forumName={forum.name} />}
                        />
                        <Action.OpenInBrowser title="Open Forum in Browser" url={forum.url} />
                        <Action.CopyToClipboard
                          title="Copy Forum URL"
                          content={forum.url}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                        <Action.CopyToClipboard
                          title="Copy Forum ID"
                          content={String(forum.id)}
                          shortcut={modShortcut(["shift"], "i")}
                        />
                      </ActionPanel.Section>
                      <RuTrackerCommonSection onRefresh={handleRefresh} />
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        ))
      )}
    </List>
  );
}
