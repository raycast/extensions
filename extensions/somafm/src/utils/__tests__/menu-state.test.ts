import { beforeEach, describe, expect, it, vi } from "vitest";
import { environment } from "@raycast/api";

vi.mock("../api", () => ({ fetchStations: vi.fn() }));
vi.mock("../playback", () => ({ findRunningStreams: vi.fn() }));
vi.mock("../storage", () => ({ getFavorites: vi.fn(), getRecentlyPlayed: vi.fn() }));

import { fetchStations } from "../api";
import { loadMenuState } from "../menu-state";
import { findRunningStreams } from "../playback";
import { getFavorites, getRecentlyPlayed } from "../storage";
import { Station } from "../../types/station";

const station = (id: string) => ({ id, title: id, playlists: [] }) as unknown as Station;
const lastStations = [station("groovesalad"), station("dronezone")];
const playing = [{ pid: 42, streamUrl: "https://api.somafm.com/groovesalad256.pls" }];

describe("loadMenuState", () => {
  beforeEach(() => {
    environment.entryPointName = "menu-bar-player";
    vi.mocked(getFavorites).mockResolvedValue(["groovesalad"]);
    vi.mocked(getRecentlyPlayed).mockResolvedValue([{ stationId: "dronezone", playedAt: "2026-11-30T00:00:00Z" }]);
  });

  it("uses live station data while something is playing", async () => {
    vi.mocked(findRunningStreams).mockResolvedValue(playing);
    vi.mocked(fetchStations).mockResolvedValue([station("live")]);

    const state = await loadMenuState(lastStations);

    expect(state.stations.map((s) => s.id)).toEqual(["live"]);
    expect(state.streams).toEqual(playing);
    expect(state.favoriteIds).toEqual(["groovesalad"]);
    expect(state.recentIds).toEqual(["dronezone"]);
  });

  it("refreshes idle Favorites before falling back to cached stations", async () => {
    environment.entryPointName = "somafm-favorites";
    vi.mocked(findRunningStreams).mockResolvedValue([]);
    vi.mocked(fetchStations).mockResolvedValueOnce([]).mockResolvedValueOnce(lastStations);
    const state = await loadMenuState([]);
    expect(state.stations).toEqual(lastStations);
    expect(fetchStations).toHaveBeenCalledTimes(2);
  });

  it("keeps the last station list when SomaFM can't be reached", async () => {
    vi.mocked(findRunningStreams).mockResolvedValue(playing);
    vi.mocked(fetchStations).mockResolvedValue([]);

    const state = await loadMenuState(lastStations);

    expect(state.stations).toBe(lastStations);
    expect(state.streams).toEqual(playing);
  });
});
