import { Action, ActionPanel, Icon, List } from "@raycast/api";
import { useState } from "react";
import type { ConnectionPreview, Session } from "./auth";
import { avatarIcon } from "./avatars";
import { ComposeMessage } from "./compose-message";
import { Connection, ManageConnectionAction } from "./connection";
import { Conversation } from "./conversation";
import { ViewProfileAction } from "./person-profile";
import { spaceLink, spaceName } from "./presentation";
import { useBrowseSpaces } from "./use-browse-spaces";
import { useSpacePosting } from "./use-space-posting";

export default function BrowseSpaces() {
  return (
    <Connection previewView="spaces">{(session, preview) => <Spaces session={session} preview={preview} />}</Connection>
  );
}

function Spaces({ session, preview }: Readonly<{ session?: Session; preview?: ConnectionPreview }>) {
  const [spaceType, setSpaceType] = useState<"all" | "direct" | "group">("all");
  const {
    search,
    setSearch,
    spaces,
    peopleByRoom,
    avatars,
    spaceAvatars,
    isLoading,
    connecting,
    hasSearched,
    showEmptyResult,
    error,
    reload,
    loadMore,
  } = useBrowseSpaces(session, preview);
  const filteredSpaces = spaces.filter((space) => spaceType === "all" || space.type === spaceType);
  const posting = useSpacePosting(session?.webex, session?.person, filteredSpaces);
  const noSpacesOfType = spaces.length > 0 && filteredSpaces.length === 0;
  const typeEmptyTitle = spaceType === "direct" ? "No Direct Spaces" : "No Group Spaces";
  const emptyTitle = noSpacesOfType
    ? typeEmptyTitle
    : spaceListTitle(error, showEmptyResult, hasSearched, isLoading, connecting);

  const refreshAction = (
    <Action
      title="Refresh Results"
      icon={Icon.ArrowClockwise}
      onAction={() => {
        posting.reload();
        void reload();
      }}
    />
  );
  const loadMoreAction = loadMore && <Action title="Load More Spaces" icon={Icon.ArrowDown} onAction={loadMore} />;
  const showLoadMoreRow = !hasSearched && !!loadMore;
  const viewActions = session && (
    <ActionPanel>
      {refreshAction}
      {hasSearched && loadMoreAction}
      <ManageConnectionAction />
    </ActionPanel>
  );

  return (
    <List
      actions={viewActions}
      isLoading={isLoading}
      filtering={false}
      searchText={search}
      onSearchTextChange={setSearch}
      searchBarPlaceholder="Filter loaded spaces"
      searchBarAccessory={
        <List.Dropdown
          tooltip="Filter by space type"
          value={spaceType}
          onChange={(value) => {
            if (value === "all" || value === "direct" || value === "group") setSpaceType(value);
          }}
        >
          <List.Dropdown.Item title="All Spaces" value="all" />
          <List.Dropdown.Item title="Direct" value="direct" />
          <List.Dropdown.Item title="Groups" value="group" />
        </List.Dropdown>
      }
    >
      <List.EmptyView
        title={emptyTitle}
        icon={emptyTitle ? undefined : null}
        description={error}
        actions={viewActions}
      />
      {filteredSpaces.map((space) => {
        const name = spaceName(space);
        const person = peopleByRoom.get(space.id);
        const postingAccess = posting.accessFor(space);
        const accessories: List.Item.Accessory[] = [];
        if (!postingAccess.canPost) accessories.push({ icon: Icon.Lock, tooltip: postingAccess.reason });
        if (space.lastActivity) accessories.push({ date: new Date(space.lastActivity), tooltip: "Last activity" });
        return (
          <List.Item
            key={space.id}
            title={name}
            icon={avatarIcon(name, spaceAvatars.get(space.id) ?? (person && avatars.get(person.id)))}
            subtitle={space.type === "direct" ? "Direct" : "Group"}
            accessories={accessories}
            actions={
              session && (
                <ActionPanel>
                  <Action.Open title="Open Chat" target={spaceLink(space.id)} icon={Icon.AppWindow} />
                  <Action.Push
                    title="Read Messages"
                    icon={Icon.Message}
                    target={<Conversation space={space} person={session.person} webex={session.webex} />}
                  />
                  {postingAccess.canPost && (
                    <Action.Push
                      title="Send Message"
                      icon={Icon.Pencil}
                      target={
                        <ComposeMessage
                          webex={session.webex}
                          recipient={{ name, roomId: space.id, direct: space.type === "direct" }}
                          onSent={() => void reload()}
                        />
                      }
                    />
                  )}
                  {person && (
                    <ViewProfileAction
                      person={{ ...person, displayName: person.displayName || name }}
                      webex={session.webex}
                      photo={avatars.get(person.id)}
                    />
                  )}
                  {refreshAction}
                  {hasSearched && loadMoreAction}
                  <ManageConnectionAction />
                </ActionPanel>
              )
            }
          />
        );
      })}
      {showLoadMoreRow && (
        <List.Item
          title="Load More Spaces"
          subtitle={error}
          icon={Icon.ArrowDown}
          actions={
            <ActionPanel>
              {loadMoreAction}
              {refreshAction}
              <ManageConnectionAction />
            </ActionPanel>
          }
        />
      )}
      {error && spaces.length > 0 && !showLoadMoreRow && (
        <List.Item title="Could Not Reload Spaces" subtitle={error} icon={Icon.ExclamationMark} actions={viewActions} />
      )}
    </List>
  );
}

function spaceListTitle(
  error: string | undefined,
  showEmptyResult: boolean,
  hasSearched: boolean,
  isLoading: boolean,
  connecting: boolean,
) {
  if (error) return "Could Not Load Spaces";
  if (showEmptyResult) return hasSearched ? "No Matching Spaces" : "No Spaces Yet";
  if (isLoading) return connecting ? "Connecting to Webex" : "Loading Spaces";
  return "";
}
