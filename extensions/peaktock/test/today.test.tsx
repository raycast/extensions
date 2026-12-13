import { Action, Application, Widget } from "@raycast/api";
import { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { CardState } from "../src/connection";
import { TodayCard } from "../src/widgets/today";
import { SummaryResult, TodaySummary } from "../src/summary";

// The Raycast runtime is not available in tests. Stand-ins keep the element types
// distinct, so the tests can read the card's element tree without rendering it.
vi.mock("@raycast/api", () => {
  const stub = (name: string) => Object.assign(() => null, { displayName: name });
  return {
    Widget: {
      List: Object.assign(stub("Widget.List"), { Item: stub("Widget.List.Item"), Layout: { Rows: "rows" } }),
      EmptyState: stub("Widget.EmptyState"),
    },
    Action: Object.assign(stub("Action"), {
      Open: stub("Action.Open"),
      Style: { Regular: "regular", Destructive: "destructive" },
    }),
    ActionPanel: stub("ActionPanel"),
    Icon: {
      Keyboard: "keyboard",
      Checkmark: "checkmark",
      ArrowClockwise: "arrow-clockwise",
      Link: "link",
      XMarkCircle: "x-mark-circle",
    },
    Color: { SecondaryText: "secondary-text" },
    getApplications: vi.fn(async () => []),
  };
});

type Props = Record<string, unknown> & { children?: ReactNode };
type Element = ReactElement<Props>;

const APP = { name: "PeakTock", path: "/Applications/PeakTock.app", bundleId: "com.peaktock.app" } as Application;

const SUMMARY: TodaySummary = {
  schemaVersion: 1,
  date: "2026-12-10",
  timeZone: "Europe/Berlin",
  generatedAt: 1796909525000,
  wpm: 84,
  wordsTyped: 1248,
  accuracy: 96.4,
  wpmAvg7d: 79.2,
  wordsDailyAvg: 1020,
  accuracyAvg7d: 96.8,
};

const OK: SummaryResult = { kind: "ok", summary: SUMMARY };
const NOT_CONNECTED: CardState = { status: "notConnected" };
const DISCONNECT_FAILED: CardState = { status: "disconnectFailed" };

const handlers = { onReload: () => undefined, onConnect: () => undefined, onDisconnect: () => undefined };

/** A connected card with this result, or `undefined` before the first load. */
function card(result: SummaryResult | undefined, app: Application | null | undefined): Element {
  const state: CardState | undefined = result === undefined ? undefined : { status: "connected", result };
  return TodayCard({ card: state, app, ...handlers }) as Element;
}

function notConnectedCard(app: Application | null | undefined): Element {
  return TodayCard({ card: NOT_CONNECTED, app, ...handlers }) as Element;
}

function titles(element: Element): unknown[] {
  return actions(element).map((action) => action.props.title);
}

/** Children flattened one level, without `null`. */
function children(element: Element): Element[] {
  return ([element.props.children] as unknown[]).flat(2).filter(Boolean) as Element[];
}

function rows(element: Element): Element[] {
  return children(element).filter((child) => child.type === Widget.List.Item);
}

function actions(element: Element): Element[] {
  return children(element.props.actions as Element);
}

describe("TodayCard loading state", () => {
  it.each([
    ["before the first read and app lookup", undefined, undefined, true],
    ["while the app lookup runs", OK, undefined, true],
    ["while the first read runs", undefined, APP, true],
    ["after both finish", OK, APP, false],
    ["after both finish without PeakTock installed", OK, null, false],
    ["for an empty state with the app found", { kind: "empty", reason: "notRunning" }, APP, false],
  ] as const)("%s: isLoading is %s", (_label, result, app, loading) => {
    expect(card(result as SummaryResult | undefined, app).props.isLoading).toBe(loading);
  });

  it("uses the rows layout", () => {
    expect(card(OK, APP).props.layout).toBe("rows");
  });

  it("finishes loading for a card that is not connected", () => {
    expect(notConnectedCard(APP).props.isLoading).toBe(false);
    expect(notConnectedCard(undefined).props.isLoading).toBe(true);
  });
});

describe("TodayCard before the user connects", () => {
  it("asks for Enter and makes Connect PeakTock the primary action", () => {
    const element = notConnectedCard(APP);
    const empty = children(element).find((child) => child.type === Widget.EmptyState);
    expect(empty?.props.subtitle).toBe("Press Enter to connect PeakTock");
    expect(rows(element)).toEqual([]);
    expect(titles(element)).toEqual(["Connect PeakTock", "Open PeakTock"]);
  });

  it("runs Connect from the primary action", () => {
    const onConnect = vi.fn();
    const element = TodayCard({ card: NOT_CONNECTED, app: null, ...handlers, onConnect }) as Element;
    (actions(element)[0].props.onAction as () => void)();
    expect(onConnect).toHaveBeenCalledOnce();
  });

  it("withholds Connect until PeakTock has answered the first request", () => {
    expect(titles(TodayCard({ card: undefined, app: null, ...handlers }) as Element)).toEqual([]);
  });

  it("shows a loading card with no actions but Open PeakTock while Connect runs", () => {
    const element = TodayCard({ card: { status: "connecting" }, app: APP, ...handlers }) as Element;
    expect(element.props.isLoading).toBe(true);
    expect(rows(element)).toEqual([]);
    expect(titles(element)).toEqual(["Open PeakTock"]);
  });

  it("offers Connect again when PeakTock did not confirm it", () => {
    const element = TodayCard({ card: { status: "connectFailed" }, app: APP, ...handlers }) as Element;
    const empty = children(element).find((child) => child.type === Widget.EmptyState);
    expect(empty?.props.title).toBe("Connect didn't finish");
    expect(empty?.props.subtitle).toBe("Press Enter to try again");
    expect(titles(element)).toEqual(["Connect PeakTock", "Open PeakTock"]);
  });

  it("offers only Connect PeakTock when the app is not installed", () => {
    expect(titles(notConnectedCard(null))).toEqual(["Connect PeakTock"]);
  });
});

describe("TodayCard rows", () => {
  it("shows the three B2 rows with their trend accessories", () => {
    const [wpm, words, accuracy] = rows(card(OK, APP));
    expect(wpm.props.title).toBe("84 WPM");
    expect(wpm.props.accessories).toMatchObject([{ text: { value: "↗ 6% vs 7d", color: "#38B2AC" } }]);
    expect(words.props.title).toBe("1,248");
    expect(words.props.accessories).toMatchObject([{ text: "Daily avg 1,020" }]);
    expect(accuracy.props.title).toBe("96.4%");
    expect(accuracy.props.accessories).toMatchObject([{ text: { value: "↘ 0.4 pts", color: "#ED8936" } }]);
  });

  it("hides every accessory when the baselines are null", () => {
    const summary = { ...SUMMARY, wpmAvg7d: null, wordsDailyAvg: null, accuracyAvg7d: null };
    const all = rows(card({ kind: "ok", summary }, APP));
    expect(all).toHaveLength(3);
    for (const row of all) expect(row.props.accessories).toEqual([]);
  });

  it("hides a trend whose metric is null but keeps the others", () => {
    const [wpm, words, accuracy] = rows(card({ kind: "ok", summary: { ...SUMMARY, wpm: null } }, APP));
    expect(wpm.props.title).toBe("-- WPM");
    expect(wpm.props.accessories).toEqual([]);
    expect(words.props.accessories).toHaveLength(1);
    expect(accuracy.props.accessories).toHaveLength(1);
  });

  it("shows no rows and the matching empty state for an empty result", () => {
    const element = card({ kind: "empty", reason: "notToday" }, APP);
    expect(rows(element)).toEqual([]);
    const empty = children(element).find((child) => child.type === Widget.EmptyState);
    expect(empty?.props.title).toBe("No stats for today yet");
  });
});

describe("TodayCard actions", () => {
  it("offers Open PeakTock first when the app is found", () => {
    const [first] = actions(card(OK, APP));
    expect(first.type).toBe(Action.Open);
    expect(first.props.target).toBe(APP.path);
  });

  it("leaves out Open PeakTock when the app is not installed", () => {
    expect(titles(card(OK, null))).toEqual(["Reload Stats", "Disconnect PeakTock"]);
  });

  it("offers no file action: nothing is on disk", () => {
    expect(titles(card(OK, APP))).toEqual(["Open PeakTock", "Reload Stats", "Disconnect PeakTock"]);
  });

  it("says PeakTock isn't running, with Open PeakTock as the Enter action", () => {
    const element = card({ kind: "empty", reason: "notRunning" }, APP);
    const empty = children(element).find((child) => child.type === Widget.EmptyState);
    expect(empty?.props.title).toBe("PeakTock isn't running");
    expect(empty?.props.subtitle).toBe("Press Enter to open PeakTock");
    expect(rows(element)).toEqual([]);
    // A PeakTock that is not running shares nothing, so there is nothing to disconnect.
    expect(titles(element)).toEqual(["Open PeakTock", "Reload Stats"]);
  });

  it("does not promise Enter opens PeakTock when it is not installed", () => {
    const element = card({ kind: "empty", reason: "notRunning" }, null);
    const empty = children(element).find((child) => child.type === Widget.EmptyState);
    expect(empty?.props.subtitle).toBe("Open PeakTock to see today's stats");
  });

  it.each(["unavailable", "malformed"] as const)("says today's stats aren't available for %s", (reason) => {
    const element = card({ kind: "empty", reason }, APP);
    const empty = children(element).find((child) => child.type === Widget.EmptyState);
    expect(empty?.props.title).toBe("Today's stats aren't available");
    expect(rows(element)).toEqual([]);
  });

  it("asks for an update when the versions differ", () => {
    const element = card({ kind: "empty", reason: "unknownSchema" }, APP);
    const empty = children(element).find((child) => child.type === Widget.EmptyState);
    expect(empty?.props.title).toBe("Update needed");
    // Sharing may be on (a PeakTock that sends an unfamiliar stats format), so Disconnect stays.
    expect(titles(element)).toEqual(["Open PeakTock", "Reload Stats", "Disconnect PeakTock"]);
  });

  it("ends with a destructive Disconnect PeakTock action", () => {
    const last = actions(card(OK, APP)).at(-1);
    expect(last?.props.title).toBe("Disconnect PeakTock");
    expect(last?.props.style).toBe("destructive");
  });
});

describe("TodayCard while Disconnect runs", () => {
  it("shows no stats and offers no Connect or Reload", () => {
    const element = TodayCard({ card: { status: "disconnecting" }, app: APP, ...handlers }) as Element;
    const empty = children(element).find((child) => child.type === Widget.EmptyState);
    expect(empty?.props.subtitle).toBe("Disconnecting PeakTock…");
    expect(element.props.isLoading).toBe(true);
    expect(rows(element)).toEqual([]);
    expect(titles(element)).toEqual(["Open PeakTock"]);
  });
});

describe("TodayCard after a failed Disconnect", () => {
  it("never shows the disconnected card, and offers Disconnect again as the primary action", () => {
    const element = TodayCard({ card: DISCONNECT_FAILED, app: APP, ...handlers }) as Element;
    const empty = children(element).find((child) => child.type === Widget.EmptyState);
    expect(empty?.props.title).toBe("Disconnect didn't finish");
    expect(empty?.props.subtitle).toBe("Press Enter to try again");
    expect(rows(element)).toEqual([]);
    expect(titles(element)).toEqual(["Disconnect PeakTock", "Open PeakTock"]);
    expect(titles(element)).not.toContain("Connect PeakTock");
  });
});
