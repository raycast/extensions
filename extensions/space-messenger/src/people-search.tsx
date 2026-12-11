import { Action, ActionPanel, Icon, launchCommand, LaunchType, List } from "@raycast/api";
import { showFailureToast, useLocalStorage } from "@raycast/utils";
import { useEffect, useState } from "react";
import type { ConnectionPreview, Session } from "./auth";
import { avatarIcon, initialAvatar } from "./avatars";
import { ComposeMessage } from "./compose-message";
import { Connection, ManageConnectionAction } from "./connection";
import { ViewProfileAction } from "./person-profile";
import { chatLink, personName } from "./presentation";
import { useFindPeople } from "./use-find-people";

const backgroundRefreshPromptKey = "webex-background-refresh-prompt-seen";

async function openBackgroundRefreshSettings() {
  try {
    await launchCommand({
      name: "refresh-recent-contacts",
      type: LaunchType.UserInitiated,
      context: { openPreferences: true },
    });
  } catch (error) {
    await showFailureToast(error, {
      title: "Could Not Open Background Refresh Settings",
      message: "Enable the Refresh Recent Contacts command in Raycast Settings, then try again.",
    });
  }
}

export function PeopleSearch({ composeFirst = false }: Readonly<{ composeFirst?: boolean }>) {
  return (
    <Connection previewView="people">
      {(session, preview) => <People session={session} preview={preview} composeFirst={composeFirst} />}
    </Connection>
  );
}

function People({
  session,
  preview,
  composeFirst,
}: Readonly<{ session?: Session; preview?: ConnectionPreview; composeFirst: boolean }>) {
  const webex = session?.webex;
  const [showBackgroundRefreshPrompt, setShowBackgroundRefreshPrompt] = useState(false);
  const {
    value: backgroundRefreshPromptSeen,
    setValue: setBackgroundRefreshPromptSeen,
    isLoading: isBackgroundRefreshPromptLoading,
  } = useLocalStorage<boolean>(backgroundRefreshPromptKey, false);
  useEffect(() => {
    if (!composeFirst || !webex || isBackgroundRefreshPromptLoading || backgroundRefreshPromptSeen) return;
    setShowBackgroundRefreshPrompt(true);
    void setBackgroundRefreshPromptSeen(true).catch((error) =>
      showFailureToast(error, { title: "Could Not Save Background Refresh Prompt Setting" }),
    );
  }, [
    backgroundRefreshPromptSeen,
    composeFirst,
    isBackgroundRefreshPromptLoading,
    setBackgroundRefreshPromptSeen,
    webex,
  ]);
  const {
    search,
    setSearch,
    query,
    isEmailSearch,
    isFullEmail,
    enabled,
    people,
    avatarImages,
    rememberPerson,
    isLoading,
    nameSearchRestricted,
    noMatches,
    showEmailFallback,
    error,
    reload,
    loadMore,
  } = useFindPeople(session, preview, { showSavedContacts: composeFirst });
  const restrictedNameQuery = enabled && !isEmailSearch && nameSearchRestricted;
  const searchTitle = composeFirst ? "Choose a Recipient" : "Find People in Webex";
  const emptyTitle = peopleListTitle(
    !webex && !!preview,
    error,
    webex && !enabled ? searchTitle : undefined,
    isLoading,
    noMatches,
    restrictedNameQuery,
  );
  const searchPrompt = isEmailSearch ? "Enter a full email address." : "Enter a name or email.";
  const restrictionHint =
    restrictedNameQuery && !isLoading
      ? "Search your saved contacts by name or enter an exact email address."
      : undefined;
  const emptyDescription = webex && !enabled ? searchPrompt : (error ?? restrictionHint);

  const refreshAction = enabled && <Action title="Refresh Results" icon={Icon.ArrowClockwise} onAction={reload} />;
  const backgroundRefreshAction = composeFirst && webex && (
    <Action title="Background Refresh Settings" icon={Icon.Clock} onAction={openBackgroundRefreshSettings} />
  );
  const viewActions = webex && (query.length > 0 || composeFirst) && (
    <ActionPanel>
      {refreshAction}
      {backgroundRefreshAction}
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
      searchBarPlaceholder={
        nameSearchRestricted ? "Search saved contacts or exact email" : "Search by name or exact email"
      }
    >
      <List.EmptyView
        title={emptyTitle}
        icon={emptyTitle ? undefined : null}
        description={emptyDescription}
        actions={viewActions}
      />
      {showBackgroundRefreshPrompt && webex && !query && (
        <List.Item
          key="background-refresh-prompt"
          title="Enable Background Refresh"
          subtitle="Keep recent contacts up to date every five minutes."
          icon={Icon.Clock}
          actions={
            <ActionPanel>
              <Action title="Enable Background Refresh" icon={Icon.Clock} onAction={openBackgroundRefreshSettings} />
              <Action title="Dismiss" icon={Icon.Xmark} onAction={() => setShowBackgroundRefreshPrompt(false)} />
            </ActionPanel>
          }
        />
      )}
      {people.map((person) => {
        const name = personName(person);
        const email = isFullEmail
          ? (person.emails?.find((email) => email.toLowerCase() === query.toLowerCase()) ?? person.emails?.[0] ?? query)
          : person.emails?.[0];
        const openChat = email && <Action.Open title="Open Chat" target={chatLink(email)} icon={Icon.AppWindow} />;
        return (
          <List.Item
            key={person.id}
            title={name}
            subtitle={email === name ? undefined : email}
            icon={avatarIcon(name, avatarImages.get(person.id))}
            actions={
              webex && (
                <ActionPanel>
                  {!composeFirst && openChat}
                  <Action.Push
                    title="Send Message"
                    icon={Icon.Message}
                    target={
                      <ComposeMessage
                        webex={webex}
                        recipient={{ name, person }}
                        onSent={(lastMessageAt) => rememberPerson({ ...person, lastMessageAt })}
                      />
                    }
                  />
                  {composeFirst && openChat}
                  <ViewProfileAction person={person} webex={webex} photo={avatarImages.get(person.id)} />
                  {refreshAction}
                  {backgroundRefreshAction}
                  <ManageConnectionAction />
                </ActionPanel>
              )
            }
          />
        );
      })}
      {error && people.length > 0 && !loadMore && (
        <List.Item title="Could Not Search Webex" subtitle={error} icon={Icon.ExclamationMark} actions={viewActions} />
      )}
      {loadMore && (
        <List.Item
          title="Load More People"
          subtitle={error}
          icon={Icon.ArrowDown}
          actions={
            <ActionPanel>
              <Action title="Load More People" icon={Icon.ArrowDown} onAction={loadMore} />
              {refreshAction}
              <ManageConnectionAction />
            </ActionPanel>
          }
        />
      )}
      {showEmailFallback && (
        <List.Item
          title={query}
          subtitle="No directory match"
          icon={initialAvatar(query)}
          actions={
            <ActionPanel>
              <Action.Open title="Open Chat" target={chatLink(query)} icon={Icon.AppWindow} />
              {refreshAction}
              <ManageConnectionAction />
            </ActionPanel>
          }
        />
      )}
    </List>
  );
}

function peopleListTitle(
  connecting: boolean,
  error: string | undefined,
  searchTitle: string | undefined,
  isLoading: boolean,
  noMatches: boolean,
  restrictedNameQuery: boolean,
) {
  if (connecting) return "Connecting to Webex";
  if (error) return "Could Not Search Webex";
  if (searchTitle) return searchTitle;
  if (isLoading) return "Searching Webex";
  if (restrictedNameQuery) return "Directory Name Search Unavailable";
  if (noMatches) return "No Matching People";
  return "";
}
