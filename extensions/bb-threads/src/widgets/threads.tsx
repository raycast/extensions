import { Action, ActionPanel, Icon, Toast, Widget, getPreferenceValues, showToast } from "@raycast/api";
import { useCallback, useEffect, useState } from "react";
import { BbError, loadThreads } from "../lib/bb";
import { pickThreads, shortAgo, type ShownThread } from "../lib/threads";
import { BB_APP, LOOK, showInBb } from "../lib/ui";

const LIVE_REFRESH_MS = 20_000; // while the card is on screen

type Prefs = { bbPath?: string; includeRunning?: boolean; sampleData?: boolean };

async function openFromWidget(bbPath: string, threadId: string) {
  const failed = await showInBb(bbPath, threadId);
  if (failed) await showToast(Toast.Style.Failure, "Couldn't open the thread", failed);
}

export default function Threads() {
  const { bbPath = "", includeRunning = true, sampleData = false } = getPreferenceValues<Prefs>();
  const [threads, setThreads] = useState<ShownThread[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const { threads, projects } = await loadThreads(bbPath, sampleData);
      setThreads(pickThreads(threads, projects, { includeRunning }));
      setError(null);
    } catch (e) {
      setError(e instanceof BbError ? e.message : "Something went wrong reading bb");
      setThreads([]);
    } finally {
      setIsLoading(false);
    }
  }, [bbPath, includeRunning, sampleData]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, LIVE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const now = Date.now();

  return (
    <Widget.List
      layout={Widget.List.Layout.Rows}
      isLoading={isLoading}
      actions={
        <ActionPanel>
          <Action.Open title="Open bb" target={BB_APP} icon={Icon.AppWindow} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
        </ActionPanel>
      }
    >
      {threads.map((t) => {
        const look = LOOK[t.reason];
        return (
          <Widget.List.Item
            key={t.id}
            id={t.id}
            title={t.title}
            subtitle={t.project}
            icon={{ value: { source: look.icon, tintColor: look.color }, tooltip: look.label }}
            accessories={[{ text: shortAgo(t.at, now), tooltip: look.label }]}
            actions={
              <ActionPanel>
                <Action title="Open in bb" icon={Icon.AppWindow} onAction={() => openFromWidget(bbPath, t.id)} />
                <Action.CopyToClipboard title="Copy Thread ID" content={t.id} />
              </ActionPanel>
            }
          />
        );
      })}
      {error ? (
        <Widget.EmptyState title="Can't reach bb" subtitle={error} />
      ) : (
        <Widget.EmptyState title="All caught up" subtitle="No bb threads need you" />
      )}
    </Widget.List>
  );
}
