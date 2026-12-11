import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  Toast,
  showToast,
} from "@raycast/api";
import { useEffect, useState } from "react";
import {
  announcementMarkdown,
  readSnapshot,
  refreshTrackers,
  resetAge,
} from "./trackers";

export default function ResetStatus() {
  const [snapshot, setSnapshot] = useState(readSnapshot);
  const [now, setNow] = useState(Date.now);
  const [loading, setLoading] = useState(
    !snapshot.trackers.length && !snapshot.failed,
  );
  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    let active = true;
    let lastFailure = 0;

    async function update() {
      const result = await refreshTrackers();
      if (!active) return;
      setSnapshot(result);
      setNow(Date.now());
      setLoading(false);
      if (
        result.failed &&
        result.trackers.length &&
        result.attemptedAt !== lastFailure
      ) {
        lastFailure = result.attemptedAt;
        await showToast({
          style: Toast.Style.Failure,
          title: "Couldn't refresh",
          message: "Showing saved reset status",
        });
      }
    }

    function tick() {
      update().catch(() => {
        if (active) setLoading(false);
      });
    }

    tick();
    const timer = setInterval(tick, 60_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  return (
    <List
      isLoading={loading}
      isShowingDetail={showDetails}
      searchBarPlaceholder="Find a tracker…"
    >
      {!loading && !snapshot.trackers.length ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Couldn't load reset status"
        />
      ) : null}
      {snapshot.trackers.map((tracker) => {
        const age = resetAge(tracker.resetAt, now);
        const dot = {
          source: Icon.CircleFilled,
          tintColor: age.recent ? Color.Green : Color.SecondaryText,
        };
        const detail = showDetails ? (
          <List.Item.Detail
            markdown={
              tracker.text
                ? announcementMarkdown(tracker.text)
                : "No reset announcement available."
            }
            metadata={
              <List.Item.Detail.Metadata>
                <List.Item.Detail.Metadata.Label
                  title="Last Reset"
                  text={age.label}
                  icon={dot}
                />
              </List.Item.Detail.Metadata>
            }
          />
        ) : undefined;

        return (
          <List.Item
            key={tracker.id}
            title={tracker.name}
            detail={detail}
            accessories={
              showDetails ? undefined : [{ icon: dot, text: age.label }]
            }
            actions={
              <ActionPanel>
                <Action.OpenInBrowser title="Open Tracker" url={tracker.url} />
                <Action
                  title={
                    showDetails ? "Hide Reset Details" : "Show Reset Details"
                  }
                  icon={Icon.Sidebar}
                  shortcut={{ modifiers: ["cmd"], key: "d" }}
                  onAction={() => setShowDetails(!showDetails)}
                />
                <Action.CopyToClipboard
                  title="Copy Tracker Link"
                  content={tracker.url}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}
