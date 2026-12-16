import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { usePromise } from "@raycast/utils";
import { useEffect } from "react";
import { historyIsOff, readNewestEntry } from "../lib/history";
import { isStale, lastResultSummary, lastResultTooltip } from "../lib/last-result";
import { pingToString, speedToString } from "../lib/utils";

const loadLast = async () => ({ last: await readNewestEntry(), now: new Date() });

// The widget only reads the newest test in Speed Test History, and leaves removing old ones to the commands: it
// also runs for previews and right after a preference changes. It never starts a test: a test uses a lot of
// bandwidth, counts against Ookla's rate limit and takes longer than a widget run may.
export default function LastSpeedTest() {
  // No toast: a failure shows on the card.
  const { data, error, isLoading, revalidate } = usePromise(loadLast, [], { onError: () => {} });

  // While the card is visible, pick up a test that finished in the meantime and keep its age current.
  useEffect(() => {
    const timer = setInterval(revalidate, 60_000);
    return () => clearInterval(timer);
  }, [revalidate]);

  const last = error ? undefined : data?.last;
  const stale = last ? isStale(last, data!.now) : false;
  const tooltip = last ? lastResultTooltip(last, data!.now) : undefined;
  const copy = last && <Action.CopyToClipboard title="Copy Results" content={lastResultSummary(last)} />;
  const openHistory = (
    <Action
      title="Open Speed Test History"
      icon={Icon.Clock}
      onAction={() => launchCommand({ name: "history", type: LaunchType.UserInitiated })}
    />
  );

  return (
    <Widget.Stats
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {/* A stray click never starts a bandwidth-heavy test when there is something else to open. */}
          {last?.url && <Action.OpenInBrowser title="Open Results in Browser" url={last.url} />}
          {last && !last.url && copy}
          {error && openHistory}
          <Action
            title="Run Speedtest"
            icon={Icon.Gauge}
            onAction={() => launchCommand({ name: "index", type: LaunchType.UserInitiated })}
          />
          {last?.url && copy}
          {!error && openHistory}
        </ActionPanel>
      }
    >
      {error ? (
        <Widget.EmptyState title="Couldn't load the last test" subtitle="Open Speed Test History for details" />
      ) : !data ? (
        <Widget.EmptyState title="Loading the last test…" />
      ) : historyIsOff() ? (
        <Widget.EmptyState title="Speed test history is off" subtitle="Choose a History Size in the preferences" />
      ) : (
        <Widget.EmptyState title="No speed test yet" subtitle="Run Speedtest to see results here" />
      )}
      {last &&
        [
          { title: "Download", value: speedToString(last.download) },
          { title: "Upload", value: speedToString(last.upload) },
          { title: "Ping", value: pingToString(last.ping) },
        ].map((item) => <Widget.Stats.Item key={item.title} {...item} isStale={stale} tooltip={tooltip} />)}
    </Widget.Stats>
  );
}
