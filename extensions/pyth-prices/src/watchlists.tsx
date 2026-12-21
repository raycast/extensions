import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
} from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { EditApiKey } from "./actions";
import { useWatchlists } from "./useWatchlists";
import { WatchlistForm } from "./WatchlistForm";
import type { Watchlists } from "./watchlistStore";
import { activateList, removeList } from "./watchlistStore";

export default function ManageWatchlists() {
  const { lists, save, reset, error, corrupt, retry } = useWatchlists();

  async function update(saving: Promise<Watchlists>) {
    try {
      const next = await saving;
      await showToast({
        style: Toast.Style.Success,
        title: `Showing ${next[0].name} in Pyth Prices`,
      });
    } catch (failure) {
      await showFailureToast(failure, { title: "Couldn’t save watchlists" });
    }
  }

  return (
    <List
      actions={
        error ? (
          <ActionPanel>
            <Action
              icon={Icon.ArrowClockwise}
              onAction={retry}
              shortcut={Keyboard.Shortcut.Common.Refresh}
              title="Retry"
            />
            {corrupt && (
              <Action
                icon={Icon.Trash}
                onAction={async () => {
                  if (
                    await confirmAlert({
                      message:
                        "Replace unreadable watchlists with BTC and ETH? This cannot be undone.",
                      primaryAction: {
                        style: Alert.ActionStyle.Destructive,
                        title: "Reset Watchlists",
                      },
                      title: "Reset watchlists?",
                    })
                  ) {
                    await update(reset());
                  }
                }}
                style={Action.Style.Destructive}
                title="Reset Watchlists"
              />
            )}
          </ActionPanel>
        ) : undefined
      }
      isLoading={!lists && !error}
      searchBarPlaceholder="Find a watchlist or symbol"
    >
      {error && (
        <List.EmptyView
          description={
            corrupt
              ? "Use Actions to reset unreadable watchlists."
              : "Retry loading your watchlists."
          }
          title="Couldn’t read watchlists"
        />
      )}
      {lists?.map((list) => (
        <List.Item
          accessories={list === lists[0] ? [{ tag: "In Widget" }] : []}
          actions={
            <ActionPanel>
              {list !== lists[0] && (
                <Action
                  icon={Icon.Eye}
                  onAction={() =>
                    update(save((saved) => activateList(saved, list.name)))
                  }
                  title="Show in Widget"
                />
              )}
              <Action.Push
                icon={Icon.Pencil}
                shortcut={Keyboard.Shortcut.Common.Edit}
                target={<WatchlistForm editing={list} save={save} />}
                title="Edit Watchlist"
              />
              <Action.Push
                icon={Icon.Plus}
                shortcut={Keyboard.Shortcut.Common.New}
                target={<WatchlistForm save={save} />}
                title="New Watchlist"
              />
              <EditApiKey />
              {lists.length > 1 && (
                <Action
                  icon={Icon.Trash}
                  onAction={async () => {
                    if (
                      await confirmAlert({
                        primaryAction: {
                          style: Alert.ActionStyle.Destructive,
                          title: "Delete",
                        },
                        title: `Delete “${list.name}”?`,
                      })
                    ) {
                      await update(
                        save((saved) => removeList(saved, list.name)),
                      );
                    }
                  }}
                  shortcut={Keyboard.Shortcut.Common.Remove}
                  style={Action.Style.Destructive}
                  title="Delete Watchlist"
                />
              )}
            </ActionPanel>
          }
          icon={list === lists[0] ? Icon.CheckCircle : Icon.LineChart}
          id={list.name}
          key={list.name}
          keywords={list.feeds.map((feed) => feed.symbol)}
          subtitle={list.feeds.map((feed) => feed.symbol).join("  ·  ")}
          title={list.name}
        />
      ))}
    </List>
  );
}
