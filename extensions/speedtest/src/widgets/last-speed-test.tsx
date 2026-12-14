import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { useEffect, useState } from "react";
import { isStale, lastResultSummary, lastResultTooltip, readLastResult } from "../lib/last-result";
import { pingToString, speedToString } from "../lib/utils";

// The widget only reads the result the command saved. It never starts a test: a test uses a lot of
// bandwidth, counts against Ookla's rate limit and takes longer than a widget run may.
export default function LastSpeedTest() {
  const [last, setLast] = useState(readLastResult);
  const [now, setNow] = useState(() => new Date());

  // While the card is visible, pick up a test that finished in the meantime and keep its age current.
  useEffect(() => {
    const timer = setInterval(() => {
      setLast(readLastResult());
      setNow(new Date());
    }, 60_000);
    return () => clearInterval(timer);
  }, []);

  const stale = last ? isStale(last, now) : false;
  const tooltip = last ? lastResultTooltip(last, now) : undefined;
  const copy = last && <Action.CopyToClipboard title="Copy Results" content={lastResultSummary(last)} />;

  return (
    <Widget.Stats
      isLoading={false}
      actions={
        <ActionPanel>
          {/* With a result, a stray click opens it: only an explicit choice starts a bandwidth-heavy test. */}
          {last?.url && <Action.OpenInBrowser title="Open Results in Browser" url={last.url} />}
          {last && !last.url && copy}
          <Action
            title="Run Speedtest"
            icon={Icon.Gauge}
            onAction={() => launchCommand({ name: "index", type: LaunchType.UserInitiated })}
          />
          {last?.url && copy}
        </ActionPanel>
      }
    >
      <Widget.EmptyState title="No speed test yet" subtitle="Run Speedtest to see results here" />
      {last &&
        [
          { title: "Download", value: speedToString(last.download) },
          { title: "Upload", value: speedToString(last.upload) },
          { title: "Ping", value: pingToString(last.ping) },
        ].map((item) => <Widget.Stats.Item key={item.title} {...item} isStale={stale} tooltip={tooltip} />)}
    </Widget.Stats>
  );
}
