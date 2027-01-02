import { Action, ActionPanel, Application, Color, Icon, Widget, getApplications } from "@raycast/api";
import { ReactNode, useEffect, useRef, useState } from "react";
import {
  ACCURACY_ICON_COLOR,
  Trend,
  accuracyTrend,
  formatAccuracyTitle,
  formatWordsTitle,
  formatWpmTitle,
  updatedTooltip,
  wordsDailyAvgText,
  wpmTrend,
} from "../format";
import { CardState, PeakTockClient, createCardController, createControllerSlot } from "../connection";
import { requestSharing, requestToday } from "../socket";
import { EmptyReason, TodaySummary } from "../summary";

/** Developer ID build first. The Mac App Store build is verified separately before it is supported. */
const PEAKTOCK_BUNDLE_IDS = ["com.peaktock.app", "com.peaktock.app.debug"];

/** Pilot setting: ask PeakTock again this often while the card is visible. */
const VISIBLE_POLL_MS = 30_000;

/** PeakTock runs with sharing off, which is how every launch starts. Also shown while the first request runs. */
const NOT_CONNECTED_TEXT = { title: "PeakTock Today", subtitle: "Press Enter to connect PeakTock" };
const CONNECTING_TEXT = { title: "PeakTock Today", subtitle: "Connecting PeakTock…" };
const CONNECT_FAILED_TEXT = { title: "Connect didn't finish", subtitle: "Press Enter to try again" };
const DISCONNECTING_TEXT = { title: "PeakTock Today", subtitle: "Disconnecting PeakTock…" };
/** PeakTock did not confirm Disconnect. This card asks for nothing until a retry is confirmed. */
const DISCONNECT_FAILED_TEXT = { title: "Disconnect didn't finish", subtitle: "Press Enter to try again" };

const UNAVAILABLE_TEXT = { title: "Today's stats aren't available", subtitle: "Reload Stats in a moment" };

function emptyText(reason: EmptyReason, appFound: boolean): { title: string; subtitle: string } {
  switch (reason) {
    case "notRunning":
      return {
        title: "PeakTock isn't running",
        subtitle: appFound ? "Press Enter to open PeakTock" : "Open PeakTock to see today's stats",
      };
    case "unavailable":
    case "malformed":
      return UNAVAILABLE_TEXT;
    case "unknownSchema":
      return { title: "Update needed", subtitle: "PeakTock and this extension use different versions" };
    case "notToday":
      return { title: "No stats for today yet", subtitle: "Type with PeakTock running to update this card" };
    case "noData":
      return { title: "No typing yet today", subtitle: "Type with PeakTock running to update this card" };
  }
}

async function findPeakTock(): Promise<Application | undefined> {
  try {
    const apps = await getApplications();
    for (const bundleId of PEAKTOCK_BUNDLE_IDS) {
      const app = apps.find((candidate) => candidate.bundleId === bundleId);
      if (app) return app;
    }
  } catch {
    // App lookup is optional. The card still shows the stats without it.
  }
  return undefined;
}

function trendAccessory(trend: Trend | null, tooltip: string): Widget.Accessory[] {
  return trend ? [{ text: { value: trend.text, color: trend.color }, tooltip }] : [];
}

function formatBaseline(value: number | null, suffix: string, decimals = 0): string {
  return value === null ? "unavailable" : `${value.toFixed(decimals)}${suffix}`;
}

/** The three B2 rows, returned as an array so the items are direct children of `Widget.List`. */
export function summaryRows(summary: TodaySummary) {
  const updated = updatedTooltip(summary.date, summary.generatedAt, summary.timeZone);
  const wordsAvg = wordsDailyAvgText(summary.wordsDailyAvg);

  return [
    <Widget.List.Item
      key="wpm"
      id="wpm"
      icon={{ value: "peaktock.png", tooltip: `WPM · ${updated}` }}
      title={formatWpmTitle(summary.wpm)}
      subtitle="PeakTock"
      accessories={trendAccessory(
        wpmTrend(summary.wpm, summary.wpmAvg7d),
        `7-day average ${formatBaseline(summary.wpmAvg7d, " WPM")} · ${updated}`,
      )}
    />,
    <Widget.List.Item
      key="words"
      id="words"
      icon={{ value: { source: Icon.Keyboard, tintColor: Color.SecondaryText }, tooltip: `Words typed · ${updated}` }}
      title={formatWordsTitle(summary.wordsTyped)}
      subtitle="words"
      accessories={wordsAvg ? [{ text: wordsAvg, tooltip: `Daily average words typed · ${updated}` }] : []}
    />,
    <Widget.List.Item
      key="accuracy"
      id="accuracy"
      icon={{ value: { source: Icon.Checkmark, tintColor: ACCURACY_ICON_COLOR }, tooltip: `Accuracy · ${updated}` }}
      title={formatAccuracyTitle(summary.accuracy)}
      subtitle="accuracy"
      accessories={trendAccessory(
        accuracyTrend(summary.accuracy, summary.accuracyAvg7d),
        `7-day average ${formatBaseline(summary.accuracyAvg7d, "%", 1)} · ${updated}`,
      )}
    />,
  ];
}

const peakTock: PeakTockClient = {
  today: (signal) => requestToday(undefined, undefined, undefined, signal),
  sharing: (operation) => requestSharing(operation),
};

export type TodayCardProps = {
  /** `undefined` until the first load finishes. */
  card: CardState | undefined;
  /** `undefined` while the lookup runs, `null` when PeakTock is not installed. */
  app: Application | null | undefined;
  onReload: () => void;
  onConnect: () => void;
  onDisconnect: () => void;
};

/** A card with no stats: only a message, an optional primary action and Open PeakTock. */
function messageCard(
  text: { title: string; subtitle: string },
  isLoading: boolean,
  primary: ReactNode,
  openApp: ReactNode,
) {
  // Separate children, not an array, so React needs no keys.
  const actions = (
    <ActionPanel>
      {primary}
      {openApp}
    </ActionPanel>
  );
  return (
    <Widget.List isLoading={isLoading} layout={Widget.List.Layout.Rows} actions={actions}>
      <Widget.EmptyState title={text.title} subtitle={text.subtitle} />
    </Widget.List>
  );
}

/**
 * The card for a given state. No hooks, so tests can call it as a function and
 * inspect the element tree. The card loads until both the first load and the
 * app lookup finish.
 */
export function TodayCard({ card, app, onReload, onConnect, onDisconnect }: TodayCardProps) {
  const isLoading = card === undefined || app === undefined;
  const openApp = app ? <Action.Open title="Open PeakTock" target={app.path} icon={{ fileIcon: app.path }} /> : null;

  const connectAction = <Action title="Connect PeakTock" icon={Icon.Link} onAction={onConnect} />;
  const disconnectAction = (
    <Action
      title="Disconnect PeakTock"
      icon={Icon.XMarkCircle}
      style={Action.Style.Destructive}
      onAction={onDisconnect}
    />
  );

  switch (card?.status) {
    case undefined:
      return messageCard(NOT_CONNECTED_TEXT, true, null, openApp);
    case "notConnected":
      return messageCard(NOT_CONNECTED_TEXT, isLoading, connectAction, openApp);
    case "connecting":
      return messageCard(CONNECTING_TEXT, true, null, openApp);
    case "connectFailed":
      return messageCard(CONNECT_FAILED_TEXT, isLoading, connectAction, openApp);
    case "disconnecting":
      return messageCard(DISCONNECTING_TEXT, true, null, openApp);
    case "disconnectFailed":
      return messageCard(DISCONNECT_FAILED_TEXT, isLoading, disconnectAction, openApp);
    case "connected":
      break;
  }

  const { result } = card;
  // A PeakTock that is not running shares nothing. Every other card keeps
  // Disconnect: "Update needed" can come from a PeakTock that accepted Connect
  // and sends an unfamiliar stats format, so sharing may be on. An older
  // PeakTock that rejects Disconnect leaves the card on the retry.
  const canDisconnect = !(result.kind === "empty" && result.reason === "notRunning");
  const empty = result.kind === "empty" ? emptyText(result.reason, Boolean(app)) : emptyText("noData", Boolean(app));
  return (
    <Widget.List
      isLoading={isLoading}
      layout={Widget.List.Layout.Rows}
      actions={
        <ActionPanel>
          {openApp}
          <Action title="Reload Stats" icon={Icon.ArrowClockwise} onAction={onReload} />
          {canDisconnect && disconnectAction}
        </ActionPanel>
      }
    >
      <Widget.EmptyState title={empty.title} subtitle={empty.subtitle} />
      {result.kind === "ok" ? summaryRows(result.summary) : null}
    </Widget.List>
  );
}

export default function PeakTockToday() {
  const [card, setCard] = useState<CardState>();
  const [app, setApp] = useState<Application | null>();
  // Exists from the first render, so Enter works even before the effect below runs.
  const controller = useRef(createControllerSlot(() => createCardController(peakTock, setCard))).current;

  useEffect(() => {
    let active = true;
    void findPeakTock().then((peakTockApp) => {
      if (active) setApp(peakTockApp ?? null);
    });
    // Previews run this too. They show what PeakTock says and have no actions.
    void controller.get().refresh();
    const timer = setInterval(() => void controller.get().refresh(), VISIBLE_POLL_MS);
    return () => {
      active = false;
      clearInterval(timer);
      controller.dispose();
    };
  }, [controller]);

  return (
    <TodayCard
      card={card}
      app={app}
      onReload={() => void controller.get().refresh()}
      onConnect={() => void controller.get().connect()}
      onDisconnect={() => void controller.get().disconnect()}
    />
  );
}
