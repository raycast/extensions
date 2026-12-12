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
  updateLink,
} from "./api";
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
  const [query, setQuery] = useState("");
  const [showDetail, setShowDetail] = useState(true);

  const { data, error, isLoading, pagination, revalidate, mutate } =
    useCachedPromise(
      (q: string) => async (options: { cursor?: string }) => {
        const page = await listLinks(q, options.cursor);
        return {
          data: page.data,
          hasMore: page.next_cursor !== null,
          cursor: page.next_cursor ?? undefined,
        };
      },
      [query],
      {
        keepPreviousData: true,
        onError: (e) => {
          showFailureToast(e, { title: "Could not load your links" });
        },
      },
    );

  async function toggle(link: Link) {
    const status = link.status === "active" ? "disabled" : "active";
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: status === "active" ? "Turning on..." : "Turning off...",
    });
    try {
      await mutate(updateLink(link.id, { status }), {
        optimisticUpdate: (links) =>
          links?.map((l) => (l.id === link.id ? { ...l, status } : l)),
      });
      toast.style = Toast.Style.Success;
      toast.title = status === "active" ? "Link turned on" : "Link turned off";
    } catch (e) {
      await showFailureToast(e, { title: "Could not change the link" });
    }
  }

  async function remove(link: Link) {
    const sure = await confirmAlert({
      title: `Delete ${link.short_url}?`,
      message: "The short link stops working at once. This cannot be undone.",
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!sure) return;
    const toast = await showToast({
      style: Toast.Style.Animated,
      title: "Deleting...",
    });
    try {
      await mutate(deleteLink(link.id), {
        optimisticUpdate: (links) => links?.filter((l) => l.id !== link.id),
      });
      toast.style = Toast.Style.Success;
      toast.title = "Link deleted";
    } catch (e) {
      await showFailureToast(e, { title: "Could not delete the link" });
    }
  }

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetail && (data?.length ?? 0) > 0}
      filtering={false}
      throttle
      onSearchTextChange={setQuery}
      searchBarPlaceholder="Search endings, destinations and notes"
      pagination={pagination}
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
            </ActionPanel>
          }
        />
      ) : (
        <List.EmptyView
          icon={Icon.Link}
          title={query ? "No links match" : "No links yet"}
          description={
            query
              ? "Try another word."
              : "Make one with the Shorten Link command."
          }
        />
      )}
      {data?.map((link) => {
        const status = STATUS[link.status];
        return (
          <List.Item
            key={link.id}
            icon={{ source: Icon.Link, tintColor: status.color }}
            title={`${link.domain}/${link.key}`}
            subtitle={showDetail ? undefined : link.url}
            accessories={[
              ...(link.status !== "active"
                ? [{ tag: { value: status.label, color: status.color } }]
                : []),
              { icon: Icon.Eye, text: String(link.clicks), tooltip: "Clicks" },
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
                {link.status !== "blocked" ? (
                  <ActionPanel.Section>
                    <Action.Push
                      title="Edit Link"
                      icon={Icon.Pencil}
                      shortcut={Keyboard.Shortcut.Common.Edit}
                      target={<EditLink link={link} onSaved={revalidate} />}
                    />
                    <Action
                      title={link.status === "active" ? "Turn off" : "Turn on"}
                      icon={link.status === "active" ? Icon.Pause : Icon.Play}
                      shortcut={Keyboard.Shortcut.Common.OpenWith}
                      onAction={() => toggle(link)}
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
                    onAction={revalidate}
                  />
                  <Action.OpenInBrowser title="Open Fupi" url={APP_URL} />
                  <SignOutAction />
                </ActionPanel.Section>
              </ActionPanel>
            }
          />
        );
      })}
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
