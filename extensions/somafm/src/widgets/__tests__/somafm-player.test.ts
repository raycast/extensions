import { Color, Icon, launchCommand, LaunchType, LocalStorage, Widget } from "@raycast/api";
import { useCachedPromise } from "@raycast/utils";
import { renderHook } from "@testing-library/react";
import { Children, type ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Station } from "../../types/station";
import { EMPTY_MENU_STATE, type MenuState } from "../../utils/menu-state";
import * as menuState from "../../utils/menu-state";
import { refreshMenuBar, stopPlayback } from "../../utils/playback";
import { playStation } from "../../utils/player";
import SomaFMPlayer from "../somafm-player";
import SomaFMFavorites from "../somafm-favorites";

vi.mock("../../utils/player", () => ({ playStation: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../../utils/playback", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../utils/playback")>()),
  refreshMenuBar: vi.fn(),
  stopPlayback: vi.fn().mockResolvedValue(1),
}));

const groove = {
  id: "groovesalad",
  title: "Groove Salad",
  largeimage: "https://example.com/groove.png",
  lastPlaying: "Artist - Song",
  playlists: [{ url: "https://api.somafm.com/groovesalad256.pls", format: "mp3", quality: "highest" }],
} as Station;
const drone = { ...groove, id: "dronezone", title: "Drone Zone", playlists: [] };
const streams = [{ pid: 42, streamUrl: groove.playlists[0].url }];

function mockState(state: Partial<MenuState>) {
  const revalidate = vi.fn();
  vi.mocked(useCachedPromise).mockReturnValue({
    data: { ...EMPTY_MENU_STATE, stations: [groove, drone], ...state },
    isLoading: false,
    revalidate,
    mutate: vi.fn((promise) => promise),
  });
  return revalidate;
}

function renderPlayer(state: Partial<MenuState>) {
  const revalidate = mockState(state);
  const { result, unmount } = renderHook(SomaFMPlayer);
  expect(result.current.type).toBe(Widget.Media);
  const { media, children, actions } = result.current.props;
  const [primary] = Children.toArray(actions.props.children) as ReactElement<{ title: string; onAction(): void }>[];
  return { media, empty: children.props, primary: primary.props, revalidate, unmount };
}

describe("SomaFM Player widget", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows the full song as the title and the station as the artist, and stops only on request", async () => {
    const { media, primary } = renderPlayer({ streams });
    expect(media).toMatchObject({
      title: groove.lastPlaying,
      artist: groove.title,
      artwork: groove.largeimage,
      isPlaying: true,
    });
    expect(media.duration).toBeUndefined();
    expect(stopPlayback).not.toHaveBeenCalled();
    expect(primary.title).toBe("Stop Playback");
    await primary.onAction();
    expect(stopPlayback).toHaveBeenCalledOnce();
    expect(refreshMenuBar).toHaveBeenCalledOnce();
  });

  it("uses the station name as the title when song metadata is missing", () => {
    const { media } = renderPlayer({ streams, stations: [{ ...groove, lastPlaying: "  " }] });
    expect(media).toMatchObject({ title: groove.title, artist: "Live Radio" });
  });

  it("keeps Stop available when the playing station cannot be identified", () => {
    const { media, primary } = renderPlayer({ streams, stations: [] });
    expect(media.title).toBe("SomaFM");
    expect(primary.title).toBe("Stop Playback");
  });

  it("offers the latest available station ahead of favorites without autoplay", async () => {
    const { media, empty, primary } = renderPlayer({ recentIds: ["gone", drone.id], favoriteIds: [groove.id] });
    expect(media).toBeUndefined();
    expect(empty.title).toBe("Play Drone Zone");
    expect(playStation).not.toHaveBeenCalled();
    await primary.onAction();
    expect(playStation).toHaveBeenCalledWith(drone);
  });

  it("falls back to a favorite without history", () => {
    expect(renderPlayer({ favoriteIds: [groove.id] }).primary.title).toBe("Play Groove Salad");
  });

  it("opens Browse on first use", async () => {
    const { primary } = renderPlayer({});
    await primary.onAction();
    expect(launchCommand).toHaveBeenCalledWith({ name: "browse-stations", type: LaunchType.UserInitiated });
  });

  it("passes the last successful station list into the next refresh", async () => {
    const load = vi.spyOn(menuState, "loadMenuState").mockResolvedValue(EMPTY_MENU_STATE);
    try {
      renderPlayer({ stations: [groove] });
      const [refresh] = vi.mocked(useCachedPromise).mock.calls[0];
      await refresh();
      expect(load).toHaveBeenCalledWith([groove]);
    } finally {
      load.mockRestore();
    }
  });

  it("offers a retry when offline and cancels automatic updates on unmount", async () => {
    vi.useFakeTimers();
    const { primary, revalidate, unmount } = renderPlayer({ stations: [] });
    expect(primary.title).toBe("Retry");
    await primary.onAction();
    expect(revalidate).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(30_000);
    expect(revalidate).toHaveBeenCalledTimes(2);
    unmount();
    vi.advanceTimersByTime(30_000);
    expect(revalidate).toHaveBeenCalledTimes(2);
  });
});

function renderFavorites(state: Partial<MenuState>) {
  mockState(state);
  const { result } = renderHook(SomaFMFavorites);
  expect(result.current.type).toBe(Widget.List);
  expect(result.current.props.layout).toBe(Widget.List.Layout.Rows);
  type Row = Widget.List.Item.Props & {
    actions: ReactElement<{ children: ReactElement<{ onAction(): Promise<void> }> }>;
  };
  const [empty, items] = result.current.props.children;
  return {
    empty: empty.props,
    rows: (items as ReactElement<Row>[]).map((item) => item.props),
  };
}

describe("SomaFM Favorites widget", () => {
  it("keeps starred order, skips missing and duplicate IDs and toggles only the playing station", async () => {
    const { rows } = renderFavorites({ streams, favoriteIds: [drone.id, "gone", groove.id, drone.id] });
    expect(rows.map((row) => row.id)).toEqual([drone.id, groove.id]);
    expect(rows[0].icon).toMatchObject({ value: Icon.Play });
    expect(rows[1].icon).toMatchObject({ value: { source: Icon.Stop, tintColor: Color.Red } });
    expect(rows[1].subtitle).toBe(groove.lastPlaying);
    expect(playStation).not.toHaveBeenCalled();
    expect(stopPlayback).not.toHaveBeenCalled();
    await rows[1].actions?.props.children.props.onAction();
    expect(stopPlayback).toHaveBeenCalledOnce();
    expect(refreshMenuBar).toHaveBeenCalledOnce();
    await rows[0].actions?.props.children.props.onAction();
    expect(playStation).toHaveBeenCalledWith(drone);
  });

  it("uses recent order only when no favorites resolve", () => {
    const { rows } = renderFavorites({ favoriteIds: ["gone"], recentIds: [drone.id, groove.id] });
    expect(rows.map((row) => row.id)).toEqual([drone.id, groove.id]);
  });

  it("limits the widget to the first 12 favorites", () => {
    const stations = Array.from({ length: 14 }, (_, i) => ({ ...groove, id: String(i) }));
    const favoriteIds = stations.map((station) => station.id);
    const { rows } = renderFavorites({ stations, favoriteIds });
    expect(rows.map((row) => row.id)).toEqual(favoriteIds.slice(0, 12));
    expect(rows[0].subtitle).toBeUndefined();
    expect(rows[0].icon).toMatchObject({ tooltip: "Groove Salad — Artist - Song" });
  });

  it("distinguishes first use from a failed load", () => {
    expect(renderFavorites({}).empty.title).toBe("SomaFM Favorites");
    expect(renderFavorites({ stations: [] }).empty.title).toBe("SomaFM unavailable");
  });

  it("refreshes once for a playback change on the other card", async () => {
    vi.useFakeTimers();
    try {
      const revalidate = mockState({});
      const { unmount } = renderHook(SomaFMFavorites);
      vi.mocked(LocalStorage.getItem).mockResolvedValueOnce(Date.now() + 500);
      await vi.advanceTimersByTimeAsync(2000);
      expect(revalidate).toHaveBeenCalledOnce();
      unmount();
    } finally {
      vi.useRealTimers();
    }
  });
});
