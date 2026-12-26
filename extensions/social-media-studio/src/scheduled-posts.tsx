import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  openExtensionPreferences,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast, usePromise } from "@raycast/utils";
import { useState } from "react";
import { APP_URL, listScheduledPosts, platformLabel, unschedulePost } from "./api";

function when(value: string | null): string {
  if (!value) return "";
  return new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export default function Command() {
  const [searchText, setSearchText] = useState("");
  const {
    data: posts,
    isLoading,
    error,
    revalidate,
  } = usePromise(listScheduledPosts, [], {
    failureToastOptions: { title: "Could not load scheduled posts" },
  });

  async function unschedule(id: string) {
    const confirmed = await confirmAlert({
      title: "Unschedule this post?",
      message: "It comes off the schedule and is not published until you schedule it again.",
      primaryAction: { title: "Unschedule", style: Alert.ActionStyle.Destructive },
    });
    if (!confirmed) return;
    try {
      await unschedulePost(id);
      await showToast({ style: Toast.Style.Success, title: "Post unscheduled" });
      revalidate();
    } catch (error) {
      await showFailureToast(error, { title: "Could not unschedule the post" });
    }
  }

  return (
    <List
      isLoading={isLoading}
      filtering
      searchText={searchText}
      onSearchTextChange={setSearchText}
      searchBarPlaceholder="Search scheduled posts"
    >
      {error ? (
        <List.EmptyView
          icon={Icon.Warning}
          title="Could not load scheduled posts"
          description={`${error.message}\nCheck the API key in the extension preferences.`}
          actions={
            <ActionPanel>
              <Action title="Open Extension Preferences" icon={Icon.Gear} onAction={openExtensionPreferences} />
              <Action title="Try Again" icon={Icon.ArrowClockwise} onAction={revalidate} />
            </ActionPanel>
          }
        />
      ) : searchText.trim() && (posts ?? []).length > 0 ? (
        <List.EmptyView
          icon={Icon.MagnifyingGlass}
          title="No matching posts"
          description="No scheduled post matches your search."
          actions={
            <ActionPanel>
              <Action title="Clear Search" icon={Icon.XMarkCircle} onAction={() => setSearchText("")} />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Calendar}
          title="No scheduled posts"
          description="Create one with the Create Post command."
          actions={
            <ActionPanel>
              <Action.OpenInBrowser url={`${APP_URL}/posts`} />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      )}
      {(posts ?? []).map((post) => (
        <List.Item
          key={post.id}
          icon={Icon.Calendar}
          title={post.text.split("\n")[0].slice(0, 80) || "(no text)"}
          subtitle={platformLabel(post.socialMedia)}
          accessories={[{ text: when(post.scheduledAt) }]}
          keywords={[platformLabel(post.socialMedia), ...post.text.split(/\s+/).filter(Boolean)]}
          actions={
            <ActionPanel>
              <Action.OpenInBrowser url={`${APP_URL}/posts`} />
              <Action.CopyToClipboard title="Copy Text" content={post.text} shortcut={Keyboard.Shortcut.Common.Copy} />
              <Action
                title="Unschedule"
                icon={Icon.XMarkCircle}
                style={Action.Style.Destructive}
                shortcut={Keyboard.Shortcut.Common.Remove}
                onAction={() => unschedule(post.id)}
              />
              <Action
                title="Refresh"
                icon={Icon.ArrowClockwise}
                shortcut={Keyboard.Shortcut.Common.Refresh}
                onAction={revalidate}
              />
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
