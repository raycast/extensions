import {
  Action,
  ActionPanel,
  Color,
  Icon,
  Keyboard,
  List,
  useNavigation,
} from "@raycast/api";
import { useMemo } from "react";
import { AccountActions } from "./components/AccountActions";
import { CardsListCommand } from "./components/CardsListCommand";
import { SignInDetail } from "./components/SignInDetail";
import {
  confirmAndDeleteTag,
  MergeTagList,
  RenameTagForm,
} from "./components/TagForms";
import type { TagSummary } from "./lib/api";
import { useTeakRead } from "./lib/atoms";
import { tagsAtom } from "./lib/reads";
import { useAccountText } from "./lib/useAccountText";
import { usePushedView } from "./lib/usePushedView";
import { useTeakAuth } from "./lib/useTeakAuth";

function TagCardsView({ tag }: { tag: string }) {
  usePushedView();
  return (
    <CardsListCommand
      emptyDescription={`No cards are tagged with "${tag}" right now.`}
      emptyIcon={Icon.Tag}
      emptyTitle={`No cards tagged "${tag}"`}
      navigationTitle={`Tag: ${tag}`}
      removeTagFilterFromList
      scope={{ tag }}
      scopeTag={tag}
      searchBarPlaceholder={`Search within "${tag}", or filter with fav, sort:oldest`}
      sectionTitle={`Tagged "${tag}"`}
    />
  );
}

export default function TagsCommand() {
  const {
    isAuthenticated,
    error: authError,
    isLoading: isCheckingAuth,
    refresh: refreshAuth,
  } = useTeakAuth();
  const [searchText, setSearchText] = useAccountText();
  const searchBar = {
    onSearchTextChange: setSearchText,
    searchBarPlaceholder: "Filter tags…",
    searchText,
  };

  if (isCheckingAuth) {
    return <List isLoading {...searchBar} />;
  }

  if (!isAuthenticated) {
    return <SignInDetail error={authError} onSignedIn={refreshAuth} />;
  }

  return (
    <TagsList
      refreshAuth={refreshAuth}
      searchBar={searchBar}
      searchText={searchText}
    />
  );
}

function TagsList({
  refreshAuth,
  searchBar,
  searchText,
}: {
  refreshAuth: () => void;
  searchBar: {
    onSearchTextChange: (text: string) => void;
    searchBarPlaceholder: string;
    searchText: string;
  };
  searchText: string;
}) {
  const { push } = useNavigation();
  const read = useTeakRead(tagsAtom);
  const { error, isLoading } = read;
  const items = read.data?.items;
  const tags = useMemo<TagSummary[]>(
    () => (error ? [] : (items ?? [])),
    [error, items],
  );
  const load = read.reload;

  const filteredTags = useMemo(() => {
    const normalized = searchText.trim().toLowerCase();
    if (!normalized) {
      return tags;
    }
    return tags.filter((tag) => tag.name.toLowerCase().includes(normalized));
  }, [searchText, tags]);

  const listActions = (
    <>
      <ActionPanel.Section>
        <Action
          icon={Icon.ArrowClockwise}
          onAction={() => void load()}
          shortcut={Keyboard.Shortcut.Common.Refresh}
          title="Reload Tags"
        />
      </ActionPanel.Section>
      <AccountActions onSignedOut={refreshAuth} />
    </>
  );

  return (
    <List isLoading={isLoading} {...searchBar}>
      {error ? (
        <List.EmptyView
          actions={<ActionPanel>{listActions}</ActionPanel>}
          description="Check your connection, then reload."
          icon={Icon.ExclamationMark}
          title={error}
        />
      ) : null}

      {!(error || isLoading) && filteredTags.length === 0 ? (
        <List.EmptyView
          actions={<ActionPanel>{listActions}</ActionPanel>}
          description={
            searchText.trim()
              ? "Try a different keyword to find tags."
              : "Add tags to your Teak cards to see them listed here."
          }
          icon={Icon.Tag}
          title={searchText.trim() ? "No matching tags" : "No tags yet"}
        />
      ) : null}

      <List.Section
        subtitle={
          filteredTags.length > 0
            ? `${filteredTags.length} tag${filteredTags.length === 1 ? "" : "s"}`
            : undefined
        }
        title={searchText.trim() ? "Results" : "All Tags"}
      >
        {filteredTags.map((tag) => (
          <List.Item
            accessories={[
              {
                text: `${tag.count} card${tag.count === 1 ? "" : "s"}`,
                tooltip: `${tag.count} card${tag.count === 1 ? "" : "s"} tagged "${tag.name}"`,
              },
            ]}
            actions={
              <ActionPanel title={tag.name}>
                <Action
                  icon={Icon.Eye}
                  onAction={() => {
                    push(<TagCardsView tag={tag.name} />);
                  }}
                  title="View Cards"
                />
                <Action.CopyToClipboard
                  content={tag.name}
                  shortcut={Keyboard.Shortcut.Common.Copy}
                  title="Copy Tag Name"
                />
                <ActionPanel.Section title="Change Tag">
                  <Action.Push
                    icon={Icon.Pencil}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    target={
                      <RenameTagForm onFinished={() => void load()} tag={tag} />
                    }
                    title="Rename Tag"
                  />
                  <Action.Push
                    icon={Icon.Tag}
                    shortcut={{ key: "m", modifiers: ["cmd", "shift"] }}
                    target={
                      <MergeTagList
                        onFinished={() => void load()}
                        tag={tag}
                        tags={tags}
                      />
                    }
                    title="Merge into…"
                  />
                  <Action
                    icon={Icon.Trash}
                    onAction={() =>
                      void confirmAndDeleteTag(tag, () => void load())
                    }
                    shortcut={Keyboard.Shortcut.Common.Remove}
                    style={Action.Style.Destructive}
                    title="Delete Tag"
                  />
                </ActionPanel.Section>
                {listActions}
              </ActionPanel>
            }
            icon={{ source: Icon.Tag, tintColor: Color.Blue }}
            key={tag.name}
            title={tag.name}
          />
        ))}
      </List.Section>
    </List>
  );
}
