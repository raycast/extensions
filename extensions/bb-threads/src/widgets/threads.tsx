import { Action, ActionPanel, Icon, Toast, Widget, getPreferenceValues, showToast } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { loadThreads, openBbApp } from "../lib/bb";
import { pickThreads, shortAgo, type ShownThread } from "../lib/threads";
import { LOOK, showInBb } from "../lib/ui";

const LIVE_REFRESH_MS = 20_000; // while the card is on screen

async function loadCard(bbPath: string, includeRunning: boolean): Promise<ShownThread[]> {
  const { threads, projects } = await loadThreads(bbPath);
  return pickThreads(threads, projects, { includeRunning });
}

async function showOpenFailure(e: Error) {
  await showToast(Toast.Style.Failure, "Couldn't open bb", e.message);
}

async function openFromWidget(bbPath: string, threadId: string) {
  const failed = await showInBb(bbPath, threadId);
  if (failed) await showToast(Toast.Style.Failure, "Couldn't open the thread", failed);
}

export default function Threads() {
  const { bbPath = "", includeRunning } = getPreferenceValues<Preferences.Widgets.Threads>();
  // Shows the last card straight away while bb is asked again.
  const {
    data: threads = [],
    error,
    isLoading,
    revalidate: refresh,
  } = useCachedPromise(loadCard, [bbPath, includeRunning], {
    keepPreviousData: true,
    onError: () => undefined, // the card shows the error itself; a widget has no window for a toast
  });

  useEffect(() => {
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
          <Action title="Open bb" icon={Icon.AppWindow} onAction={() => openBbApp().catch(showOpenFailure)} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={refresh} />
        </ActionPanel>
      }
    >
      {/* After a failed refresh, show the error rather than rows that may be out of date. */}
      {(error ? [] : threads).map((t) => {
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
        <Widget.EmptyState title="Can't reach bb" subtitle={error.message} />
      ) : (
        <Widget.EmptyState title="All caught up" subtitle="No bb threads need you" />
      )}
    </Widget.List>
  );
}
