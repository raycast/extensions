import { Action, ActionPanel, Icon, LaunchType, Widget, launchCommand } from "@raycast/api";
import { showFailureToast, useCachedPromise } from "@raycast/utils";
import { useEffect } from "react";
import { LOOKS } from "../lib/icons";
import { State, statusTitle } from "../lib/model";
import { reveal } from "../lib/open";
import { openRexApp } from "../lib/rex";
import { currentSessions } from "../lib/sessions";

const SHOWN: State[] = ["blocked", "error", "done"];
// The status shows only as an icon, leaving the row's width to the tab and session names
const KIND_ICONS: Record<string, Icon> = { question: Icon.QuestionMarkCircle, auth: Icon.Key };
// Asks again while the card shows, rather than following Rex's events, so no rex process outlives the widget
const VISIBLE_REFRESH_MS = 15000;
// A refresh has to end before the next one replaces it, and before Raycast stops it at 30 seconds
const REFRESH_TIMEOUT_MS = 10000;
// Raycast leaves out any more than this
const MAX_ITEMS = 12;

async function openSessions() {
  try {
    await launchCommand({ name: "sessions", type: LaunchType.UserInitiated });
  } catch (error) {
    await showFailureToast(error, { title: "Couldn't Open Rex Sessions" });
  }
}

export default function NeedsYou() {
  const { data, error, isLoading, revalidate } = useCachedPromise(currentSessions, [REFRESH_TIMEOUT_MS], {
    keepPreviousData: true,
    onError: () => {},
  });

  useEffect(() => {
    const timer = setInterval(revalidate, VISIBLE_REFRESH_MS);
    return () => clearInterval(timer);
  }, [revalidate]);

  const tabs = (error ? [] : (data ?? [])).flatMap((session) =>
    session.tabs.flatMap((tab) => (tab.status ? { session, tab, status: tab.status } : [])),
  );
  const waiting = tabs
    .filter(({ status }) => SHOWN.includes(status.state))
    // Most pressing first, then the latest, so tabs left done long ago sink to the end
    .sort(
      (a, b) =>
        SHOWN.indexOf(a.status.state) - SHOWN.indexOf(b.status.state) ||
        (b.status.updated ?? "").localeCompare(a.status.updated ?? ""),
    )
    .slice(0, MAX_ITEMS);
  // Name the host only when the card mixes hosts; otherwise it repeats on every row
  const mixedHosts = new Set(waiting.map(({ session }) => session.host)).size > 1;
  const working = tabs.filter(({ status }) => status.state === "working").length;

  return (
    <Widget.List
      layout="rows"
      isLoading={isLoading}
      actions={
        <ActionPanel>
          {error && <Action title="Open Rex" icon={Icon.AppWindow} onAction={() => openRexApp().then(revalidate)} />}
          <Action title="Open Rex Sessions" icon={Icon.List} onAction={openSessions} />
          <Action title="Refresh" icon={Icon.ArrowClockwise} onAction={revalidate} />
        </ActionPanel>
      }
    >
      {error ? (
        <Widget.EmptyState title="Can't Reach Rex" subtitle={error.message} />
      ) : (
        <Widget.EmptyState
          title="Nothing needs you"
          subtitle={working ? `${working} ${working === 1 ? "tab" : "tabs"} working` : undefined}
        />
      )}
      {waiting.map(({ session, tab, status }) => {
        const look = LOOKS[status.state];
        return (
          <Widget.List.Item
            key={`${session.host}:${session.id}:${tab.id}`}
            id={`${session.host}:${session.id}:${tab.id}`}
            title={tab.name}
            subtitle={mixedHosts && session.host ? `${session.label} on ${session.host}` : session.label}
            icon={{
              value: { source: (status.kind && KIND_ICONS[status.kind]) || look.icon, tintColor: look.color },
              tooltip: statusTitle(status),
            }}
            actions={
              <ActionPanel>
                <Action
                  title="Go to Tab"
                  icon={Icon.AppWindow}
                  onAction={() =>
                    reveal(tab.name, session.host, {
                      session_id: session.id,
                      window_id: tab.id,
                      block_id: tab.panes > 1 ? status.block : undefined,
                    })
                  }
                />
                <Action title="Open Rex Sessions" icon={Icon.List} onAction={openSessions} />
              </ActionPanel>
            }
          />
        );
      })}
    </Widget.List>
  );
}
