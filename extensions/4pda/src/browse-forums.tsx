import { useRef, useState } from "react";
import { Action, ActionPanel, Color, Icon, Keyboard, List } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { ExtensionActionSection } from "./components/CommonActions";
import { ForumTopicsView } from "./components/ForumTopicsView";
import { TopicReaderView } from "./components/TopicReaderView";
import { fourPda } from "./lib/client";
import { getErrorDescription } from "./lib/errors";
import { useScopedRequestState } from "./lib/hooks";
import { formatCount, formatRelativeAge } from "./lib/markdown";
import { FORUM_BASE } from "./lib/urls";

type BrowseViewMode = "index" | "tree";

export default function BrowseForumsCommand() {
  const [viewMode, setViewMode] = useState<BrowseViewMode>("index");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [refreshNonce, setRefreshNonce] = useState(0);
  const abortable = useRef<AbortController | undefined>(undefined);

  const requestKey = `${viewMode}|${refreshNonce}`;
  const activeFetchKeyRef = useRef<string>(requestKey);

  const { data, error, isLoading, revalidate } = usePromise(
    async (mode: BrowseViewMode, nonce: number) => {
      const key = `${mode}|${nonce}`;
      activeFetchKeyRef.current = key;
      const forceRefresh = nonce > 0;
      if (mode === "tree") {
        const tree = await fourPda.getForumTree(forceRefresh, abortable.current?.signal);
        return {
          key,
          mode,
          categories: [] as Awaited<ReturnType<typeof fourPda.getForumIndex>>["categories"],
          treeItems: tree.items,
          isFallback: tree.isFallback,
          fromCache: tree.fromCache,
          updatedAt: Date.now(),
        };
      }

      const idx = await fourPda.getForumIndex(forceRefresh, abortable.current?.signal);
      return {
        key,
        mode,
        categories: idx.categories,
        treeItems: [] as Awaited<ReturnType<typeof fourPda.getForumTree>>["items"],
        isFallback: false,
        fromCache: idx.fromCache,
        updatedAt: idx.updatedAt,
      };
    },
    [viewMode, refreshNonce],
    {
      abortable,
      failureToastOptions: {
        title: "Failed to Load 4PDA Forums",
      },
    },
  );

  const activeData = data?.key === requestKey ? data : undefined;
  const { activeError, isKeyLoading } = useScopedRequestState(
    requestKey,
    activeFetchKeyRef,
    data?.key,
    error,
    isLoading,
  );
  const categories = activeData?.categories ?? [];
  const treeItems = activeData?.treeItems ?? [];
  const effectiveLoading = isKeyLoading(true);

  const visibleCategories =
    categoryFilter === "all" ? categories : categories.filter((c) => String(c.id) === categoryFilter);

  const handleForceRefresh = () => {
    setRefreshNonce((n) => n + 1);
  };

  const cacheSubtitle = activeData?.fromCache ? `Cached (${formatRelativeAge(activeData.updatedAt)})` : undefined;

  return (
    <List
      isLoading={effectiveLoading}
      searchBarPlaceholder={
        viewMode === "tree" ? "Filter all 4PDA forums and subforums..." : "Filter 4PDA categories and forums..."
      }
      searchBarAccessory={
        <List.Dropdown
          tooltip="View Mode & Category"
          value={viewMode === "tree" ? "mode:tree" : `cat:${categoryFilter}`}
          onChange={(val) => {
            if (val === "mode:tree") {
              setViewMode("tree");
            } else if (val.startsWith("cat:")) {
              setViewMode("index");
              setCategoryFilter(val.slice(4));
            }
          }}
        >
          <List.Dropdown.Section title="Directory Mode">
            <List.Dropdown.Item title="Forum Index (All Categories)" value="cat:all" />
            <List.Dropdown.Item title="Full Forum Tree (Subforums)" value="mode:tree" />
          </List.Dropdown.Section>
          {categories.length > 0 && (
            <List.Dropdown.Section title="Categories">
              {categories.map((cat) => (
                <List.Dropdown.Item key={cat.id} title={cat.title} value={`cat:${cat.id}`} />
              ))}
            </List.Dropdown.Section>
          )}
        </List.Dropdown>
      }
    >
      {activeError && !activeData ? (
        <List.EmptyView
          icon={Icon.Warning}
          title={getErrorDescription(activeError).title}
          description={getErrorDescription(activeError).message}
          actions={
            <ActionPanel>
              <ExtensionActionSection
                onRefresh={revalidate}
                primaryRefresh={!getErrorDescription(activeError).needsAuth}
                promoteAuthSetup={getErrorDescription(activeError).needsAuth}
                showClearCache
                webUrl={`${FORUM_BASE}?act=idx`}
              />
            </ActionPanel>
          }
        />
      ) : viewMode === "tree" ? (
        treeItems.length === 0 && !effectiveLoading ? (
          <List.EmptyView
            icon={Icon.Folder}
            title="No Forums Found"
            description="Could not load the 4PDA forum tree."
            actions={
              <ActionPanel>
                <ExtensionActionSection
                  onRefresh={handleForceRefresh}
                  primaryRefresh
                  showClearCache
                  webUrl={`${FORUM_BASE}?act=idx`}
                />
              </ActionPanel>
            }
          />
        ) : (
          <List.Section
            title="4PDA Forum Tree"
            subtitle={[
              `${treeItems.length} forums`,
              activeData?.isFallback ? "Top-level index (sign in for full 600+ tree)" : undefined,
              cacheSubtitle,
            ]
              .filter(Boolean)
              .join(" · ")}
          >
            {treeItems.map((item) => {
              const indent = item.depth > 0 ? "  ".repeat(Math.min(item.depth, 3)) + "↳ " : "";
              return (
                <List.Item
                  key={item.id}
                  title={`${indent}${item.name}`}
                  subtitle={`#${item.id}`}
                  keywords={[item.name, String(item.id)]}
                  icon={
                    item.depth === 0
                      ? { source: Icon.Layers, tintColor: Color.Blue }
                      : { source: Icon.Folder, tintColor: Color.SecondaryText }
                  }
                  actions={
                    <ActionPanel>
                      <ActionPanel.Section title="Forum">
                        <Action.Push
                          title="Open Forum"
                          icon={Icon.Folder}
                          target={<ForumTopicsView forumId={item.id} initialTitle={item.name} />}
                        />
                        <Action.OpenInBrowser title="Open Forum in Browser" url={item.url} />
                        <Action.CopyToClipboard
                          title="Copy Forum URL"
                          content={item.url}
                          shortcut={Keyboard.Shortcut.Common.Copy}
                        />
                      </ActionPanel.Section>
                      <ExtensionActionSection
                        onRefresh={handleForceRefresh}
                        onSessionChanged={handleForceRefresh}
                        showClearCache
                        webUrl={item.url}
                      />
                    </ActionPanel>
                  }
                />
              );
            })}
          </List.Section>
        )
      ) : visibleCategories.length === 0 && !effectiveLoading ? (
        <List.EmptyView
          icon={Icon.Folder}
          title="No Categories Available"
          description="4PDA did not return any forum categories."
          actions={
            <ActionPanel>
              <ExtensionActionSection
                onRefresh={handleForceRefresh}
                primaryRefresh
                showClearCache
                webUrl={`${FORUM_BASE}?act=idx`}
              />
            </ActionPanel>
          }
        />
      ) : (
        visibleCategories.map((category, idx) => (
          <List.Section
            key={category.id}
            title={category.title}
            subtitle={
              idx === 0 && cacheSubtitle
                ? `${category.forums.length} forums · ${cacheSubtitle}`
                : `${category.forums.length} forums`
            }
          >
            {category.forums.map((forum) => (
              <List.Item
                key={forum.id}
                title={forum.name}
                subtitle={forum.description}
                keywords={[category.title, forum.name, ...(forum.subforums?.map((s) => s.name) ?? [])]}
                icon={{ source: Icon.Folder, tintColor: Color.Blue }}
                accessories={[
                  ...(forum.subforums?.length
                    ? [{ tag: { value: `${forum.subforums.length} sub`, color: Color.SecondaryText } }]
                    : []),
                  ...(forum.topics_count !== undefined ? [{ text: `${formatCount(forum.topics_count)} topics` }] : []),
                ]}
                actions={
                  <ActionPanel>
                    <ActionPanel.Section title="Forum">
                      <Action.Push
                        title="Open Forum"
                        icon={Icon.Folder}
                        target={<ForumTopicsView forumId={forum.id} initialTitle={forum.name} />}
                      />
                      <Action.OpenInBrowser title="Open Forum in Browser" url={forum.url} />
                      {forum.last_topic_id && (
                        <Action.Push
                          title="Open Latest Topic"
                          icon={Icon.Clock}
                          target={
                            <TopicReaderView topicId={forum.last_topic_id} initialTitle={forum.last_topic_title} />
                          }
                        />
                      )}
                      {forum.subforums && forum.subforums.length > 0 && (
                        <ActionPanel.Submenu title="Open Subforum" icon={Icon.Layers}>
                          {forum.subforums.map((sf) => (
                            <Action.Push
                              key={sf.id}
                              title={sf.name}
                              icon={Icon.Folder}
                              target={<ForumTopicsView forumId={sf.id} initialTitle={sf.name} />}
                            />
                          ))}
                        </ActionPanel.Submenu>
                      )}
                      <Action.CopyToClipboard
                        title="Copy Forum URL"
                        content={forum.url}
                        shortcut={Keyboard.Shortcut.Common.Copy}
                      />
                    </ActionPanel.Section>
                    <ExtensionActionSection
                      onRefresh={handleForceRefresh}
                      onSessionChanged={handleForceRefresh}
                      showClearCache
                      webUrl={forum.url}
                    />
                  </ActionPanel>
                }
              />
            ))}
          </List.Section>
        ))
      )}
    </List>
  );
}
