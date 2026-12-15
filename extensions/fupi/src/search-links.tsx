import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  popToRoot,
  showHUD,
  openExtensionPreferences,
} from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useState } from "react";
import {
  APP_URL,
  deleteLink,
  Link,
  linkPage,
  listLinks,
  listTags,
  lockLink,
  unlockLink,
  updateLink,
} from "./api";
import { runLockedChange } from "./locks";
import { SwitchWorkspaceAction, useWorkspaces, Workspaces } from "./workspaces";
import EditLink from "./components/EditLink";
import QrCode from "./components/QrCode";
import LinkStats from "./components/LinkStats";
import { withAccessToken } from "@raycast/utils";
import { fupiAuth, signOut, usesSignIn } from "./auth";

const STATUS: Record<Link["status"], { label: string; color: Color }> = {
  active: { label: "Active", color: Color.Green },
  disabled: { label: "Off", color: Color.SecondaryText },
  blocked: { label: "Blocked", color: Color.Red },
};

const when = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString() : "Never";

function Command() {
  const ws = useWorkspaces();
  // Kept here, outside the keyed view, so what the person typed survives the
  // workspace list arriving on a first launch, and a switch.
  const [query, setQuery] = useState("");
  // A fresh view for each workspace, so one workspace's links never stay on
  // screen under another's name while the new ones load.
  return (
    <LinksView
      key={ws.current?.id ?? ""}
      ws={ws}
      query={query}
      setQuery={setQuery}
    />
  );
}

function LinksView({
  ws,
  query,
  setQuery,
}: {
  ws: Workspaces;
  query: string;
  setQuery: (q: string) => void;
}) {
  const [tag, setTag] = useState("");
  const [showDetail, setShowDetail] = useState(true);
  // Part of each cache key, so one workspace's links never show in another.
  const wsId = ws.current?.id ?? "";

  const { data: tagList, revalidate: revalidateTags } = useCachedPromise(
    listTags,
    [wsId],
    { keepPreviousData: true, onError: () => undefined },
  );

  const { data, error, isLoading, pagination, revalidate, mutate } =
    useCachedPromise(
      // The workspace id is in the cache key and pins the request, so one
      // workspace's links are never cached as another's.
      (q: string, t: string, workspaceId: string) =>
        async (options: { cursor?: string }) => {
          const page = await listLinks(
            q,
            options.cursor,
            50,
            t || undefined,
            workspaceId,
          );
          return {
            data: page.data,
            hasMore: page.next_cursor !== null,
            cursor: page.next_cursor ?? undefined,
          };
        },
      [query, tag, wsId],
      {
        keepPreviousData: true,
        failureToastOptions: { title: "Could not load your links" },
      },
    );

  function reload() {
    revalidate();
    revalidateTags();
  }

  async function setLocked(link: Link, locked: boolean) {
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: locked ? "Locking..." : "Unlocking...",
    });
    try {
      await mutate(locked ? lockLink(link.id) : unlockLink(link.id), {
        optimisticUpdate: (links) =>
          links?.map((l) => (l.id === link.id ? { ...l, locked } : l)),
      });
      toast.style = Toast.Style.Success;
      toast.title = locked ? "Link locked" : "Link unlocked";
      toast.message = locked
        ? "Changing or deleting it now asks first."
        : undefined;
    } catch (e) {
      await showFailureToast(e, {
        title: locked ? "Could not lock the link" : "Could not unlock the link",
      });
    }
  }

  async function toggle(link: Link) {
    const status = link.status === "active" ? "disabled" : "active";
    try {
      await runLockedChange(
        link,
        status === "active"
          ? { question: "Turn it on anyway?", button: "Turn On" }
          : {
              question: "Turn it off anyway?",
              button: "Turn Off",
              warning: "It stops forwarding at once.",
            },
        async (confirmLocked) => {
          const toast = await showToast({
            style: Toast.Style.Animated,
            title: status === "active" ? "Turning on..." : "Turning off...",
          });
          await mutate(updateLink(link.id, { status }, confirmLocked), {
            optimisticUpdate: (links) =>
              links?.map((l) => (l.id === link.id ? { ...l, status } : l)),
          });
          toast.style = Toast.Style.Success;
          toast.title =
            status === "active" ? "Link turned on" : "Link turned off";
        },
      );
    } catch (e) {
      await showFailureToast(e, { title: "Could not change the link" });
    }
  }

  async function remove(link: Link) {
    // A locked link gets one alert that says so; runLockedChange asks it.
    if (!link.locked) {
      const sure = await confirmAlert({
        title: `Delete ${link.short_url}?`,
        message: "The short link stops working at once. This cannot be undone.",
        primaryAction: {
          title: "Delete",
          style: Alert.ActionStyle.Destructive,
        },
      });
      if (!sure) return;
    }
    try {
      await runLockedChange(
        link,
        {
          question: "Delete it anyway?",
          button: "Delete",
          warning: "It stops working at once, and this cannot be undone.",
        },
        async (confirmLocked) => {
          const toast = await showToast({
            style: Toast.Style.Animated,
            title: "Deleting...",
          });
          await mutate(deleteLink(link.id, confirmLocked), {
            optimisticUpdate: (links) => links?.filter((l) => l.id !== link.id),
          });
          toast.style = Toast.Style.Success;
          toast.title = "Link deleted";
        },
      );
    } catch (e) {
      await showFailureToast(e, { title: "Could not delete the link" });
    }
  }

  return (
    <List
      isLoading={isLoading || ws.switching}
      isShowingDetail={showDetail && (data?.length ?? 0) > 0}
      filtering={false}
      throttle
      searchText={query}
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search endings, destinations, notes and tags"
      pagination={pagination}
      searchBarAccessory={
        tagList && tagList.length > 0 ? (
          <List.Dropdown tooltip="Filter by Tag" value={tag} onChange={setTag}>
            <List.Dropdown.Item title="All Tags" value="" icon={Icon.Tag} />
            <List.Dropdown.Section>
              {tagList.map((t) => (
                <List.Dropdown.Item
                  key={t.name}
                  title={`${t.name} (${t.links})`}
                  value={t.name}
                />
              ))}
            </List.Dropdown.Section>
          </List.Dropdown>
        ) : undefined
      }
    >
      {error ? (
        // Stays after the toast is gone, so a failed load never looks like
        // an empty account.
        <List.EmptyView
          icon={Icon.Warning}
          title="Couldn't load your links"
          description={error.message}
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                onAction={revalidate}
              />
              <Action
                title="Open Extension Preferences"
                icon={Icon.Gear}
                onAction={openExtensionPreferences}
              />
              <SwitchWorkspaceAction ws={ws} />
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Link}
          title={query || tag ? "No links match" : "No links yet"}
          description={
            query
              ? "Try another word."
              : tag
                ? `No links are tagged ${tag}.`
                : "Make one with the Shorten Link command."
          }
          actions={
            ws.many || tag ? (
              <ActionPanel>
                {tag ? (
                  <Action
                    title="Show All Tags"
                    icon={Icon.Tag}
                    onAction={() => setTag("")}
                  />
                ) : null}
                <SwitchWorkspaceAction ws={ws} />
              </ActionPanel>
            ) : undefined
          }
        />
      )}
      {/* The section title says which workspace, when there is a choice. */}
      <List.Section
        title={ws.currentName ? `Workspace: ${ws.currentName}` : undefined}
      >
        {data?.map((link) => {
          const status = STATUS[link.status];
          return (
            <List.Item
              key={link.id}
              icon={{ source: Icon.Link, tintColor: status.color }}
              title={`${link.domain}/${link.key}`}
              subtitle={showDetail ? undefined : link.url}
              accessories={[
                ...(link.locked
                  ? [
                      {
                        icon: Icon.Lock,
                        tooltip: "Locked: changing or deleting it asks first",
                      },
                    ]
                  : []),
                ...(!showDetail
                  ? (link.tags ?? []).map((t) => ({ tag: t, tooltip: "Tag" }))
                  : []),
                ...(link.status !== "active"
                  ? [{ tag: { value: status.label, color: status.color } }]
                  : []),
                {
                  icon: Icon.Eye,
                  text: String(link.clicks),
                  tooltip: "Clicks",
                },
              ]}
              detail={
                <List.Item.Detail
                  metadata={
                    <List.Item.Detail.Metadata>
                      <List.Item.Detail.Metadata.Link
                        title="Short Link"
                        text={link.short_url}
                        target={link.short_url}
                      />
                      <List.Item.Detail.Metadata.Link
                        title="Destination"
                        text={link.url}
                        target={link.url}
                      />
                      <List.Item.Detail.Metadata.TagList title="Status">
                        <List.Item.Detail.Metadata.TagList.Item
                          text={status.label}
                          color={status.color}
                        />
                      </List.Item.Detail.Metadata.TagList>
                      {link.locked ? (
                        <List.Item.Detail.Metadata.Label
                          title="Locked"
                          text="Changing or deleting it asks first"
                          icon={Icon.Lock}
                        />
                      ) : null}
                      {link.tags?.length ? (
                        <List.Item.Detail.Metadata.TagList title="Tags">
                          {link.tags.map((t) => (
                            <List.Item.Detail.Metadata.TagList.Item
                              key={t}
                              text={t}
                              onAction={() => setTag(t)}
                            />
                          ))}
                        </List.Item.Detail.Metadata.TagList>
                      ) : null}
                      <List.Item.Detail.Metadata.Separator />
                      <List.Item.Detail.Metadata.Label
                        title="Clicks"
                        text={String(link.clicks)}
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Last Click"
                        text={when(link.last_clicked_at)}
                      />
                      <List.Item.Detail.Metadata.Label
                        title="Made"
                        text={when(link.created_at)}
                      />
                      {link.note ? (
                        <>
                          <List.Item.Detail.Metadata.Separator />
                          <List.Item.Detail.Metadata.Label
                            title="Note"
                            text={link.note}
                          />
                        </>
                      ) : null}
                    </List.Item.Detail.Metadata>
                  }
                />
              }
              actions={
                <ActionPanel>
                  <ActionPanel.Section>
                    <Action.CopyToClipboard
                      title="Copy Short Link"
                      content={link.short_url}
                    />
                    <Action.OpenInBrowser
                      title="Open Destination"
                      url={link.url}
                    />
                    <Action.OpenInBrowser
                      title="Open Link in Fupi"
                      icon={Icon.AppWindow}
                      url={linkPage(link)}
                      shortcut={Keyboard.Shortcut.Common.Open}
                    />
                    <Action.Paste
                      title="Paste Short Link"
                      content={link.short_url}
                    />
                    <Action.CopyToClipboard
                      title="Copy Destination"
                      content={link.url}
                      shortcut={Keyboard.Shortcut.Common.Copy}
                    />
                  </ActionPanel.Section>
                  <ActionPanel.Section>
                    <Action.Push
                      title="Show QR Code"
                      icon={Icon.Mobile}
                      target={<QrCode link={link} />}
                      shortcut={{
                        macOS: { modifiers: ["cmd", "shift"], key: "r" },
                        Windows: { modifiers: ["ctrl", "shift"], key: "r" },
                      }}
                    />
                    <Action.Push
                      title="Show Click Statistics"
                      icon={Icon.BarChart}
                      target={<LinkStats link={link} />}
                      // Not ⌘S: Raycast keeps that for saving, and this saves nothing.
                      shortcut={{
                        macOS: { modifiers: ["cmd"], key: "i" },
                        Windows: { modifiers: ["ctrl"], key: "i" },
                      }}
                    />
                    <Action
                      title={showDetail ? "Hide Details" : "Show Details"}
                      icon={Icon.Sidebar}
                      onAction={() => setShowDetail((v) => !v)}
                      shortcut={{
                        macOS: { modifiers: ["cmd"], key: "d" },
                        Windows: { modifiers: ["ctrl"], key: "d" },
                      }}
                    />
                  </ActionPanel.Section>
                  {/* Viewers can read but not change links; Fupi would refuse. */}
                  {link.status !== "blocked" && !ws.viewOnly ? (
                    <ActionPanel.Section>
                      <Action.Push
                        title="Edit Link"
                        icon={Icon.Pencil}
                        shortcut={Keyboard.Shortcut.Common.Edit}
                        target={<EditLink link={link} onSaved={reload} />}
                      />
                      <Action
                        title={
                          link.status === "active" ? "Turn off" : "Turn on"
                        }
                        icon={link.status === "active" ? Icon.Pause : Icon.Play}
                        shortcut={{
                          macOS: { modifiers: ["cmd", "shift"], key: "t" },
                          Windows: { modifiers: ["ctrl", "shift"], key: "t" },
                        }}
                        onAction={() => toggle(link)}
                      />
                      <Action
                        title={link.locked ? "Unlock Link" : "Lock Link"}
                        icon={link.locked ? Icon.LockUnlocked : Icon.Lock}
                        shortcut={{
                          macOS: { modifiers: ["cmd", "shift"], key: "l" },
                          Windows: { modifiers: ["ctrl", "shift"], key: "l" },
                        }}
                        onAction={() => setLocked(link, !link.locked)}
                      />
                      <Action
                        title="Delete Link"
                        icon={Icon.Trash}
                        style={Action.Style.Destructive}
                        shortcut={Keyboard.Shortcut.Common.Remove}
                        onAction={() => remove(link)}
                      />
                    </ActionPanel.Section>
                  ) : null}
                  <ActionPanel.Section>
                    <Action
                      title="Refresh"
                      icon={Icon.ArrowClockwise}
                      shortcut={Keyboard.Shortcut.Common.Refresh}
                      onAction={reload}
                    />
                    <SwitchWorkspaceAction ws={ws} />
                    <Action.OpenInBrowser title="Open Fupi" url={APP_URL} />
                    <SignOutAction />
                  </ActionPanel.Section>
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}

export default withAccessToken(fupiAuth)(Command);

function SignOutAction() {
  if (!usesSignIn()) return null;
  return (
    <Action
      title="Sign out of Fupi"
      icon={Icon.Logout}
      onAction={async () => {
        await signOut();
        await showHUD("Signed out of Fupi");
        await popToRoot();
      }}
    />
  );
}
