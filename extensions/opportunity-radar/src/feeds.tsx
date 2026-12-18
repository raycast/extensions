import {
  Action,
  ActionPanel,
  Alert,
  Color,
  confirmAlert,
  Icon,
  LaunchProps,
  List,
  showToast,
  Toast,
  Keyboard,
} from "@raycast/api";
import { FeedForm, promptFor } from "./create-feed";
import { useRadar } from "./radar";
import {
  accountErrorMessage,
  dashboard,
  reviewChecks,
  wallet,
  reconnect,
} from "./account";
import { Results } from "./results";
import { deleteFeed, pinFeed, saveAndPin, useLibrary } from "./storage";

export default function Feeds({
  launchContext,
}: LaunchProps<{ launchContext: { feedId?: string; story?: string } }>) {
  const { library, error } = useLibrary();
  const { checks, balance, loading, syncError, forFeed, label, refresh } =
    useRadar();
  const all = [
    ...(library?.feeds ?? []),
    ...checks
      .filter((c) => !library?.feeds.some((f) => f.id === c.id))
      .map((c) => ({ id: c.id, ...c.filters })),
  ];
  const current = all.find((feed) => feed.id === launchContext?.feedId);
  if (current)
    return <Results feed={current} selected={launchContext?.story} />;
  const accountActions = (
    <>
      <Action.OpenInBrowser
        title="Manage Feeds on the Dashboard"
        url={dashboard}
        icon={Icon.Globe}
      />
      <Action
        title="Sync Scheduled Feeds"
        icon={Icon.ArrowClockwise}
        onAction={async () => {
          try {
            await reconnect();
            refresh();
          } catch {
            await showToast({
              style: Toast.Style.Failure,
              title: "Could not connect to AgentRouter",
            });
          }
        }}
      />
    </>
  );
  const create = (
    <Action.Push
      title="Create Custom Feed"
      icon={Icon.Plus}
      shortcut={Keyboard.Shortcut.Common.New}
      target={<FeedForm />}
    />
  );
  return (
    <List
      isLoading={loading || (!library && !error)}
      searchBarPlaceholder="Search saved feeds…"
    >
      <List.EmptyView
        icon={Icon.Rss}
        title={
          error
            ? "Cannot read saved feeds"
            : syncError
              ? "Cannot sync scheduled feeds"
              : "No saved feeds"
        }
        description={
          error
            ? "Try opening this command again."
            : syncError
              ? "Try syncing again or open the dashboard."
              : "Create a feed to personalize the widget."
        }
        actions={
          <ActionPanel>
            {syncError && (
              <Action
                title="Retry"
                icon={Icon.ArrowClockwise}
                onAction={refresh}
              />
            )}
            {create}
            {accountActions}
          </ActionPanel>
        }
      />
      <List.Section
        title={
          syncError
            ? "Sync unavailable · Manage updates on the dashboard"
            : "Your feeds"
        }
        subtitle={balance !== undefined ? "Wallet $" + balance : undefined}
      >
        {all.map((feed) => {
          const check = checks.find((c) => c.id === feed.id);
          const local = library?.feeds.some((f) => f.id === feed.id);
          const changed =
            check &&
            (check.filters.name !== feed.name ||
              ["products", "sources", "terms"].some((k) => {
                const key = k as keyof typeof check.filters;
                return (
                  JSON.stringify(check.filters[key]) !==
                  JSON.stringify(feed[key])
                );
              }));
          const summary =
            check?.status === "paused"
              ? "Paused · Add funds"
              : check?.warning === "low"
                ? "Low balance"
                : check?.status === "active"
                  ? changed
                    ? "Local edits pending · Review daily updates"
                    : "Daily · Up to $" + check.cap
                  : check?.status === "stopped"
                    ? "Stopped"
                    : check?.status === "error"
                      ? "Update failed"
                      : label;
          const active = feed.id === library?.pin;
          return (
            <List.Item
              key={feed.id}
              title={feed.name}
              subtitle={forFeed(feed).length + " matches · " + summary}
              icon={
                active ? { source: Icon.Pin, tintColor: Color.Green } : Icon.Rss
              }
              accessories={
                active
                  ? [{ tag: { value: "On widget", color: Color.Green } }]
                  : []
              }
              actions={
                <ActionPanel>
                  {check?.warning && (
                    <Action.OpenInBrowser
                      title="Add Funds"
                      url={wallet}
                      icon={Icon.Plus}
                    />
                  )}
                  <Action.Push
                    title="View Matches"
                    icon={Icon.Eye}
                    target={<Results feed={feed} />}
                  />
                  <Action
                    title={
                      check?.status === "stopped"
                        ? "Resume Updates"
                        : check
                          ? "Review Daily Updates"
                          : "Set up Daily Updates"
                    }
                    icon={Icon.Clock}
                    onAction={async () => {
                      try {
                        await reviewChecks(feed);
                      } catch (e) {
                        await showToast({
                          style: Toast.Style.Failure,
                          title: "Could not review daily updates",
                          message: accountErrorMessage(e),
                        });
                      }
                    }}
                  />
                  {accountActions}
                  <Action
                    title={active ? "Restore Public Widget" : "Pin to Widget"}
                    icon={active ? Icon.PinDisabled : Icon.Pin}
                    onAction={async () => {
                      if (local) await pinFeed(active ? undefined : feed.id);
                      else await saveAndPin(feed);
                      await showToast({
                        style: Toast.Style.Success,
                        title: active
                          ? "Public widget restored"
                          : "Pinned " + feed.name,
                      });
                    }}
                  />
                  <Action.Push
                    title="Edit Feed"
                    icon={Icon.Pencil}
                    shortcut={Keyboard.Shortcut.Common.Edit}
                    target={<FeedForm feed={feed} />}
                  />
                  <Action.CopyToClipboard
                    title="Copy AgentRouter Prompt"
                    content={promptFor(feed)}
                  />
                  {create}
                  {local && (!check || check.status === "stopped") && (
                    <Action
                      title="Remove Local Feed"
                      style={Action.Style.Destructive}
                      icon={Icon.Trash}
                      shortcut={Keyboard.Shortcut.Common.Remove}
                      onAction={async () => {
                        if (
                          await confirmAlert({
                            title: "Delete “" + feed.name + "”?",
                            message:
                              "This only removes the local copy. Stop daily updates on the dashboard.",
                            primaryAction: {
                              title: "Delete",
                              style: Alert.ActionStyle.Destructive,
                            },
                          })
                        )
                          await deleteFeed(feed.id);
                      }}
                    />
                  )}
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
}
