import {
  Action,
  ActionPanel,
  Color,
  Icon,
  List,
  Toast,
  showToast,
} from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect, useRef, useState } from "react";
import {
  announcementMarkdown,
  readSnapshot,
  refreshTrackers,
  resetAge,
  skipWait,
} from "./trackers";

export default function ResetStatus() {
  const [initialData] = useState(readSnapshot);
  const [now, setNow] = useState(Date.now);
  const [showDetails, setShowDetails] = useState(false);
  const lastFailure = useRef(0);

  const {
    data: snapshot,
    isLoading,
    revalidate,
  } = useCachedPromise(refreshTrackers, [], {
    initialData,
    onData(result) {
      setNow(Date.now());
      if (
        result.error &&
        result.trackers.length &&
        result.attemptedAt !== lastFailure.current
      ) {
        lastFailure.current = result.attemptedAt;
        showToast({
          style: Toast.Style.Failure,
          title: "Showing saved status",
          message: result.error,
          primaryAction: {
            title: "Try Again",
            onAction(toast) {
              toast.hide();
              tryAgain();
            },
          },
        });
      }
    },
  });

  function tryAgain() {
    skipWait();
    revalidate();
  }

  // Keeps the ages current. refreshTrackers only sends a request when the last
  // one is at least 15 minutes old.
  useEffect(() => {
    const timer = setInterval(revalidate, 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);

  return (
    <List
      isLoading={isLoading}
      isShowingDetail={showDetails}
      searchBarPlaceholder="Find a tracker…"
    >
      {snapshot.error && !snapshot.trackers.length ? (
        <List.EmptyView
          icon={Icon.ExclamationMark}
          title="Couldn't load reset status"
          description={snapshot.error}
          actions={
            <ActionPanel>
              <Action
                title="Try Again"
                icon={Icon.ArrowClockwise}
                onAction={tryAgain}
              />
            </ActionPanel>
          }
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
