import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";
import { createRaycastHandoffEnvironment } from "../adapters/raycast-adapters";
import {
  LokiiWindowMode,
  buildQuicklinkDescriptor,
  handoffToLokii,
} from "../lib/lokii-handoff";
import { QuerySort, SORT_OPTIONS, SearchResultItem } from "../lib/protocol";
import { RecentSearchEntry } from "../lib/recent-search-store";

interface FileActionsProps {
  item: SearchResultItem;
  historyEntry: RecentSearchEntry;
  effectiveQuery: string;
  activeSort: QuerySort;
  defaultWindow: LokiiWindowMode;
  includeOffline: boolean;
  isShowingDetail: boolean;
  onChangeSort: (nextSort: QuerySort) => void;
  onToggleOffline: () => void;
  onToggleDetail: () => void;
  onRefresh: () => void;
  onCommitHistory: (entry: RecentSearchEntry) => void;
  onItemTrashed: (targetPath: string) => void;
}

export function FileActions({
  item,
  historyEntry,
  effectiveQuery,
  activeSort,
  defaultWindow,
  includeOffline,
  isShowingDetail,
  onChangeSort,
  onToggleOffline,
  onToggleDetail,
  onRefresh,
  onCommitHistory,
  onItemTrashed,
}: FileActionsProps) {
  const quicklink = buildQuicklinkDescriptor({
    query: effectiveQuery,
    window: defaultWindow,
    sort: activeSort,
  });

  const handleContinueInLokii = async () => {
    onCommitHistory(historyEntry);
    await handoffToLokii(
      {
        q: effectiveQuery,
        select: item.path,
        window: defaultWindow,
        sort: activeSort,
      },
      createRaycastHandoffEnvironment(),
    );
  };

  const viewAndSortSection = (
    <ActionPanel.Section title="View & Sorting">
      <Action
        title={isShowingDetail ? "Hide Detail Panel" : "Show Detail Panel"}
        icon={Icon.Sidebar}
        shortcut={{ modifiers: ["cmd", "shift"], key: "d" }}
        onAction={onToggleDetail}
      />
      <ActionPanel.Submenu
        title="Sort by…"
        icon={Icon.ArrowUpCircle}
        shortcut={{ modifiers: ["cmd", "opt"], key: "s" }}
      >
        {SORT_OPTIONS.map((option) => (
          <Action
            key={option.value}
            title={option.title}
            icon={activeSort === option.value ? Icon.Checkmark : undefined}
            onAction={() => onChangeSort(option.value)}
          />
        ))}
      </ActionPanel.Submenu>
      <Action
        title={
          includeOffline ? "Hide Offline Volumes" : "Include Offline Volumes"
        }
        icon={includeOffline ? Icon.EyeDisabled : Icon.Eye}
        onAction={onToggleOffline}
      />
      <Action
        title="Refresh Results"
        icon={Icon.ArrowClockwise}
        shortcut={Keyboard.Shortcut.Common.Refresh}
        onAction={onRefresh}
      />
    </ActionPanel.Section>
  );

  if (item.isOffline) {
    return (
      <ActionPanel>
        <ActionPanel.Section>
          <Action
            title="Continue in Lokii"
            icon={Icon.MagnifyingGlass}
            onAction={handleContinueInLokii}
          />
          <Action.CopyToClipboard
            title="Copy Path"
            content={item.path}
            onCopy={() => onCommitHistory(historyEntry)}
          />
        </ActionPanel.Section>

        <ActionPanel.Section title="File Actions">
          <Action.CopyToClipboard
            title="Copy File Name"
            content={item.name}
            shortcut={Keyboard.Shortcut.Common.CopyName}
            onCopy={() => onCommitHistory(historyEntry)}
          />
          <Action.CreateQuicklink
            title="Save Search as Quicklink"
            icon={Icon.Link}
            quicklink={quicklink}
          />
        </ActionPanel.Section>

        {viewAndSortSection}
      </ActionPanel>
    );
  }

  return (
    <ActionPanel>
      <ActionPanel.Section>
        <Action.Open
          title="Open"
          target={item.path}
          onOpen={() => onCommitHistory(historyEntry)}
        />
        <Action.ShowInFinder
          path={item.path}
          onShow={() => onCommitHistory(historyEntry)}
        />
      </ActionPanel.Section>

      <ActionPanel.Section title="File Actions">
        <Action.ToggleQuickLook
          title="Quick Look"
          shortcut={Keyboard.Shortcut.Common.ToggleQuickLook}
        />
        <Action.OpenWith
          path={item.path}
          shortcut={Keyboard.Shortcut.Common.OpenWith}
          onOpen={() => onCommitHistory(historyEntry)}
        />
        <Action
          title="Continue in Lokii"
          icon={Icon.MagnifyingGlass}
          shortcut={{ modifiers: ["cmd", "shift"], key: "l" }}
          onAction={handleContinueInLokii}
        />
        <Action.CopyToClipboard
          title="Copy Path"
          content={item.path}
          shortcut={Keyboard.Shortcut.Common.CopyPath}
          onCopy={() => onCommitHistory(historyEntry)}
        />
        <Action.CopyToClipboard
          title="Copy File"
          content={{ file: item.path }}
          shortcut={Keyboard.Shortcut.Common.Copy}
          onCopy={() => onCommitHistory(historyEntry)}
        />
        <Action.CopyToClipboard
          title="Copy File Name"
          content={item.name}
          shortcut={Keyboard.Shortcut.Common.CopyName}
          onCopy={() => onCommitHistory(historyEntry)}
        />
        <Action.CreateQuicklink
          title="Save Search as Quicklink"
          icon={Icon.Link}
          quicklink={quicklink}
        />
      </ActionPanel.Section>

      {viewAndSortSection}

      <ActionPanel.Section>
        <Action.Trash
          paths={item.path}
          shortcut={Keyboard.Shortcut.Common.Remove}
          onTrash={() => onItemTrashed(item.path)}
        />
      </ActionPanel.Section>
    </ActionPanel>
  );
}
